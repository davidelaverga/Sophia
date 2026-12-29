// Whether it is night in the pilot (docs/plans/night.md): one answer for all of it, so that no section is ever lit while the one beside it is
// dark. It is as the person said for this browser (theme.ts); where they said nothing, as the hour is.
import { useSyncExternalStore } from 'react'
import { KEY, keptTheme, onTheme, resolveTheme, type Theme } from './theme.ts'
import { isEvening } from './time-words.ts'

/** What it goes by; `hour`: nobody chose. */
export type Light = Theme | 'hour'

export const lightChosen = (): Light => keptTheme() ?? 'hour'

/** Pure: what a choice comes to at that hour. */
export const nightOf = (light: Light, now: Date, systemLight?: boolean): boolean =>
  light === 'hour'
    ? isEvening(now)
    : light === 'system'
      ? resolveTheme(light, systemLight) === 'dark'
      : light === 'dark'

const isNight = (): boolean => nightOf(lightChosen(), new Date())

/** As it is shown: every part of the page turns at the same moment, and never one of them by itself. */
let shown: boolean | null = null
const told = new Set<() => void>()
function look(): void {
  const next = isNight()
  if (next === shown) return
  shown = next
  for (const tell of told) tell()
}
/** How the page goes to it when it is only the hour that has come (turn-light.ts). */
let byItself = (change: () => void): void => change()
export const onClock = (goes: (change: () => void) => void): void => {
  byItself = goes
}

export const nightNow = (): boolean => shown ?? isNight()

/** It may have become day or night: another choice, the system's own, or the hour. */
const OFTEN = 20_000
function follow(): () => void {
  const system = matchMedia('(prefers-color-scheme: light)')
  const quiet = onTheme(look)
  const comes = () => isNight() !== shown && byItself(look)
  const clock = setInterval(comes, OFTEN)
  // Another tab of the app chose: it is this one's too.
  const theirs = ({ key }: StorageEvent) => key === KEY && comes()
  system.addEventListener('change', comes)
  window.addEventListener('storage', theirs)
  return () => {
    quiet()
    window.removeEventListener('storage', theirs)
    clearInterval(clock)
    system.removeEventListener('change', comes)
    shown = null
  }
}

let stops: (() => void) | null = null
/** Told once it is the other. */
export function onNight(listen: () => void): () => void {
  told.add(listen)
  stops ??= follow()
  look()
  return () => {
    told.delete(listen)
    if (told.size > 0) return
    stops?.()
    stops = null
  }
}

export const useNight = (): boolean => useSyncExternalStore(onNight, nightNow, () => false)
export const useLight = (): Light => useSyncExternalStore(onTheme, lightChosen, () => 'hour')
