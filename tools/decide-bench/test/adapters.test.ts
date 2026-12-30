import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { DecideInput } from '../../../apps/studio/src/next/decide/port.ts'
import { HAIKU_MODEL, haiku } from '../src/adapters/haiku.ts'
import { ConfidenceScaleError, DECISIONS_MODEL, openaiDecisions } from '../src/adapters/openai-decisions.ts'
import { GUIDANCE, HttpError, MAX_REQUEST_CHARS, RequestTooLongError } from '../src/adapters/wire.ts'
import type { Fetch } from '../src/adapters/wire.ts'
import { loadCases } from '../src/cases.ts'
import { toJson, toMarkdown } from '../src/output.ts'
import { HAIKU_PRICE, parsePrice } from '../src/prices.ts'
import { runBench } from '../src/run.ts'
import { isRecord } from '../src/shape.ts'
import {
  MIN_SECRET,
  REDACTED,
  SecretInOutputError,
  Secrets,
  ShortSecretError,
  safeMessage,
  writeClean,
} from '../src/secrets.ts'

// Not a real key: a made-up value that only this test knows.
const FAKE_KEY = 'sk-test-NOT-A-REAL-KEY-0123456789abcdef'
const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const signal = new AbortController().signal
const TODAY = Date.parse('2026-12-20T12:00:00.000Z')
const FRESH = { ...HAIKU_PRICE, asOf: '2026-12-19' }

const choice: DecideInput = {
  questions: [{ type: 'choice', id: 'c/place1', prompt: 'Which next?', choices: ['mention:1', 'reply:2'] }],
  context: { use: 'order', 'mention:1': 'e=-,w=10,b=0,m=0,a=3', 'reply:2': 'e=-,w=5,b=0,m=0,a=1' },
  signal,
}
const predicate: DecideInput = {
  questions: [{ type: 'predicate', id: 'f/offer', statement: 'An offer is wanted.' }],
  context: { use: 'followup', latest: true },
  signal,
}

interface Sent {
  url: string
  headers: Record<string, string>
  body: unknown
  raw: string
}

/** A value deep inside a parsed body, or undefined when the path is not there. */
function dig(value: unknown, ...path: string[]): unknown {
  let at = value
  for (const key of path) at = isRecord(at) ? at[key] : undefined
  return at
}

function server(reply: unknown, status = 200) {
  const sent: Sent[] = []
  const send: Fetch = (url, init) => {
    const raw = typeof init?.body === 'string' ? init.body : ''
    const body: unknown = JSON.parse(raw)
    sent.push({
      url: typeof url === 'string' ? url : 'not a string',
      headers: { ...(init?.headers as Record<string, string>) },
      body,
      raw,
    })
    return Promise.resolve(new Response(typeof reply === 'string' ? reply : JSON.stringify(reply), { status }))
  }
  return { sent, send }
}

const haikuReply = (answers: unknown, stop = 'end_turn') => ({
  stop_reason: stop,
  content: [{ type: 'text', text: JSON.stringify({ answers }) }],
  usage: { input_tokens: 300, output_tokens: 20, cache_read_input_tokens: 10 },
})

test('haiku: the request has the fields its reference names, an output limit, and the key only in its header', async () => {
  const { sent, send } = server(haikuReply([{ id: 'c/place1', choice: 'reply:2', probability: 0 }]))
  const { decision, usage } = await haiku(FAKE_KEY, { fetch: send }).ask(choice)
  assert.deepEqual(decision.answers, { 'c/place1': { type: 'choice', choice: 'reply:2' } })
  assert.deepEqual(usage, { inputTokens: 310, outputTokens: 20 })
  const [request] = sent
  assert.ok(request)
  assert.equal(request.url, 'https://api.anthropic.com/v1/messages')
  assert.equal(request.headers['x-api-key'], FAKE_KEY)
  assert.equal(request.headers['anthropic-version'], '2026-10-21')
  assert.equal(dig(request.body, 'model'), HAIKU_MODEL)
  assert.deepEqual(dig(request.body, 'thinking'), { type: 'disabled' })
  assert.equal(dig(request.body, 'output_config', 'format', 'type'), 'json_schema')
  assert.equal(dig(request.body, 'output_config', 'effort'), 'low')
  assert.equal(dig(request.body, 'max_tokens'), 200)
  for (const gone of ['temperature', 'top_p', 'top_k', 'output_format'])
    assert.equal(dig(request.body, gone), undefined, gone)
  assert.ok(!request.raw.includes(FAKE_KEY) && !request.url.includes(FAKE_KEY))
  // The label is not in what is sent: only the question, its choices and the signals.
  assert.ok(!request.raw.includes('label') && !request.raw.includes('draft'))
  assert.equal(haiku(FAKE_KEY, { fetch: send }).paid?.outputCapped, true)
})

