// Sentences that change a trip, with the real model, and how it has to stand afterwards. About a third of a cent for each three:
// OPENAI_API_KEY=... node test/trip-changes.live.mjs [times] [which]
import { becomes } from '../../fixtures/live-one-asked.ts'
import { newsOf } from '../../fixtures/live-one-trip.ts'
import { asker } from '../ask.mjs'
import { cases as own } from './trip-changes.mjs'

export async function tries(cases, { times = 3, which = '' } = {}) {
  let [spent, again] = [0, 0]
  const charge = (_what, usd) => {
    spent += usd
  }
  const ask = asker({ key: process.env.OPENAI_API_KEY, charge, hold: () => () => undefined })
  const some = cases.filter(({ name }) => name.includes(which))
  const left = some.flatMap((one) => Array.from({ length: times }, () => one))
  const [ok, missed, took] = [new Map(), [], []]
  async function works() {
    const one = left.shift()
    if (!one) return
    const { name, one: trip, options, lines, log = [], so, ...more } = one
    const began = performance.now()
    const wish = { one: trip, day: 'Friday 8 January 2027', log, options, lines, latest: lines.at(-1).text, ...more }
    const is = await becomes(wish, (asked) => {
      if (asked.wrong) again += 1
      return ask.changes(asked)
    })
    took.push(performance.now() - began)
    const bad = so.flatMap((holds, i) => (holds(is.one) ? [] : [i]))
    if (bad.length === 0) ok.set(name, (ok.get(name) ?? 0) + 1)
    else
      missed.push(
        `${name}: ${bad.join(', ')} | ${newsOf({ before: trip, after: is.one }).join(' ')} | ${is.wrong.join(' ')} | ${JSON.stringify(is.told.asked)} ${JSON.stringify(is.told.changes)} ${is.told.question}`,
      )
    await works()
  }
  await Promise.all(Array.from({ length: 16 }, works))
  const right = [...ok.values()].reduce((sum, n) => sum + n, 0)
  took.sort((a, b) => a - b)
  console.log(
    `${String(right)} of ${String(some.length * times)} as they have to be; median ${(took[took.length >> 1] / 1000).toFixed(1)} s, asked again ${String(again)}, ${spent.toFixed(4)} dollars`,
  )
  console.log(missed.join('\n'))
}
if (process.argv[1] === import.meta.filename)
  await tries(own, { times: Number(process.argv[2] ?? 3), which: process.argv[3] ?? '' })
