// Says before the start whether Google takes the key (start.command), in words anyone can act on. The key comes in by the environment and
// is never printed. It ends with 0 where all of it answers, 2 where the key itself is wrong, and 3 where a part is refused.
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
const key = (process.env.GOOGLE_MAPS_API_KEY ?? '').trim()
const [checks, map] = await Promise.all([traveller({ key }).checks(), mapTakes(key)])
const all = Object.entries({ ...checks, Embed: map.ok ? 'ok' : map.why })
const refused = all.filter(([, is]) => is !== 'ok')
if (refused.some(([, is]) => is.includes('API_KEY_INVALID'))) {
  console.log('Google does not know this key. Copy it again with Show key: it has 39 characters and starts with AIza.')
  process.exit(2)
}
if (refused.length > 0) {
  const says = ([name, is]) => `${NAMES[name]} ${WHY.find(([part]) => part.test(is))?.[1] ?? `did not answer (${is})`}.`
  console.log(refused.map(says).join(' '))
  process.exit(3)
}
console.log('Google takes the key: places, routes and trains, weather, and the map with a route.')