test('a reply that does not report its input tokens gives no usage, never a usage of zero', async () => {
  for (const usage of [
    undefined,
    {},
    { input_tokens: 0, output_tokens: 5 },
    { prompt_tokens: 300 },
    { input_tokens: '300' },
  ]) {
    const reply = { ...haikuReply([{ id: 'c/place1', choice: 'reply:2', probability: 0 }]), usage }
    const said = await haiku(FAKE_KEY, { fetch: server(reply).send }).ask(choice)
    assert.equal(said.usage, null, JSON.stringify(usage))
    assert.equal(said.decision.inputTokens, null)
    const open = { answers: [{ type: 'choice', name: 'q0', choice: 'reply:2' }], usage }
    assert.equal((await openaiDecisions(FAKE_KEY, { fetch: server(open).send }).ask(choice)).usage, null)
  }
})

test('haiku: a predicate reads its probability; a refusal, a cut reply or a missing answer gives no answer', async () => {
  const ok = server(haikuReply([{ id: 'f/offer', choice: '', probability: 0.2 }]))
  const said = await haiku(FAKE_KEY, { fetch: ok.send }).ask(predicate)
  assert.deepEqual(said.decision.answers, { 'f/offer': { type: 'predicate', probability: 0.2 } })
  for (const stop of ['refusal', 'max_tokens']) {
    const stopped = server(haikuReply([], stop))
    await assert.rejects(haiku(FAKE_KEY, { fetch: stopped.send }).ask(predicate), /stopped without an answer/)
  }
  const other = server(haikuReply([{ id: 'someone-else', choice: 'x', probability: 1 }]))
  assert.deepEqual((await haiku(FAKE_KEY, { fetch: other.send }).ask(predicate)).decision.answers, {})
  await assert.rejects(
    haiku(FAKE_KEY, { fetch: ok.send }).ask({
      ...predicate,
      questions: [{ type: 'score', id: 's', prompt: 'p', min: 0, max: 1 }],
    }),
    /does not answer score/,
  )
})

test('openai decisions: questions go out named by position; answers are read by name, or by position when unnamed', async () => {
  const reply = {
    model: DECISIONS_MODEL,
    answers: [{ type: 'choice', name: 'q0', choice: 'reply:2', confidence: 0.7 }],
    usage: { input_tokens: 42, output_tokens: 0, total_tokens: 42 },
  }
  const { sent, send } = server(reply)
  const adapter = openaiDecisions(FAKE_KEY, { fetch: send })
  const { decision, usage } = await adapter.ask(choice)
  assert.deepEqual(decision.answers, { 'c/place1': { type: 'choice', choice: 'reply:2' } })
  assert.deepEqual(decision.confidence, { 'c/place1': 0.7 })
  assert.deepEqual(usage, { inputTokens: 42, outputTokens: 0 })
  const [request] = sent
  assert.equal(request?.url, 'https://api.openai.com/v1/decisions')
  assert.equal(request?.headers.authorization, `Bearer ${FAKE_KEY}`)
  assert.equal(dig(request?.body, 'model'), DECISIONS_MODEL)
  assert.deepEqual(dig(request?.body, 'questions'), [
    {
      type: 'choice',
      name: 'q0',
      instructions: 'Which next?',
      choices: [{ value: 'mention:1' }, { value: 'reply:2' }],
    },
  ])
  assert.equal(typeof dig(request?.body, 'input'), 'string')
  assert.ok(!request?.raw.includes(FAKE_KEY))
  assert.equal(adapter.paid?.price, null)

  assert.equal(adapter.paid?.outputCapped, false)

  const p = server({ answers: [{ type: 'predicate', name: 'q0', probability: 0.95, confidence: 0.4 }], usage: {} })
  const offer = await openaiDecisions(FAKE_KEY, { fetch: p.send }).ask(predicate)
  assert.deepEqual(offer.decision.answers, { 'f/offer': { type: 'predicate', probability: 0.95 } })
  assert.deepEqual(offer.decision.confidence, { 'f/offer': 0.4 })

  // Two questions answered out of order: the names decide. Without names, the positions do.
  const two: DecideInput = {
    ...choice,
    questions: [
      { type: 'choice', id: 'a', prompt: 'first?', choices: ['mention:1', 'reply:2'] },
      { type: 'choice', id: 'b', prompt: 'second?', choices: ['mention:1', 'reply:2'] },
    ],
  }
  const swapped = server({
    answers: [
      { type: 'choice', name: 'q1', choice: 'mention:1' },
      { type: 'choice', name: 'q0', choice: 'reply:2' },
    ],
    usage: { input_tokens: 9, output_tokens: 1 },
  })
  const named = await openaiDecisions(FAKE_KEY, { fetch: swapped.send }).ask(two)
  assert.deepEqual(named.decision.answers, {
    a: { type: 'choice', choice: 'reply:2' },
    b: { type: 'choice', choice: 'mention:1' },
  })
  const bare = server({
    answers: [
      { type: 'choice', choice: 'mention:1' },
      { type: 'choice', choice: 'reply:2' },
    ],
  })
  const placed = await openaiDecisions(FAKE_KEY, { fetch: bare.send }).ask(two)
  assert.deepEqual(placed.decision.answers, {
    a: { type: 'choice', choice: 'mention:1' },
    b: { type: 'choice', choice: 'reply:2' },
  })

  // A confidence on another scale fails loudly instead of turning every answer into a silent fallback.
  for (const confidence of [87, -0.3]) {
    const scaled = server({ answers: [{ type: 'choice', name: 'q0', choice: 'reply:2', confidence }] })
    await assert.rejects(openaiDecisions(FAKE_KEY, { fetch: scaled.send }).ask(choice), ConfidenceScaleError)
  }
  const refused = server({ answers: [{ type: 'refusal', name: 'q0' }], usage: {} })
  await assert.rejects(openaiDecisions(FAKE_KEY, { fetch: refused.send }).ask(predicate), /stopped without an answer/)
})

