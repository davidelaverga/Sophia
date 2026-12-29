// Whether Google is there for maps, ways, trains, the weather and pictures of places. Without it much is only rough, and that is never kept
// quiet: it is said once, as it begins to matter, and stands with a button on what it is missing from; and she knows it too. The key is asked for in a
// window of the computer, and never in the page.
import { note } from '../src/next/self/acts.ts'
import { make } from '../src/next/self/things/thing.ts'
import { ask, whyOf } from './live-ask.ts'

/** Null until it is known. */
let isThere: boolean | null = null
export const hasGoogle = (): boolean => isThere !== false
/** What she and whoever decides have to know of it; nothing where all is as it should be. */
export const googleSaid = (): string =>
  hasGoogle()
    ? ''
    : 'Google is not connected in this talk: hours on the way are only approximate, from OpenStreetMap; the weather is Open-Meteo’s; there are no trains, no detours in minutes and no pictures of places. If they ask for any of it or for Google, say plainly that Google isn’t connected, and that “Connect Google” is a press away, on the way or the place it is missing from. Never look for it elsewhere instead.'

const CONNECTS = 'Connect Google'
const IS = 'Google isn’t connected.'
const WHY = `${IS} Times are approximate, and there are no pictures of places.`
/** So long it is said, unless it is pointed at or answered. */
const SAID_FOR = 14_000

const press = (label: string, run: () => void): HTMLButtonElement => {
  const el = make('button', { type: 'button', class: 'text-button' }, label)
  el.addEventListener('click', run)
  return el
}

/** It comes out of the field, and goes back into it (next/room-look/rise.ts); one of it at a time. */
function risen(says: string, presses: readonly HTMLButtonElement[], staysFor: number | null): void {
  document.querySelector('.live-connected')?.remove()
  // The tip for the keys waits for its turn.
  const el = make('div', { class: 'live-connected', 'data-rises': '', 'data-guide': 'held', role: 'status' })
  el.append(make('span', {}, says), ...presses)
  document.body.append(el)
  if (staysFor === null) return
  let goes = 0
  const lets = () => (goes = window.setTimeout(() => el.remove(), staysFor))
  const holds = () => window.clearTimeout(goes)
  for (const on of ['pointerenter', 'focusin'] as const) el.addEventListener(on, holds)
  for (const off of ['pointerleave', 'focusout'] as const) el.addEventListener(off, lets)
  lets()
}
const goesIn = () => document.querySelector('.live-connected')?.remove()

let told: (says: string) => void = () => undefined
/** What stands for it on the things it is missing from. */
const offers = new Set<HTMLElement>()

async function connects(): Promise<void> {
  risen('A window on this computer asks for the key.', [], null)
  try {
    const is = await ask('connects', {})
    isThere = is.isThere
    risen(is.says, isThere ? [] : [press('Try again', () => void connects()), press('Not now', goesIn)], 6000)
    if (!isThere) return
    note('Google is connected')
    for (const one of offers) one.remove()
    told('Google is connected now: exact ways, trains, its weather and its pictures of places are there from now on.')
  } catch (e: unknown) {
    risen(whyOf(e), [press('Try again', () => void connects()), press('Not now', goesIn)], SAID_FOR)
  }
}

let wasSaid = false
/** Said once, as it begins to matter: where a way or a place is made without it. */
export function saysGoogle(): void {
  if (hasGoogle() || wasSaid) return
  wasSaid = true
  risen(WHY, [press(CONNECTS, () => void connects()), press('Not now', goesIn)], SAID_FOR)
}
/** And on the thing it is missing from, for as long as it is; nothing where it is there. */
export function offersGoogleHere(): HTMLElement[] {
  if (isThere) return []
  const el = press(CONNECTS, () => void connects())
  // What was kept from last time is there before that is known.
  el.hidden = isThere === null
  offers.add(el)
  saysGoogle()
  return [el]
}

/** `tells` hears of it as it changes. */
export async function followsGoogle(tells: (says: string) => void): Promise<void> {
  told = tells
  const { key } = await ask('map', {})
  isThere = key !== ''
  for (const one of offers) {
    if (isThere) one.remove()
    else one.hidden = false
  }
  if (!isThere) note('Google isn’t connected', 'no')
}
