// Records, in each order case, the lead card its label was given beside (`input.lead`): the rules' lead at the moment
// this is run. It was run once, on 19 December 2026, with the default order the label sheets were drawn from, just before
// that order was replaced by the owner's. Running it again under another order would record another lead: do not, unless
// the cases are relabelled from sheets drawn under that order.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { orderCandidates } from '../../../apps/studio/src/next/decide/rules.ts'
import { NOW, toCandidate } from '../src/play.ts'
import { loadCases } from '../src/cases.ts'

const file = new URL('../cases/order.json', import.meta.url)
const cases = loadCases(fileURLToPath(new URL('../cases', import.meta.url))).flatMap((c) =>
  c.use === 'order' ? [c] : [],
)
const stamped = cases.map((c) => {
  const lead = orderCandidates(c.input.candidates.map(toCandidate), NOW)[0]?.id
  return lead === undefined ? c : { ...c, input: { candidates: c.input.candidates, lead } }
})
writeFileSync(file, `${JSON.stringify(stamped, null, 2)}\n`)
console.log(`Recorded the lead shown in ${String(stamped.length)} order cases.`)
