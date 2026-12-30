// How much the app draws of what it could (docs/plans/graphics.md): as this person said for this browser, or, where they said nothing, as much as
// the device can take (graphics-mind.ts). It is about the room, her light and what gives them back; never about what is written, which is as sharp in
// all of them once nothing moves.
import { useSyncExternalStore } from 'react'
import { hears, mindOf, type Graphics, type Heard, type Level, type Says } from './graphics-mind.ts'

export type { Graphics, Level, Says } from './graphics-mind.ts'
const GRAPHICS: readonly Graphics[] = ['auto', 'low', 'medium', 'high']

/** Where this browser keeps it. */
const KEY = 'sophia.graphics.v1'
const isOne = (value: unknown): value is Graphics => GRAPHICS.some((one) => one === value)

function kept(): Graphics {
  try {
    const value = localStorage.getItem(KEY)
    return isOne(value) ? value : 'auto'
  } catch {
    return 'auto'
  }
}

let mind = mindOf('auto')
let isRead = false
const now = () => {
  if (!isRead) mind = mindOf(kept())
  isRead = true
  return mind
}

const told = new Set<() => void>()
const saying = new Set<(says: Says) => void>()

/** A page that shows how it is, and not how it goes (the fixtures'), has the same on any machine. */
let isHeld = false
export const holdGraphics = (): void => {
  isHeld = true
}

/** Something is known of how it goes: it may be otherwise from now on, and is said. */
export function hearGraphics(heard: Heard): void {
  if (!isHeld || heard.is === 'chose') tellGraphics(heard)
}
/** Said by such a page itself. */
export function tellGraphics(heard: Heard): void {
  const was = now()
  const next = hears(was, heard)
  mind = next.mind
  if (mind.level !== was.level || mind.choice !== was.choice) for (const tell of told) tell()
  if (next.says) for (const say of saying) say(next.says)
}

/** What someone chose, or that it goes by itself; and what there is of it now. */
export const graphicsNow = (): Graphics => now().choice
export const levelNow = (): Level => now().level

export function chooseGraphics(choice: Graphics): void {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {
    // A browser that keeps nothing still has the choice for this visit.
  }
  hearGraphics({ is: 'chose', choice })
}

/** Another tab of the app chose: it is this one's too. */
const theirs = ({ key }: StorageEvent) => {
  if (key === KEY && kept() !== now().choice) hearGraphics({ is: 'chose', choice: kept() })
}

export function onGraphics(tell: () => void): () => void {
  if (told.size === 0) window.addEventListener('storage', theirs)
  told.add(tell)
  return () => {
    told.delete(tell)
    if (told.size === 0) window.removeEventListener('storage', theirs)
  }
}
export function onSaid(say: (says: Says) => void): () => void {
  saying.add(say)
  return () => saying.delete(say)
}

export const useGraphics = (): Graphics => useSyncExternalStore(onGraphics, graphicsNow, () => 'auto')
export const useLevel = (): Level => useSyncExternalStore(onGraphics, levelNow, () => 'medium')
