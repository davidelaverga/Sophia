// Whether Google is there for maps, ways, trains, the weather and pictures of places. Without it much is only rough, and that is never kept
// quiet: it stands in the page with a button, and she knows it too. The key is asked for in a window of the computer, and never in the page.
import { note } from '../src/next/self/acts.ts'
import { make } from '../src/next/self/things/thing.ts'
import { ask, whyOf } from './live-ask.ts'

let isThere = true
export const hasGoogle = (): boolean => isThere
/** What she and whoever decides have to know of it; nothing where all is as it should be. */
export const googleSaid = (): string =>
  isThere
    ? ''
    : 'Google is not connected in this talk: hours on the way are only approximate, from OpenStreetMap; the weather is Open-Meteo’s; there are no trains, no detours in minutes and no pictures of places. If they ask for any of it or for Google, say plainly that Google isn’t connected, and that “Connect Google” is a press away in the corner of the page. Never look for it elsewhere instead.'

const CONNECTS = 'Connect Google'
const IS = 'Google isn’t connected.'
/** Read out in any case, and seen where there is room for it. */
const SO = ' Times are approximate, and there are no pictures of places.'
const WHY = `${IS}${SO}`
/** `told` hears of it as it changes. */
export async function followsGoogle(told: (says: string) => void): Promise<void> {
  const { key } = await ask('map', {})
  isThere = key !== ''
  if (isThere) return
  note('Google isn’t connected', 'no')
  const says = make('p', { role: 'status' }, IS, make('span', {}, SO))
  const press = make('button', { type: 'button' }, CONNECTS)
  // It has that corner: the tip for the keys waits for its turn there.
  const el = make('div', { class: 'live-connected', 'data-guide': 'held' }, says, press)
  press.addEventListener('click', () => {
    press.disabled = true
    says.textContent = 'A window on this computer asks for the key.'
    void ask('connects', {})
      .then(
        (is) => {
          isThere = is.isThere
          says.textContent = isThere ? is.says : `${is.says} ${WHY}`
          if (!isThere) return
          note('Google is connected')
          press.remove()
          window.setTimeout(() => el.remove(), 6000)
          told(
            'Google is connected now: exact ways, trains, its weather and its pictures of places are there from now on.',
          )
        },
        (e: unknown) => (says.textContent = whyOf(e)),
      )
      .finally(() => (press.disabled = false))
  })
  document.body.append(el)
}
