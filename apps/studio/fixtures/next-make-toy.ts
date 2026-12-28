// The toy of the evening at the table (table-story.ts), as it stands on the board of the project's room once Mara said that it may: ready, as it was made
// and painted, and looked at by who is there. Only the toy: what was said of it, the letter and the week are hers. SIMULATED (next-make.ts).
import { isOther, type Mask, type Part, type Thing, type Times } from './next-make-thing.ts'

export const TOY_SIZE = { w: 1200, h: 800 }
const PARTS: readonly Part[] = [
  { id: 'small', leaf: 'toy', label: 'The small gear', box: [130, 230, 330, 340], line: 'turns' },
  { id: 'big', leaf: 'toy', label: 'The big gear', box: [470, 90, 620, 620], line: 'safe' },
]
/** It was made before it came. */
const MADE: Times = { begins: 0, parts: 0, looks: 0, each: 0, checks: 0, ready: 1, fails: 1e9, answers: 1e9 }
/** How it looked as it was brought, with each part that was asked for otherwise in another colour; nothing before it was. */
type Draws = (others: { small: boolean; big: boolean }) => Promise<string>
export const brought: { draws: Draws | null; when: number } = { draws: null, when: 0 }
export const isToyThere = (): boolean => brought.draws !== null

const drawn = (mask: Mask) =>
  brought.draws?.({ small: isOther(PARTS, mask, 'small'), big: isOther(PARTS, mask, 'big') }) ?? Promise.resolve('')
export const TOY: Thing = {
  id: '00000000-0000-4000-8000-0000000014a4',
  kind: 'prototype',
  title: 'A toy for Leo',
  by: 'Mara',
  size: TOY_SIZE,
  lines: [
    { id: 'turns', text: 'Two gears he turns by hand' },
    { id: 'safe', text: 'Paint that is safe for a child' },
  ],
  leaves: [{ id: 'toy', label: 'The toy' }],
  parts: PARTS,
  free: [],
  ways: [],
  reads: [],
  first: MADE,
  picture: (_leaf, mask) => drawn(mask),
  text: () => null,
  opens: () => null,
  comes: [{ n: 2, name: 'Tomás', place: 'small', from: 5200, to: 19_000 }],
  says: { name: 'Tomás', place: 'small', text: 'I have beech left over. It’s yours', at: 9000 },
}
