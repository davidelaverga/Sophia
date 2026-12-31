// The pilot's look for today's room (VP-07, the «Violet field» chosen on 2026-12-18). Today's room is not the
// pilot's to edit, so the pilot marks the page's root while a project is on screen and its own sheet (room-look.css)
// restyles the room under that mark. The look is drawn over the Studio's paper, so the root is held on paper while the
// mark is there, whatever appearance the person keeps: their choice (`sophia.theme`) is never written, and it shows
// again the moment the mark goes.
// What the person chose is heard all the same: at night, by the hour or by their choice (app/night.ts), the root has `data-night` too, and the
// same look takes the night's colours (theme/night.css).
import { nightNow, onNight } from '../../app/night.ts'
import { applyTheme } from '../../app/theme.ts'
import { tokens } from '../theme/tokens.ts'

/** The root's mark: room-look.css and violet.css's tokens answer to it. */
export const ROOM_LOOK = 'data-next-room'
/** And its mark at night. */
export const NIGHT = 'data-night'

/** As much of the page's root as the look touches, so a test can give its own. */
export type Root = {
  dataset: Record<string, string | undefined>
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
}

/** Marks the root and puts it on paper, by day or by night. Writes only what is not already so: it is called again on every change. */
export function putOn(root: Root, night = false): void {
  if (root.dataset['nextRoom'] === undefined) root.setAttribute(ROOM_LOOK, '')
  if (root.dataset['theme'] !== 'light') root.dataset['theme'] = 'light'
  if (night === (root.dataset['night'] !== undefined)) return
  if (night) root.setAttribute(NIGHT, '')
  else root.removeAttribute(NIGHT)
}

/** The ground at night (theme/night.css), for what isn't drawn by a sheet. */
const DARK = '#111217'
/** The browser's chrome in the field's ground, where the Studio would put its paper's, and the tab's mark in the inks for it. */
function chrome(night: boolean): void {
  const ground = night ? DARK : tokens['color.atmosphere.base']
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground)
  const mark = night ? '/favicon-dark.svg' : '/favicon-light.svg'
  document.querySelector('link[rel="icon"][type="image/svg+xml"]')?.setAttribute('href', mark)
}

/**
 * Wears the look until the returned function is called. The Studio puts the kept appearance back on the root when the
 * system's changes or another tab chooses one (app/theme.ts); the look answers each time, so the room never turns dark
 * under a light sheet. Taking it off gives the root back to the Studio's own rule.
 */
export function wearRoomLook(): () => void {
  const root = document.documentElement
  const again = () => {
    const night = nightNow()
    putOn(root, night)
    chrome(night)
  }
  const quiet = onNight(again)
  again()
  const seen = new MutationObserver(again)
  seen.observe(root, { attributes: true, attributeFilter: ['data-theme', ROOM_LOOK] })
  return () => {
    seen.disconnect()
    quiet()
    root.removeAttribute(ROOM_LOOK)
    root.removeAttribute(NIGHT)
    applyTheme()
  }
}
