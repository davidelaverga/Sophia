// Writes the sheets the owner labels. PRIMARY: labels-blind-held-out.csv, the held-out third with no draft and no
// reason shown; the same sheet filled again a week later gives his self-agreement (07 §3). SECONDARY:
// labels-drafts-tuning-set.csv, the tuning set with the script's draft and its reason beside each case.
// Usage: node tools/decide-bench/scripts/review-sheet.ts OUT_DIR
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadCases } from '../src/cases.ts'
import { toBlindSheet, toDraftsSheet } from '../src/sheet.ts'

const out = process.argv[2]
if (out === undefined) throw new Error('give the folder to write the sheets to')
const cases = loadCases(join(import.meta.dirname, '..', 'cases'))
const held = cases.filter((c) => c.heldOut)
const tuning = cases.filter((c) => !c.heldOut)
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'labels-blind-held-out.csv'), toBlindSheet(held))
writeFileSync(join(out, 'labels-drafts-tuning-set.csv'), toDraftsSheet(tuning))
console.log(`${String(held.length)} held-out cases to label blind, ${String(tuning.length)} tuning cases with drafts`)