test('the owner’s words go with a request unless it is the unguided one, and name nothing read off his labels', async () => {
  const reply = { answers: [{ type: 'choice', name: 'q0', choice: 'reply:2', confidence: 0.7 }], usage: {} }
  const guided = server(reply)
  const plain = server(reply)
  const withWords = await openaiDecisions(FAKE_KEY, { fetch: guided.send }).ask(choice)
  const without = await openaiDecisions(FAKE_KEY, { fetch: plain.send, guided: false }).ask(choice)
  assert.equal(withWords.decision.adapter, 'openai-decisions')
  assert.equal(without.decision.adapter, 'openai-decisions-unguided')
  const input = (sent: Sent[]) => String(dig(sent[0]?.body, 'input'))
  assert.ok(input(guided.sent).includes(GUIDANCE))
  assert.equal(input(guided.sent).replace(` ${GUIDANCE}`, ''), input(plain.sent))
  for (const notHis of ['mention', 'reply', 'build', 'approval-wanted', 'room-live'])
    assert.ok(!GUIDANCE.includes(notHis))
})

test('a request longer than one call is budgeted for is refused before it is sent', async () => {
  const { sent, send } = server(haikuReply([]))
  const wide: Record<string, string> = {}
  for (let i = 0; i < MAX_REQUEST_CHARS / 40; i += 1) wide[`k${String(i).padStart(4, '0')}`] = 'x'.repeat(40)
  await assert.rejects(haiku(FAKE_KEY, { fetch: send }).ask({ ...choice, context: wide }), RequestTooLongError)
  assert.equal(sent.length, 0)
})

test('no key reaches the output or an error, even when the provider echoes it back', async () => {
  const secrets = new Secrets()
  secrets.add(FAKE_KEY)
  const echo = server(`{"error":{"type":"authentication_error","message":"invalid x-api-key ${FAKE_KEY}"}}`, 401)
  const thrower: Fetch = () => Promise.reject(new Error(`connect failed with header ${FAKE_KEY}`))
  const errors: string[] = []
  for (const send of [echo.send, thrower]) {
    const runs = await runBench([haiku(FAKE_KEY, { fetch: send, price: FRESH })], CASES.slice(0, 8), {
      ceilingUsd: 1,
      secrets,
      hasKey: () => true,
      today: TODAY,
    })
    const written = toJson(runs, CASES) + toMarkdown(runs, CASES)
    assert.ok(!written.includes(FAKE_KEY))
    assert.equal(runs[0]?.errors.length, 1)
    errors.push(runs[0]?.errors[0] ?? '')
    assert.ok(runs[0]?.calls.every((c) => c.fellBack && c.reason === 'error'))
    // Five failures in a row end it: a bad key does not burn through every case.
    assert.equal(runs[0]?.stopped, 'errors')
    assert.equal(runs[0]?.billedUsd, 0)
  }
  // Of a provider's error only the status and its type are kept; none of its text.
  assert.equal(errors[0], 'HttpError: HTTP 401 (authentication_error)')
  assert.ok(errors[1]?.includes(REDACTED) && !errors[1].includes(FAKE_KEY))
  assert.ok(!safeMessage(new Error(`bad ${FAKE_KEY}`), secrets).includes(FAKE_KEY))
  const page = server('<html>the gateway says hello to sk-anything</html>', 502)
  await assert.rejects(haiku(FAKE_KEY, { fetch: page.send }).ask(choice), (error: unknown) => {
    assert.ok(error instanceof HttpError)
    assert.equal(error.message, 'HTTP 502')
    return true
  })
})

