// How much of the room is drawn on this page: the same on any machine, unless it is told how it goes (`fx=graphics`; then a `fixture.graphics` event
// says what is known of it, as the room and the battery do). Simulated.
import { hearGraphics, holdGraphics } from '../src/app/graphics.ts'
import type { Heard } from '../src/app/graphics-mind.ts'

export function toldGraphics(told: boolean): void {
  if (!told) return holdGraphics()
  window.addEventListener('fixture.graphics', (e) => {
    if (e instanceof CustomEvent) hearGraphics(e.detail as Heard) // oxlint-disable-line typescript/no-unsafe-type-assertion -- the page's own tests say it
  })
}
