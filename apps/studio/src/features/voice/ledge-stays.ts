// From one section to the next the foot of the project is the same (docs/plans/one-place-two-ways.md), though each section draws its own:
// the one that goes leaves its surface where it was until the next is there, which begins from it. Outside React.
import type { Part } from './ledge.ts'

let left: { el: HTMLElement; at: Part; timer: ReturnType<typeof setTimeout> } | null = null

/** A section takes less than this to be there; where none comes, as on Home, it isn't waited for. */
const STAYS = 640
const LOOKS = 60
/** But in what of it is on its way out (app/one-take.ts). */
const inProject = () => document.querySelector('.view-nav:not([data-leaves] *)') !== null

function gone() {
  if (!left) return
  clearTimeout(left.timer)
  left.el.remove()
  left = null
}

/** `at`: where it was, in the window; and `paper`, what colour, as it was last seen. */
export function leave(ledge: HTMLElement, at: Part, paper: string): void {
  gone()
  const copy = ledge.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return
  for (const el of copy.querySelectorAll<HTMLElement>('.ledge-goo > div')) el.style.background = paper
  copy.classList.add('ledge-stays')
  document.body.append(copy)
  left = { el: copy, at, timer: setTimeout(gone, STAYS) }
  setTimeout(() => !inProject() && gone(), LOOKS)
}

/** Whether one goes from another section to this: what is on the foot was there already, and doesn't come in again. */
export const goesOn = (): boolean => left !== null

/** Where the last one was, for the next to begin from; it is there from now on, and what was left goes. */
export function take(): Part | null {
  const at = left?.at ?? null
  gone()
  return at
}
