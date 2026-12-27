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
const TOKENS = [
  '--vn-motion-duration-focus',
  '--vn-motion-duration-enter',
  '--vn-motion-duration-press',
  '--vn-motion-duration-reduced',
  '--vn-motion-easing-settle',
  '--vn-radius-card',
  '--vn-color-card-lead',
] as const

/** Set on the page's root while a journey lasts, so the rest of Home can let go as quickly as the card does. */
export const TRAVELLING = 'data-vn-travel'

/**
 * The ground of the page the card opens, read once it stands: the growing surface ends in it, so nothing changes
 * colour as the journey lands (the card's own face is white, a project's page is not).
 */
const GROUND = '--vn-travel-ground'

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

/** As much of an element as `landing` asks: whether it is drawn at all. */
interface Drawn {
  getClientRects: () => ArrayLike<unknown>
}

/**
 * The page the move opened: the `main` that is not Home's and is drawn. A place can keep another `main` in the
 * document, hidden (Places renders today's Home before Personal, hidden while Personal shows): that one is no
 * destination, and a card named after it would have nothing to grow into (Codex P2 on #669). An element with no box
 * is hidden by itself or by an ancestor. Null while none is there yet.
 */
export const landing = <T extends Drawn>(doc: { querySelectorAll: (selector: string) => ArrayLike<T> }): T | null =>
  Array.from(doc.querySelectorAll('main:not([data-next])')).find((main) => main.getClientRects().length > 0) ?? null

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

/** On Home while it is being left in the one room: its things lie down on their pieces (use-float.ts). */
export const LEAVING = 'data-leaving'

/** How long they have for it before the room turns to the next section. */
export const LIES_MS = 260

/**
 * Leaves Home for another section of the one room (features/map/world): what was held up goes back to its piece, and the
 * room turns from there. Nothing is replaced on the screen, so no picture of it is taken. Elsewhere, and for someone who
 * asked for less motion, the move is simply made.
 */
export function leave(go: () => void): void {
  const home = document.querySelector<HTMLElement>('main[data-next]')
  // Its board has nothing held up: it makes way as what comes is there (app/one-take.ts).
  if (!home || home.hasAttribute('data-boards') || !document.documentElement.hasAttribute('data-world') || still()) {
    go()
    return
  }
  // The first press is the one that is on its way.
  if (home.hasAttribute(LEAVING)) return
  home.setAttribute(LEAVING, '')
  setTimeout(() => {
    flushSync(go)
    home.removeAttribute(LEAVING)
  }, LIES_MS)
}

/** Makes the move `go`, with `from` growing into the page it opens where that can be drawn. */
export function travel(from: HTMLElement | null, go: () => void): void {
  if (document.documentElement.hasAttribute('data-world')) {
    leave(go)
    return
  }
  if (!from || typeof document.startViewTransition !== 'function' || still()) {
    go()
    return
  }
  const root = document.documentElement
  const drawn = getComputedStyle(from)
  for (const token of TOKENS) root.style.setProperty(token, drawn.getPropertyValue(token))
  root.setAttribute(TRAVELLING, '')
  from.style.setProperty('view-transition-name', TRAVEL)
  let landed: HTMLElement | null = null
  const transition = document.startViewTransition(async () => {
    flushSync(go)
    from.style.removeProperty('view-transition-name')
    landed = await found(() => landing<HTMLElement>(document), LAND_MS)
    landed?.style.setProperty('view-transition-name', TRAVEL)
    root.style.setProperty(GROUND, getComputedStyle(document.body).backgroundColor)
  })
  const clear = () => {
    landed?.style.removeProperty('view-transition-name')
    root.removeAttribute(TRAVELLING)
    root.style.removeProperty(GROUND)
    for (const token of TOKENS) root.style.removeProperty(token)
  }
  transition.finished.then(clear, clear)
  // A journey started while another runs skips the first: its `ready` rejects, which says nothing worth hearing.
  transition.ready.catch(() => undefined)
}
