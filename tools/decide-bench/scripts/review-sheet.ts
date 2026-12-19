// Writes the sheets the owner corrects: every case with its draft label (labels-to-correct.csv), and the sixty cases he
// labels again a week later without seeing the first answers (labels-second-pass.csv), from which his self-agreement is
// reported (07 §3). Usage: node tools/decide-bench/scripts/review-sheet.ts OUT_DIR
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { USES, loadCases } from '../src/cases.ts'
import { toSheet } from '../src/sheet.ts'

const out = process.argv[2]
if (out === undefined) throw new Error('give the folder to write the sheets to')
const cases = loadCases(join(import.meta.dirname, '..', 'cases'))
// Three in every ten of each use: 30 + 15 + 15 = 60.
const again = USES.flatMap((use) => cases.filter((c) => c.use === use).filter((_, i) => i % 10 < 3))
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'labels-to-correct.csv'), toSheet(cases))
writeFileSync(join(out, 'labels-second-pass.csv'), toSheet(again, true))
console.log(`${String(cases.length)} cases to correct, ${String(again.length)} for the second pass`)
