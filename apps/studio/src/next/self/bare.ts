// A paper on the stage that isn't something Sophia made: the person's notes, their taste, or one of the ways something is shown. It has its place there as
// the rest does, and none of what one can do with what is made.
import type { Thing } from './types.ts'

const nothing = () => undefined
type Is = Pick<Thing, 'id' | 'name' | 'el' | 'wide' | 'made' | 'own'>
export const bare = (is: Is): Thing => ({
  ...is,
  versions: [],
  at: -1,
  compares: false,
  comparable: false,
  how: null,
  rests: null,
  look: null,
  stays: nothing,
  wears: nothing,
  show: nothing,
  compare: nothing,
  keep: nothing,
  goBack: nothing,
  undo: nothing,
  open: nothing,
  copy: () => Promise.resolve(),
  save: nothing,
})
