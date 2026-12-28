// Google's key for maps, ways, trains and the weather: whether Google takes it, in words anyone can act on, and asked for in a hidden window
// while the program runs, so that nobody has to start again for it. The key is never printed, saved, or given to the page to pass on.
import { execFile } from 'node:child_process'
import { mapTakes } from './see.mjs'
import { traveller } from './travel.mjs'

const NAMES = { Places: 'Places API (New)', Routes: 'Routes API', Weather: 'Weather API', Embed: 'Maps Embed API' }
const WHY = [
  [/SERVICE_DISABLED/u, 'is not enabled in your Google project'],
  [/BLOCKED/u, 'is not allowed for this key'],
  [/BILLING/u, 'needs billing to be on'],
  // What Google says where no key, or an empty one, arrives too.
  [/ACCESS_DENIED/u, 'got no key from here, or does not let this Google project in'],
  [/HTTP_REFERRER|IP_ADDRESS/u, 'is limited to certain websites or addresses for this key'],
]
/** What was pasted, told by its form alone: of the key itself nothing is ever said. */
export function formSaid(key) {
  if (key === '') return 'Nothing was pasted.'
  if (key.startsWith('sk-')) return 'That is an OpenAI key. A Google key starts with AIza.'
  if (key.startsWith('re_')) return 'That is a Resend key. A Google key starts with AIza.'
  if (!key.startsWith('AIza'))
    return `That is no Google key: it starts with AIza. What was pasted has ${String(key.length)} characters.`
  return key.length === 39 ? '' : `A Google key has 39 characters, and what was pasted has ${String(key.length)}.`
}
/** "yes" where all of it answers, "part" where something is refused, "no" where the key itself is wrong. */
export async function triesKey(key, checks = () => traveller({ key }).checks(), map = () => mapTakes(key)) {
  const form = formSaid(key)
  if (form !== '') return { takes: 'no', says: `${form} Copy it again with “Show key” in Google Cloud.` }
  const [services, embed] = await Promise.all([checks(), map()])
  const refused = Object.entries({ ...services, Embed: embed.ok ? 'ok' : embed.why }).filter(([, is]) => is !== 'ok')
  if (refused.some(([, is]) => is.includes('API_KEY_INVALID')))
    return {
      takes: 'no',
      says: 'Google does not know this key, though it has the right form. Copy it again with “Show key” in Google Cloud.',
    }
  if (refused.length === 0)
    return { takes: 'yes', says: 'Google takes the key: places, routes and trains, weather, and the map with a route.' }
  const said = ([name, is]) => `${NAMES[name]} ${WHY.find(([part]) => part.test(is))?.[1] ?? `did not answer (${is})`}.`
  return { takes: 'part', says: refused.map(said).join(' ') }
}

const DIALOG =
  'text returned of (display dialog (item 1 of argv) default answer "" with hidden answer with title "Sophia: Google" buttons {"Not now", "Use this key"} default button "Use this key" cancel button "Not now")'
/** The window on this Mac; null where they closed it, or there is none. */
const asksFor = (says) =>
  new Promise((done) => {
    execFile('osascript', ['-e', 'on run argv', '-e', DIALOG, '-e', 'end run', says], (error, out) =>
      done(error ? null : out.trim()),
    )
  })
/** Asked until Google takes it, or they have enough of it. */
export async function asksKey(asks = asksFor, tries = triesKey) {
  let says = 'Google Maps key. It stays in the running program and is not saved.'
  for (;;) {
    const key = await asks(says)
    if (key === null) return { key: '', takes: 'no', says: 'Google is still not connected.' }
    const is = await tries(key)
    if (is.takes !== 'no') return { key, ...is }
    says = is.says
  }
}
