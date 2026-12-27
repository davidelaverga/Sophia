// The colours that what she makes gives to the page it is on, where it has any: a picture its hour, a letter its paper.
import type { Hour, Thing } from './types.ts'

interface HasHour {
  tint: () => Hour | null
}
const hasHour = (thing: Thing): thing is Thing & HasHour => 'tint' in thing && typeof thing.tint === 'function'
export const tonesOf = (thing: Thing | null): Hour | null => (thing && hasHour(thing) ? thing.tint() : null)