test('a key too short to withhold is refused, and an empty value is no key', () => {
  const secrets = new Secrets()
  secrets.add('')
  assert.equal(secrets.holds('anything'), false)
  assert.throws(() => secrets.add('x'.repeat(MIN_SECRET - 1)), ShortSecretError)
  secrets.add('x'.repeat(MIN_SECRET))
  assert.equal(secrets.redact(`a ${'x'.repeat(MIN_SECRET)} b`), `a ${REDACTED} b`)
})

test('a file that would hold a key is not written', () => {
  const secrets = new Secrets()
  secrets.add(FAKE_KEY)
  const dir = mkdtempSync(join(tmpdir(), 'decide-bench-'))
  assert.throws(() => writeClean(join(dir, 'leak.json'), `{"key":"${FAKE_KEY}"}`, secrets), SecretInOutputError)
  assert.equal(existsSync(join(dir, 'leak.json')), false)
  writeClean(join(dir, 'sub', 'fine.json'), '{}', secrets)
  assert.equal(readFileSync(join(dir, 'sub', 'fine.json'), 'utf8'), '{}')
})

test('the command line: a paid adapter without a ceiling, a fresh price or a usable key is refused; no key is printed, nothing written', () => {
  const out = mkdtempSync(join(tmpdir(), 'decide-bench-cli-'))
  const cli = join(import.meta.dirname, '..', 'src', 'cli.ts')
  const run = spawnSync(process.execPath, [cli, '--adapters', 'rules,haiku,openai', '--out', out], {
    env: { PATH: process.env.PATH ?? '', ANTHROPIC_API_KEY: FAKE_KEY, OPENAI_API_KEY: FAKE_KEY },
    encoding: 'utf8',
  })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /will not run: give an explicit spend ceiling/)
  assert.ok(!(run.stdout + run.stderr).includes(FAKE_KEY))
  assert.deepEqual(readdirSync(out), [])
  // With a ceiling but only the built-in, dated Haiku price: refused as stale, before any call.
  const stale = spawnSync(process.execPath, [cli, '--adapters', 'haiku', '--ceiling-usd', '1', '--out', out], {
    env: { PATH: process.env.PATH ?? '', ANTHROPIC_API_KEY: FAKE_KEY },
    encoding: 'utf8',
  })
  assert.equal(stale.status, 1)
  assert.match(stale.stderr, /its list price must be read within the last 30 days/)
  assert.deepEqual(readdirSync(out), [])
  // A key too short to withhold stops the run before anything else.
  const short = spawnSync(process.execPath, [cli, '--adapters', 'haiku', '--ceiling-usd', '1', '--out', out], {
    env: { PATH: process.env.PATH ?? '', ANTHROPIC_API_KEY: 'abc' },
    encoding: 'utf8',
  })
  assert.equal(short.status, 1)
  assert.match(short.stderr, /cannot be withheld/)
  assert.deepEqual(readdirSync(out), [])
  // With a ceiling but no confirmed price, OpenAI Decisions is still refused before any call.
  const unpriced = spawnSync(process.execPath, [cli, '--adapters', 'openai', '--ceiling-usd', '1', '--out', out], {
    env: { PATH: process.env.PATH ?? '', OPENAI_API_KEY: FAKE_KEY },
    encoding: 'utf8',
  })
  assert.equal(unpriced.status, 1)
  assert.match(unpriced.stderr, /no list price is confirmed/)
  assert.ok(!(unpriced.stdout + unpriced.stderr).includes(FAKE_KEY))
  assert.deepEqual(readdirSync(out), [])
})

test('the command line: with no options it runs the two free baselines and writes the table', () => {
  const out = mkdtempSync(join(tmpdir(), 'decide-bench-free-'))
  const cli = join(import.meta.dirname, '..', 'src', 'cli.ts')
  const run = spawnSync(process.execPath, [cli, '--out', out], {
    env: { PATH: process.env.PATH ?? '' },
    encoding: 'utf8',
  })
  assert.equal(run.status, 0, run.stderr)
  assert.deepEqual(readdirSync(out).toSorted(), ['results.json', 'results.md'])
  assert.match(readFileSync(join(out, 'results.md'), 'utf8'), /plain hand rule/)
})

test('prices: the built-in one is dated, and a given one must be two numbers', () => {
  assert.equal(HAIKU_PRICE.asOf, '2026-11-03')
  assert.deepEqual(parsePrice('0.1:0.4', '2026-12-20'), {
    inputPerMTok: 0.1,
    outputPerMTok: 0.4,
    asOf: '2026-12-20',
    source: 'given on the command line',
  })
  for (const bad of ['0.1', 'a:b', '0:1', '1:2:3', '-1:1']) assert.equal(parsePrice(bad, 'd'), null, bad)
})
