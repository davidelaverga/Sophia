// Costs less than a cent: OPENAI_API_KEY=... node test/sentences.live.mjs
import { asker } from '../ask.mjs'
import { planned } from './sentences-plan.mjs'
import { atTheTable } from './sentences-table.mjs'
import { sentences as written } from './sentences.mjs'

// `text`, `plan`, `table`, or all of them.
const which = process.argv[2]
const kinds = { text: written, plan: planned, table: atTheTable }
const sentences = which ? kinds[which] : Object.values(kinds).flat()

let spent = 0
const charge = (_what, usd) => {
  spent += usd
}
const ask = asker({ key: process.env.OPENAI_API_KEY, charge, hold: () => () => undefined })
const missed = []
const left = [...sentences]
// Two next to each other are the same two either way round; of a set, any is right.
const isAs = (is, value) => {
  if (value instanceof Set) return value.has(is)
  return Array.isArray(value) ? [...(is ?? [])].toSorted().join() === value.toSorted().join() : is === value
}
async function works() {
  const one = left.shift()
  if (!one) return
  const [where, latest, meant, part, more = {}] = one
  const is = await ask.decide({ ...where, lines: [...where.lines, { who: 'you', text: latest }], latest })
  const does = is.action === 'write' && !is.enough ? 'wait' : is.action
  const got = is.answer === null ? does : where.choices[is.answer]
  const isPart = part === undefined || is.answer !== null || is.part === part
  const isSo = Object.entries({ finished: true, also: null, ...more }).every(([name, value]) => isAs(is[name], value))
  if ((meant && !meant.includes(got)) || !isPart || !isSo)
    missed.push(
      `"${latest}" meant ${meant?.join(' or ') ?? 'anything'} ${JSON.stringify(more)}, got ${JSON.stringify(is)}`,
    )
  await works()
}
await Promise.all(Array.from({ length: 12 }, works))
console.log(`${sentences.length - missed.length} of ${sentences.length} understood, ${spent.toFixed(4)} dollars`)
console.log(missed.join('\n'))
