// Costs less than a cent: OPENAI_API_KEY=... node test/sentences.live.mjs
import { asker } from '../ask.mjs'
import { planned } from './sentences-plan.mjs'
import { sentences as written } from './sentences.mjs'

// `plan`, `text`, or both.
const which = process.argv[2]
const sentences = [...(which === 'plan' ? [] : written), ...(which === 'text' ? [] : planned)]

let spent = 0
const charge = (_what, usd) => {
  spent += usd
}
const ask = asker({ key: process.env.OPENAI_API_KEY, charge, hold: () => () => undefined })
const missed = []
const left = [...sentences]
async function works() {
  const one = left.shift()
  if (!one) return
  const [where, latest, meant, part, more = {}] = one
  const is = await ask.decide({ ...where, lines: [...where.lines, { who: 'you', text: latest }], latest })
  const does = is.action === 'write' && !is.enough ? 'wait' : is.action
  const got = is.answer === null ? does : where.choices[is.answer]
  const isPart = part === undefined || is.answer !== null || is.part === part
  const isSo = Object.entries({ finished: true, ...more }).every(([name, value]) => is[name] === value)
  if ((meant && !meant.includes(got)) || !isPart || !isSo)
    missed.push(
      `"${latest}" meant ${meant?.join(' or ') ?? 'anything'} ${JSON.stringify(more)}, got ${JSON.stringify(is)}`,
    )
  await works()
}
await Promise.all(Array.from({ length: 12 }, works))
console.log(`${sentences.length - missed.length} of ${sentences.length} understood, ${spent.toFixed(4)} dollars`)
console.log(missed.join('\n'))
