// A press on a card leaves Home for its record. Where the browser has View Transitions, the card is what travels: it
// grows into the page it opens, in the focus time, instead of one screen replacing another. The card is named for the
// journey, the move is made, the page it lands on takes the same name once it stands, and the browser draws the way
// between them. Without View Transitions, or for someone who asked for less motion, the move is simply made.
import { flushSync } from 'react-dom'

/** The name the card and the page it becomes share for one journey (home.css draws it). */
export const TRAVEL = 'vn-travel'

/** How long the page that opens is waited for before the journey goes on without it (then the screens only fade). */
export const LAND_MS = 500

/** The tokens the journey is drawn by. They live on Home, which leaves; the page's root holds them while it lasts. */
const TOKENS = ['--vn-motion-duration-focus', '--vn-motion-duration-press', '--vn-motion-easing-settle'] as const

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The card a candidate's press was made on: its larger view when that is open, else the card in the field. */
export function cardOf(candidateId: string): HTMLElement | null {
  const slot = [...document.querySelectorAll<HTMLElement>('[data-next] [data-slot]')].find(
    (el) => el.dataset['slot'] === candidateId,
  )
  return (
    slot?.querySelector<HTMLElement>('.vs-focus') ?? slot?.querySelector<HTMLElement>('.vs-stays > .vs-card') ?? null
  )
}

/** The page the move opened: a `main` that is not Home's. Null while it is not there yet. */
export const landing = (doc: ParentNode): HTMLElement | null => doc.querySelector<HTMLElement>('main:not([data-next])')

/** Looks until `find` has it or `ms` have passed. By timer: frames may not run while a transition holds the page. */
export const found = <T>(
  find: () => T | null,
  ms: number,
  now: () => number = () => performance.now(),
): Promise<T | null> =>
  new Promise((resolve) => {
    const until = now() + ms
    const look = () => {
      const it = find()
      if (it !== null || now() >= until) resolve(it)
      else setTimeout(look, 16)
    }
    look()
  })

/** Makes the move `go`, with `from` growing into the page it opens where that can be drawn. */
export function travel(from: HTMLElement | null, go: () => void): void {
  if (!from || typeof document.startViewTransition !== 'function' || still()) {
    go()
    return
  }
  const root = document.documentElement
  const drawn = getComputedStyle(from)
  for (const token of TOKENS) root.style.setProperty(token, drawn.getPropertyValue(token))
  from.style.setProperty('view-transition-name', TRAVEL)
  let landed: HTMLElement | null = null
  const transition = document.startViewTransition(async () => {
    flushSync(go)
    from.style.removeProperty('view-transition-name')
    landed = await found(() => landing(document), LAND_MS)
    landed?.style.setProperty('view-transition-name', TRAVEL)
  })
  const clear = () => {
    landed?.style.removeProperty('view-transition-name')
    for (const token of TOKENS) root.style.removeProperty(token)
  }
  transition.finished.then(clear, clear)
  // A journey started while another runs skips the first: its `ready` rejects, which says nothing worth hearing.
  transition.ready.catch(() => undefined)
}
