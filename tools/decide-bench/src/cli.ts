// The command line. `node tools/decide-bench/src/cli.ts` runs the two free baselines and costs nothing. A paid adapter
// runs only with `--ceiling-usd`, the day's list price (`--price NAME=IN:OUT` with `--price-date`, read within the last
// thirty days) and its key in the environment at run time. The key is read here, kept in memory, and never printed or
// written.
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { DEADLINE_MS } from '../../../apps/studio/src/next/decide/port.ts'
import { handRule, rules } from './adapter.ts'
import type { BenchAdapter, Price } from './adapter.ts'
import { HAIKU_KEY_ENV, haiku } from './adapters/haiku.ts'
import { OPENAI_KEY_ENV, openaiDecisions } from './adapters/openai-decisions.ts'
import { PaidRunRefused } from './budget.ts'
import { loadCases } from './cases.ts'
import { toJson, toMarkdown } from './output.ts'
import { parsePrice } from './prices.ts'
import { CALL_TIMEOUT_MS, runBench } from './run.ts'
import { Secrets, safeMessage, writeClean } from './secrets.ts'

const HERE = import.meta.dirname
const NAMES = ['rules', 'hand-rule', 'haiku', 'openai', 'openai-unguided'] as const

const USAGE = `Usage: node tools/decide-bench/src/cli.ts [options]
  --adapters LIST                 of ${NAMES.join(',')}, in order (default: rules,hand-rule)
  --ceiling-usd N                 the most this run may spend; required for haiku and openai
  --deadline-ms N                 how late an answer may be and still count (default 400, the product's); 400 to 20000
  --price NAME=IN:OUT             the day's list price in US dollars per million tokens, for haiku and for openai
  --price-date YYYY-MM-DD         the day those prices were read, within the last 30 days (required with --price)
  --cases DIR                     default: tools/decide-bench/cases
  --out DIR                       default: tools/decide-bench/out
Keys are read from ${HAIKU_KEY_ENV} and ${OPENAI_KEY_ENV} in the environment, at run time only.`

class UsageError extends Error {}

function prices(given: readonly string[], asOf: string | undefined): Map<string, Price> {
  const out = new Map<string, Price>()
  for (const entry of given) {
    const [name, words] = entry.split('=')
    const price = asOf === undefined || words === undefined ? null : parsePrice(words, asOf)
    if (name === undefined || price === null) throw new UsageError('--price needs NAME=IN:OUT and --price-date')
    out.set(name, price)
  }
  return out
}

function build(name: string, given: Map<string, Price>, secrets: Secrets): BenchAdapter {
  if (name === 'rules') return rules
  if (name === 'hand-rule') return handRule
  const openai = name === 'openai' || name === 'openai-unguided'
  if (name !== 'haiku' && !openai)
    throw new UsageError(`unknown adapter "${name.slice(0, 20)}"; known: ${NAMES.join(', ')}`)
  const env = name === 'haiku' ? HAIKU_KEY_ENV : OPENAI_KEY_ENV
  const key = process.env[env] ?? ''
  secrets.add(key)
  const price = given.get(openai ? 'openai' : name)
  if (name === 'haiku') return haiku(key, price === undefined ? {} : { price })
  return openaiDecisions(key, { guided: name === 'openai', ...(price === undefined ? {} : { price }) })
}

async function main(secrets: Secrets): Promise<void> {
  const { values } = parseArgs({
    options: {
      adapters: { type: 'string', default: 'rules,hand-rule' },
      'ceiling-usd': { type: 'string' },
      'deadline-ms': { type: 'string', default: String(DEADLINE_MS) },
      price: { type: 'string', multiple: true, default: [] },
      'price-date': { type: 'string' },
      cases: { type: 'string', default: join(HERE, '..', 'cases') },
      out: { type: 'string', default: join(HERE, '..', 'out') },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log(USAGE)
    return
  }
  const given = prices(values.price, values['price-date'])
  const adapters = values.adapters.split(',').map((name) => build(name.trim(), given, secrets))
  const ceiling = values['ceiling-usd'] === undefined ? null : Number(values['ceiling-usd'])
  const deadlineMs = Number(values['deadline-ms'])
  if (!(deadlineMs >= DEADLINE_MS && deadlineMs <= CALL_TIMEOUT_MS))
    throw new UsageError(`--deadline-ms is between ${String(DEADLINE_MS)} and ${String(CALL_TIMEOUT_MS)}`)
  const cases = loadCases(values.cases)
  const runs = await runBench(adapters, cases, {
    ceilingUsd: ceiling,
    deadlineMs,
    secrets,
    hasKey: (env) => (process.env[env] ?? '') !== '',
  })
  writeClean(join(values.out, 'results.md'), toMarkdown(runs, cases, deadlineMs), secrets)
  writeClean(join(values.out, 'results.json'), toJson(runs, cases), secrets)
  for (const run of runs) {
    const done = `${String(run.outcomes.length)} cases`
    console.log(`${run.adapter}: ${done}${run.stopped === null ? '' : `, stopped (${run.stopped})`}`)
  }
  console.log(`Wrote results.md and results.json to ${values.out}`)
}

const secrets = new Secrets()
try {
  await main(secrets)
} catch (error) {
  console.error(safeMessage(error, secrets))
  if (error instanceof UsageError || error instanceof PaidRunRefused) console.error(USAGE)
  process.exitCode = 1
}
