// What was brought to the board of the project's room from somebody's own space, whatever it is (live-room.ts): it stands there ready, as it looked when it
// left. Only that: nothing of the talk it was made in. The room and who is in it are the fixture's (next-make.ts).
import type { Thing, Times } from './next-make-thing.ts'

/** It was made before it came. */
const MADE: Times = { begins: 0, parts: 0, looks: 0, each: 0, checks: 0, ready: 1, fails: 1e9, answers: 1e9 }
export interface Brought {
  id: string
  kind: Thing['kind']
  title: string
  size: Thing['size']
  /** Its picture, by its address on this page. */
  picture: string
  /** What it is for, in a few words. */
  says: readonly string[]
}
export const broughtHere: { of: Thing; when: number }[] = []
/** Brought once more, it is as it is now. */
export function bringsHere({ id, kind, title, size, picture, says }: Brought): void {
  const of: Thing = {
    id,
    kind,
    title,
    by: 'Mara',
    size,
    lines: says.map((text, i) => ({ id: `line-${String(i)}`, text })),
    leaves: [{ id: 'it', label: title }],
    parts: [],
    free: [],
    ways: [],
    reads: [],
    first: MADE,
    picture: () => Promise.resolve(picture),
    text: () => null,
    opens: () => null,
    comes: [],
    says: { name: '', place: '', text: '', at: Number.MAX_SAFE_INTEGER },
  }
  const at = broughtHere.findIndex((one) => one.of.id === id)
  broughtHere.splice(at < 0 ? broughtHere.length : at, at < 0 ? 0 : 1, { of, when: Date.now() })
}
export const isBroughtHere = (of: Thing): boolean => broughtHere.some((one) => one.of.id === of.id)
