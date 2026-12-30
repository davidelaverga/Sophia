// How much of the room is drawn on this page: the same on any machine. With `fx=graphics` a `fixture.graphics` event says what is known of how it goes, as
// the room and the battery do elsewhere; with `fx=graphics=real` they do here too, for whoever measures it. Simulated.
import { holdGraphics, tellGraphics } from '../src/app/graphics.ts'
import type { Heard } from '../src/app/graphics-mind.ts'

export function toldGraphics(told: boolean, real: boolean): void {
  if (!real) holdGraphics()
  if (!told) return
  window.addEventListener('fixture.graphics', (e) => {
    if (e instanceof CustomEvent) tellGraphics(e.detail as Heard) // oxlint-disable-line typescript/no-unsafe-type-assertion -- the page's own tests say it
  })
}
