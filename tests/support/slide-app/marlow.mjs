import assert from 'node:assert/strict'
import { rgb } from '../../../renderers/web/deck/outline.ts'

export const title = 'Marlow Picture House preview'
export const brief =
  'Sophia, create a short editable slide deck for the host of a two-minute preshow at the fictional Marlow Picture House. Give first-time silent film viewers a reason to watch the same scene twice without spoiling the ending. In our original short The Spare Key, a hotel porter pockets a key when a guest turns away. The exact same footage plays twice. Live pianist Jo Bell improvises both times, first with a skipping rhythm and then with a slow, uneven pulse. There is no recorded score. After the second screening the host invites the audience to compare what they believed about the porter. Keep the plot to these facts.'
export const edit =
  'Sophia, change only the title color on the last slide. Pick a noticeably different color with strong contrast that suits this deck. Keep all wording, positions, notes and everything else exactly as they are.'
export const facts = {
  source: 'Fictional Marlow Picture House preshow brief supplied in this conversation.',
  headers: [],
  rows: [],
  series: 0,
  maximum: 0,
  exhibits: 'optional',
}
export function checkEdit(original, proposal) {
  const expected = structuredClone(original)
  const titleBox = expected.slides.at(-1).layout.title
  const ink = proposal.slides.at(-1).layout.title[5]
  assert.notEqual(rgb(ink), rgb(titleBox[5]))
  titleBox[5] = ink
  assert.deepEqual(proposal, expected, 'unrelated change')
}
