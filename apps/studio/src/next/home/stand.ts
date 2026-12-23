// How what needs a person stands on Home over the project's model (docs/plans/project-map.md): one at a time. It stands
// in words, with nothing around them, in the middle of the air; the rest are named where they are, each by a small tag
// over its own piece. Here is where the tags go: straight over their pieces, the later ones higher where two would meet,
// and never into the words. Pure: pieces and sizes in, places out.

export interface Tag {
  readonly id: string
  readonly w: number
  readonly h: number
  /** Where it hangs from: the middle of its piece, or a place on the page for what has none. */
  readonly x: number
  readonly y: number
  /** It has a piece: it stands over it, on a stem. */
  readonly piece: boolean
  /** It is one of a list on the wall (home-room.css): it is where it is, whatever is near. */
  readonly row?: boolean
}

export interface Put {
  readonly left: number
  readonly top: number
  /** From its foot down to its piece, and how far along its foot that is; no stem for what has no piece. */
  readonly stem: number
  readonly at: number
}

export interface Air {
  readonly w: number
  /** Where the words end: no tag of a piece goes higher. */
  readonly top: number
  /** How far over its piece a tag stands. */
  readonly stem?: number
}

/** So far, unless it is said; and the least between two. */
export const STEM = 30
const APART = 8
/** How far in from the end of a tag its stem may be. */
const IN = 14

const between = (n: number, low: number, high: number) => Math.max(low, Math.min(Math.max(low, high), n))

interface Taken extends Put {
  w: number
  h: number
}

const meets = (left: number, top: number, { w, h }: Tag, t: Taken) =>
  left < t.left + t.w + APART && left + w + APART > t.left && top < t.top + t.h + APART && top + h + APART > t.top

/** As low as it goes over its piece without covering one that already stands. */
function clearOf(left: number, from: number, tag: Tag, taken: readonly Taken[]): number {
  let top = from
  for (;;) {
    const on = taken.find((t) => meets(left, top, tag, t))
    if (!on) return top
    top = on.top - APART - tag.h
  }
}

/** Every tag's place. Those nearest to the eye are put first, so a stem never crosses the tag of a piece before it. */
export function tagsAt(tags: readonly Tag[], air: Air): Map<string, Put> {
  const taken: Taken[] = []
  const places = new Map<string, Put>()
  for (const tag of tags.toSorted((a, b) => Number(a.piece) - Number(b.piece) || b.y - a.y)) {
    const { id, w, h, x, y, piece, row } = tag
    const left = between(x - w / 2, 0, air.w - w)
    const free = row ? y - h : clearOf(left, y - h - (piece ? (air.stem ?? STEM) : 0), tag, taken)
    const top = piece ? Math.max(air.top, free) : free
    const put = { left, top, stem: piece ? Math.max(0, y - top - h) : 0, at: between(x - left, IN, w - IN) }
    taken.push({ ...put, w, h })
    places.set(id, put)
  }
  return places
}

/** How far the standing one is thrown before the next takes its place, and how near the words a tag is let go to stand. */
const THROWN = 150
const NEAR = 40

/** Which one stands once `id` was let go: itself, brought up to the words; the next, when the standing one was thrown. */
export function standsAfter(
  { id, stands, order }: { id: string; stands: string | null; order: readonly string[] },
  { far, middle }: { far: number; middle: number },
  words: number,
): string | null {
  if (id !== stands) return middle < words + NEAR ? id : stands
  if (far < THROWN) return stands
  return order[(order.indexOf(id) + 1) % order.length] ?? stands
}
