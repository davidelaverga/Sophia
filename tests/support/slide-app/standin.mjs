// The sole scripted provider. No synthetic slide prose, styling or authored geometry.
import { readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { digest } from '../../../renderers/web/deck/outline.ts'

export const brief =
  'Sophia, create a short editable slide deck for a two-minute docent rehearsal at fictional West Arch Night School. Reuse Calder Row’s illustrated window correction from the archive so volunteers can explain the maker credits without a spreadsheet.'
export const edit = 'Sophia, on slide 3 change the Swifts label to white. Leave everything else unchanged.'
export const facts = {
  source:
    'Calder Row Museum, fictional object file including the signed drawing, guild invoice, treatment log and current pane survey.',
  headers: [],
  rows: [],
  series: 0,
  maximum: 0,
  exhibits: 'optional',
}
export const calder = '68d814767ad6b29c903f1d6d417ba08f9d48bc001b78b834b7d5dd29fcf3c806'
export function replay(request) {
  const folder = process.env.SC1_CALDER
  assert.equal(digest(read(join(folder, 'candidate.pptx'))), calder)
  const raw = read(join(folder, 'proposal.private'))
  assert.equal(digest(raw), '6f3e8f0486a48a065d6cff002341a8ce4b766b1c58483b987e171b0925ff9eb9')
  assert.equal(request.goal, brief)
  // Replay the archived specialist’s narrative pages. The original source includes no chart rows in this task.
  const pages = JSON.parse(raw).filter((s) => s.kind !== 'data')
  if (request.parent) {
    assert.equal(request.change, edit)
    assert.deepEqual(request.existing, pages)
    pages[2].art.find((a) => a[0] === 'swifts-label')[6] = '#FFFFFF'
  }
  return JSON.stringify(pages)
}

export const title = 'West Arch docent rehearsal'
export function checkEdit(original, proposal) {
  const before = structuredClone(original)
  const target = before.slides[2].art.find((a) => a[0] === 'swifts-label')
  assert.notEqual(target[6], '#FFFFFF')
  target[6] = '#FFFFFF'
  assert.deepEqual(proposal, before, 'unrelated change')
}
