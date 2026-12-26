// Costs less than a cent: OPENAI_API_KEY=... node test/sentences.live.mjs
import { asker } from '../ask.mjs'
import { sentences } from './sentences.mjs'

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
  const [where, latest, meant, part] = one
  const is = await ask.decide({ ...where, lines: [...where.lines, { who: 'you', text: latest }], latest })
  const does = is.action === 'write' && !is.enough ? 'wait' : is.action
  const got = is.answer === null ? does : where.choices[is.answer]
  const isPart = part === undefined || is.answer !== null || is.part === part
  if (!meant.includes(got) || !isPart) missed.push(`"${latest}" meant ${meant.join(' or ')}, got ${JSON.stringify(is)}`)
  await works()
}
await Promise.all([works(), works(), works(), works(), works(), works()])
console.log(`${sentences.length - missed.length} of ${sentences.length} understood, ${spent.toFixed(4)} dollars`)
console.log(missed.join('\n'))
