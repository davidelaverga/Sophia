// The service areas right on a drive, one after another: where they are is asked of a map, and not of the web, which knows only a few of them.
// Of Google only the place and its number are taken, which is what may be kept of it; what an area is called comes from OpenStreetMap, or is
// found on a page. Which side of the road it is on is told by the way itself: one across the road takes an exit and a turn (live/options.mjs).
import { pointsOf, shareAt } from './see.mjs'
import { apart } from './travel.mjs'

/** So near the line of the way, in kilometres, a service area lies. */
const BESIDE = 0.4
/** Two maps mean the same one. */
const SAME = 0.6
/** Nobody stops right after they set off, nor just before they are there. */
const ENDS = 0.25
const ASKED = [
  { textQuery: 'motorway service area', includedType: 'rest_stop' },
  { textQuery: 'motorway service area restaurant' },
]

/** A line of at most so many points, the first and the last among them. */
function thinned(points, most) {
  const every = Math.max(1, Math.ceil(points.length / (most - 1)))
  return points.filter((_, i) => i % every === 0 || i === points.length - 1)
}

export function wayside({ key = '', get = globalThis.fetch, note = () => {} }) {
  const until = (signal, ms) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms))
  async function ofGoogle(line, signal) {
    const all = await Promise.all(
      ASKED.map(async (asked) => {
        const r = await get('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': key,
            'x-goog-fieldmask': 'places.id,places.location',
          },
          body: JSON.stringify({
            ...asked,
            pageSize: 20,
            searchAlongRouteParameters: { polyline: { encodedPolyline: line } },
          }),
          signal: until(signal, 10_000),
        })
        if (!r.ok) throw new Error(`Google, ${String(r.status)}`)
        const { places = [] } = await r.json()
        return places.map(({ id, location: at }) => ({ id, name: '', lat: at.latitude, lng: at.longitude }))
      }),
    )
    return all.flat()
  }
  async function ofOpenMap(line, signal) {
    const along = thinned(pointsOf(line), 160)
      .map(({ lat, lng }) => `${lat.toFixed(4)},${lng.toFixed(4)}`)
      .join(',')
    const r = await get('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': 'SophiaLiveTest/1.0 (a local test page)',
      },
      body: new URLSearchParams({
        data: `[out:json][timeout:8];nwr["highway"="services"](around:600,${along});out center tags;`,
      }),
      signal: until(signal, 9000),
    })
    if (!r.ok) throw new Error(`OpenStreetMap, ${String(r.status)}`)
    const { elements = [] } = await r.json()
    return elements.flatMap(({ lat, lon, center, tags = {} }) => {
      const at = center ?? { lat, lon }
      return Number.isFinite(at.lat) && tags.name ? [{ id: '', name: tags.name, lat: at.lat, lng: at.lon }] : []
    })
  }
  /** All beside that line, with how long after they set off they are there; nothing where no map answers. */
  return async function areas({ line, hours }, signal) {
    const some = (ask) =>
      ask.catch((error) => {
        if (signal?.aborted) throw error
        note(`The service areas were not told: ${error.message}`)
        return []
      })
    const [google, open] = await Promise.all([
      key === '' ? [] : some(ofGoogle(line, signal)),
      some(ofOpenMap(line, signal)),
    ])
    const all = []
    for (const one of [...google, ...open]) {
      const known = all.find((other) => apart(one, other) < SAME && (one.name === '' || other.name === ''))
      if (known) known.name ||= one.name
      else all.push({ ...one })
    }
    return all.flatMap((one) => {
      const { share, off } = shareAt(line, one)
      const after = share * hours
      return off <= BESIDE && after >= ENDS && after <= hours - ENDS ? [{ ...one, after }] : []
    })
  }
}
