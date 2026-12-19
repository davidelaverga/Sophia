import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { DecideInput } from '../../../apps/studio/src/next/decide/port.ts'
import { HAIKU_MODEL, haiku } from '../src/adapters/haiku.ts'
import { DECISIONS_MODEL, openaiDecisions } from '../src/adapters/openai-decisions.ts'
import { MAX_REQUEST_CHARS, RequestTooLongError } from '../src/adapters/wire.ts'
import type { Fetch } from '../src/adapters/wire.ts'
import { loadCases } from '../src/cases.ts'
import { toJson, toMarkdown } from '../src/output.ts'
import { HAIKU_PRICE, parsePrice } from '../src/prices.ts'
import { runBench } from '../src/run.ts'
import { isRecord } from '../src/shape.ts'
import { REDACTED, SecretInOutputError, Secrets, safeMessage, writeClean } from '../src/secrets.ts'

// Not a real key: a made-up value that only this test knows.
const FAKE_KEY = 'sk-test-NOT-A-REAL-KEY-0123456789abcdef'
const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const signal = new AbortController().signal

const choice: DecideInput = {
  questions: [{ type: 'choice', id: 'c/place1', prompt: 'Which next?', choices: ['mention:1', 'reply:2'] }],
  context: { use: 'order', place: 1, 'mention:1': 'e=-,w=10,b=0,m=0,a=3', 'reply:2': 'e=-,w=5,b=0,m=0,a=1' },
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

test('haiku: the request is the documented one, and the key goes only into its header', async () => {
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

test('openai decisions: questions go by position with the documented fields, answers come back by position', async () => {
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

  const p = server({ answers: [{ type: 'predicate', name: 'q0', probability: 0.95 }], usage: {} })
  const offer = await openaiDecisions(FAKE_KEY, { fetch: p.send }).ask(predicate)
  assert.deepEqual(offer.decision.answers, { 'f/offer': { type: 'predicate', probability: 0.95 } })
  const refused = server({ answers: [{ type: 'refusal', name: 'q0' }], usage: {} })
  await assert.rejects(openaiDecisions(FAKE_KEY, { fetch: refused.send }).ask(predicate), /stopped without an answer/)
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
  const echo = server(`{"error":"invalid x-api-key ${FAKE_KEY}"}`, 401)
  const thrower: Fetch = () => Promise.reject(new Error(`connect failed with header ${FAKE_KEY}`))
  for (const send of [echo.send, thrower]) {
    const runs = await runBench([haiku(FAKE_KEY, { fetch: send })], CASES.slice(0, 6), {
      ceilingUsd: 1,
      secrets,
      hasKey: () => true,
    })
    const written = toJson(runs, CASES) + toMarkdown(runs, CASES)
    assert.ok(!written.includes(FAKE_KEY))
    assert.ok(runs[0]?.errors.length === 1 && runs[0].errors[0]?.includes(REDACTED), runs[0]?.errors.join())
    assert.ok(runs[0]?.calls.every((c) => c.fellBack && c.reason === 'error'))
  }
  assert.ok(!safeMessage(new Error(`bad ${FAKE_KEY}`), secrets).includes(FAKE_KEY))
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

test('the command line: with a key in the environment but no ceiling it refuses, prints no key and writes nothing', () => {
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
