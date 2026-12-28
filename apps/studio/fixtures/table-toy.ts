// What the evening at the table knows of the toy (table-story.ts): how many teeth it has, how it looks, and what was found out about it. There is one of
// it: whoever changes it, by hand or by asking, all that was made from it is told (table-knows.ts).
import { PLAIN, written, type Look } from './gears/finish.ts'

export interface Toy {
  teeth: number
  look: Look
}
export const toy: Toy = { teeth: 10, look: PLAIN }
/** Its look as one line, for whatever draws it and for its versions. */
export const lookLine = (): string => written(toy.look)

const told = new Set<() => void>()
export const onToy = (tell: () => void): void => void told.add(tell)
export function toyIs(next: Partial<Toy>): void {
  const was = `${String(toy.teeth)} ${lookLine()}`
  Object.assign(toy, next)
  if (`${String(toy.teeth)} ${lookLine()}` !== was) for (const tell of told) tell()
}
export const looks = (next: Partial<Look>): void => toyIs({ look: { ...toy.look, ...next } })
