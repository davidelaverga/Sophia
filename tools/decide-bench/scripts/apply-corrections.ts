// Applies a filled review sheet to the case files: a row whose last column is "ok" confirms the draft, any other entry
// replaces it, and an empty one leaves the draft a draft. Format the case files afterwards.
// Usage: node tools/decide-bench/scripts/apply-corrections.ts SHEET.csv
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { USES, loadCases } from '../src/cases.ts'
import { applySheet } from '../src/sheet.ts'

const sheet = process.argv[2]
if (sheet === undefined) throw new Error('give the path of the filled sheet')
const dir = join(import.meta.dirname, '..', 'cases')
const { cases, changed } = applySheet(loadCases(dir), readFileSync(sheet, 'utf8'))
for (const use of USES) {
  const own = cases.filter((c) => c.use === use)
  writeFileSync(join(dir, `${use}.json`), `${JSON.stringify(own, null, 2)}\n`)
}
console.log(`${String(changed)} labels corrected or confirmed`)
