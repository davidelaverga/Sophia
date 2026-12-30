// How large a page is seen that was laid out for a size of its own (framed.ts). Pure.
import type { PageIs } from './record.ts'

export type Size = NonNullable<PageIs['page']['size']>
/** Narrower than that, what is made smaller to its width can’t be read or pressed any more. */
const NARROW = 620
/** How large it is seen, in a box of that size. */
export const seenAs = (size: Size, box: Size): number =>
  box.width < NARROW
    ? Math.max(box.width / size.width, box.height / size.height)
    : Math.min(box.width / size.width, box.height / size.height)
