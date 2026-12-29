// What was asked of the server and hasn't answered yet, and whether it answers at all (docs/plans/always-known.md). Every request goes through one
// door (renew.ts), so this is known in one place for all of the app: what was pressed says how it goes, and Sophia and the page's foot say it too
// (app/Reach.tsx, features/map/world/answers.ts). Outside React. Without someone who shows it, nothing here does anything.

/** How it ended: done; refused, with an answer; or lost, with none. */
export type Ended = 'done' | 'refused' | 'lost'
/** And how it is on its way: just gone, taking long, or waiting here for the connection. */
export type Going = 'works' | 'slow' | 'waits'

/** Longer than this it is said to take long. */
export const SLOW_MS = 4000
/** What is written within this of a press is what that press did. */
const BY_PRESS = 700
/** Without an answer so many times one after another it isn't one request any more: it is the server. */
const QUIET_AFTER = 2

export interface Link {
  is: 'here' | 'offline' | 'quiet'
  /** What was pressed with no connection, and goes as soon as there is one. */
  held: number
  /** On its way for long. */
  slow: number
}
export interface Told {
  /** What was pressed for it; null where nobody pressed anything. */
  by: HTMLElement | null
  /** Somebody pressed for it, though what they pressed may be gone from the page by now. */
  asked: boolean
  is: Going | Ended
  /** It had been said that it took long, or waited: how it ends is said too. */
  long: boolean
}

let shows = false
let link: Link = { is: 'here', held: 0, slow: 0 }
let missed = 0
const links = new Set<() => void>()
const tells = new Set<(told: Told) => void>()

function set(next: Partial<Link>): void {
  const now = { ...link, ...next }
  if (now.is === link.is && now.held === link.held && now.slow === link.slow) return
  link = now
  for (const one of links) one()
}
const tell = (told: Told) => {
  for (const one of tells) one(told)
}

export const linkNow = (): Link => link
export const onLink = (listen: () => void): (() => void) => {
  links.add(listen)
  return () => links.delete(listen)
}
/** Each thing that sets out, and each that ends. */
export const onGoing = (listen: (told: Told) => void): (() => void) => {
  tells.add(listen)
  return () => tells.delete(listen)
}

/* ── What was pressed ── */
let pressed: { el: HTMLElement; at: number } | null = null
const PRESSES = 'button, a[href], [role="menuitem"], [role="switch"], input[type="checkbox"], label'
const press = ({ target }: Event) => {
  const el = target instanceof Element ? target.closest<HTMLElement>(PRESSES) : null
  if (el) pressed = { el, at: performance.now() }
}
/** Enter in a field presses what sends it. */
const enters = (e: KeyboardEvent) => {
  if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof HTMLElement)) return
  if (e.target.matches('input, textarea')) pressed = { el: e.target, at: performance.now() }
}
const isAsked = (): boolean => pressed !== null && performance.now() - pressed.at < BY_PRESS
const byPress = (): HTMLElement | null => (pressed && isAsked() && pressed.el.isConnected ? pressed.el : null)

/** Not said, there is one: only a page has it. */
const isOffline = () => typeof navigator !== 'undefined' && 'onLine' in navigator && !navigator.onLine

/** Shown from now on, until told to stop: only then does anything wait here for the connection. */
export function followsGoing(): () => void {
  shows = true
  const turned = () => {
    if (!isOffline()) missed = 0
    set({ is: isOffline() ? 'offline' : 'here' })
  }
  turned()
  document.addEventListener('click', press, true)
  document.addEventListener('keydown', enters, true)
  window.addEventListener('online', turned)
  window.addEventListener('offline', turned)
  return () => {
    shows = false
    document.removeEventListener('click', press, true)
    document.removeEventListener('keydown', enters, true)
    window.removeEventListener('online', turned)
    window.removeEventListener('offline', turned)
    link = { is: 'here', held: 0, slow: 0 }
  }
}

/** Resolves at once where there is a connection, or nobody shows that there is none; and else once there is. Never rejects but by `signal`. */
export function whenBack(signal?: AbortSignal): Promise<void> {
  if (!shows || !isOffline()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const goes = () => {
      window.removeEventListener('online', goes)
      signal?.removeEventListener('abort', stops)
      resolve()
    }
    const stops = () => {
      window.removeEventListener('online', goes)
      reject(new DOMException('Stopped while it waited', 'AbortError'))
    }
    if (signal?.aborted) return stops()
    window.addEventListener('online', goes)
    signal?.addEventListener('abort', stops, { once: true })
  })
}

/** What is asked waits here for the connection, and is then sent as if it had just been pressed: it was never sent before. */
export async function holds(signal?: AbortSignal): Promise<void> {
  if (!shows || !isOffline()) return
  const [by, asked] = [byPress(), isAsked()]
  set({ held: link.held + 1 })
  tell({ by, asked, is: 'waits', long: true })
  try {
    await whenBack(signal)
    if (by?.isConnected) pressed = { el: by, at: performance.now() }
  } finally {
    set({ held: link.held - 1 })
  }
}

/** Something is asked of the server that changes something: told as it goes, and by what is called here as it ends. */
export function sets(): (ended: Ended) => void {
  if (!shows) return () => undefined
  const [by, asked] = [byPress(), isAsked()]
  let long = false
  tell({ by, asked, is: 'works', long })
  const slow = setTimeout(() => {
    long = true
    set({ slow: link.slow + 1 })
    tell({ by, asked, is: 'slow', long })
  }, SLOW_MS)
  return (ended) => {
    clearTimeout(slow)
    if (long) set({ slow: link.slow - 1 })
    tell({ by, asked, is: ended, long })
  }
}

/** Whether the server answered: any answer of its own is one. */
export function answered(is: boolean): void {
  if (!shows || isOffline()) return
  missed = is ? 0 : missed + 1
  if (is) set({ is: 'here' })
  else if (missed >= QUIET_AFTER) set({ is: 'quiet' })
}
