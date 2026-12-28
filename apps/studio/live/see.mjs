// What really is there, for them to look at: photos of a place with who took them, the way there on Google's own map, and the page
// something is from. What they mean is written down by a model; the photos, the way and the page come from who has them, and what is not
// found is said, never painted or made up.
import { reliefer } from './relief.mjs'
import { looker } from './look.mjs'
import { momentOf } from './travel.mjs'

const text = { type: 'string' }
const list = (items) => ({ type: 'array', items })
const one = (...values) => ({ type: 'string', enum: values })
const maybe = { anyOf: [{ type: 'number' }, { type: 'null' }] }
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const WANTED = `Somebody wants to see what something that really exists looks like, and you say what to look for. Their latest words count, and what lies on the table and the talk explain them: "the place", "there" and "it" mean what they are speaking of.
"name": what it is called, as a map or a sign has it, such as "Prato Nevoso" or "Ristorante da Mario". If they want to see the restaurant or the hotel of a trip, take its name from there. An event is seen where it takes place: then it is the square, the hall or the club, and never the name of the event or of who plays there.
"town": the town or area and the country it is in, such as "Frabosa Sottana, Italy". Empty for what is at no place, such as a dish.
"isPlace": true for anything that can be found on a map, false for a dish, an animal, a kind of thing.
"searches": two or three short searches for an archive of photos, the most exact first, each only the name and at most one more word: the name with the town, the name alone, and last the village or the mountain it is at. No words such as "photo" or "winter", unless they asked for winter.
"wish": what they want to see of it, in at most eight words, such as "the dining room" or "the trail in snow"; empty if nothing in particular.
"others": if they want to see several places at once, such as "the first two" or "all three", the others besides the first, each with its own name and town. One name is never two places. Empty otherwise.`

const PICKS = `Photos were found in an archive, each with its title and description. You say which of them really show what somebody wants to see. You do not see them, so go only by what is written.
"shows": "it" if the photo shows that very thing or place; "around" if it shows the village, the mountain or the landscape it is in; "no" for everything else: another place with the same name, a map, a coat of arms, a portrait, a document, a plant or an animal by itself, or where one can't tell.
"says": what it shows in three to eight plain words in English, only what is written there, such as "The village under snow".`

const WAY = `Somebody looks at a way on a map beside you, or wants to, and you write down the whole way as it has to be now. Another service draws it.
Start from the way that is open, if there is one, and change only what their latest words ask for: everything else stays. If none is open, it is the way of the trip that is there, from where they set off to where they go, unless they name other places.
"from", "to" and "stops": as a map finds them: the name with its town and country. Take them as they are written among the known places wherever they mean one of those. The way to an event goes to where it takes place, the square or the hall, and never to the name of the event or of who plays there. If they say no more than "the way back", it goes from where the trip is to where they set off from.
"by": "car", "train", "foot" or "bike". Without a word about it, as it is.
"without": what the way has to avoid: "motorway", "tolls", "ferry". They may take one of these back.
"does": "way" if the map should show it like that; "stops" if they ask where they could stop, eat, rest or see something on the way, without naming a place, or want other places for that than those that were found: then "seeks" says what for in a few words, such as "a place for coffee with a view" or "lunch"; "unclear" if it cannot be known from where or to where: then "ask" is one short question.
"what": what is different from the way that is open, in three to eight words, such as "Without the motorway", "With a stop in Mondovì" or "By train"; for a new one "The way to" and the place.
"at": the hour at which they want to stop, if they said one, as a number such as 14.5, otherwise null. "after": so many hours after they set off, if they said it like that: "about an hour after we leave" is 1, "between one hour and one and a half" is 1.25, otherwise null. "most": no later than so many hours after they set off, if they said so: "one hour, one and a half at most" is 1.5, otherwise null. "until": the latest hour by the clock, if they said one: "between two and half past two" is "at" 14.25 and "until" 14.5, "by one at the latest" is 13; otherwise null.
"detour": by car, whether they would leave the motorway for a stop, from the whole talk and not only from their latest words. "none" if they said that it has to be on the motorway itself, or that they want no detour; "short" if they said that a detour is fine, or want something that is only found off the motorway, such as a certain town, a beach or a trattoria in a village; "unknown" as long as they said nothing of it, which is most often so: that they want lunch, or want to be quick, says neither.
Give empty strings and lists for what does not apply.`

const PAGE = `Somebody wants a page opened, or its address, and you say which one.
"url": the address among the known pages that is the one they mean, exactly as it is written there; empty if none of them is it. A page that only mentions a place is not its own website.
"what": what they want the page of, in a few words, such as "Ristorante da Mario, Limone Piemonte, official website".`
const FINDS = `Find the page somebody wants: the official website of a place, a restaurant or a company, or the page they describe, such as a menu or a booking page. "url": its address exactly as you saw it; the official one before any portal. "name": whose page it is, one to five words. "isOfficial": "yes" if it is their own page, "no" if it is somebody else's about it. An empty "url" if you found none.`

const COMMONS = 'https://commons.wikimedia.org/w/api.php'
/** Who asks, as that archive wants to know it: a program, and nobody in particular. */
const WHO = { 'user-agent': 'SophiaLiveTest/1.0 (a local test page)' }
const plain = (html = '') =>
  html
    .replaceAll(/<[^>]*>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll(/&#0?39;/gu, '’')
    .replaceAll('&nbsp;', ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim()
const httpOnly = (url = '') => {
  const is = url.startsWith('//') ? `https:${url}` : url
  return URL.canParse(is) && /^https?:$/u.test(new URL(is).protocol) ? is : ''
}
/** A photo as the archive gives it, with who took it and under what licence it may be shown; null where that isn't known. */
export function photoOf(page) {
  const [info] = page?.imageinfo ?? []
  const meta = info?.extmetadata ?? {}
  const licence = plain(meta.LicenseShortName?.value)
  const src = httpOnly(info?.thumburl ?? info?.url)
  if (!info || !/^image\/(?:jpeg|png|webp)$/u.test(info.mime ?? '') || licence === '' || src === '') return null
  // Too small to be looked at.
  if (Math.min(info.width, info.height) < 500) return null
  return {
    id: `c${String(page.pageid)}`,
    src,
    wide: info.width,
    tall: info.height,
    title: plain(page.title.replace(/^File:/u, '').replace(/\.\w+$/u, '')).replaceAll('_', ' '),
    about: plain(meta.ImageDescription?.value).slice(0, 220),
    by: plain(meta.Artist?.value).slice(0, 80) || 'unknown photographer',
    licence,
    licenceUrl: httpOnly(meta.LicenseUrl?.value),
    page: httpOnly(info.descriptionurl),
  }
}

/** So many to choose from are enough. */
const ENOUGH = 18
const HOW = { car: 'DRIVE', train: 'TRANSIT', foot: 'WALK', bike: 'BICYCLE' }
const AVOID = { motorway: 'avoidHighways', tolls: 'avoidTolls', ferry: 'avoidFerries' }
/** What is asked of Google for that way, by the same names its map gets. */
export function wayAsked({ from, to, stops = [], by, without = [] }, leaves) {
  const [isCar, isTrain] = [by === 'car', by === 'train']
  // A stop is told by its name, or by where it lies.
  const at = (stop) => (typeof stop === 'string' ? { address: stop } : stop)
  return {
    origin: { address: from },
    destination: { address: to },
    travelMode: HOW[by] ?? 'DRIVE',
    ...(!isTrain && stops.length > 0 && { intermediates: stops.map(at) }),
    ...(isCar && without.length > 0 && { routeModifiers: Object.fromEntries(without.map((is) => [AVOID[is], true])) }),
    ...(isCar && leaves && { routingPreference: 'TRAFFIC_AWARE' }),
    ...((isCar || isTrain) && leaves && { departureTime: leaves.toISOString() }),
  }
}

/** A line as Google writes it, as the points it goes through. */
export function pointsOf(line) {
  const points = []
  let [i, lat, lng] = [0, 0, 0]
  const next = () => {
    let [bits, shift, part] = [0, 0, 32]
    while (part >= 32 && i < line.length) {
      part = line.charCodeAt(i) - 63
      bits += (part & 31) * 2 ** shift
      shift += 5
      i += 1
    }
    return bits % 2 === 1 ? -(bits + 1) / 2 : bits / 2
  }
  while (i < line.length) {
    lat += next()
    lng += next()
    points.push({ lat: lat / 1e5, lng: lng / 1e5 })
  }
  return points
}
/** Where one is after that much of it, of one. */
export function pointOn(line, share) {
  const points = pointsOf(line)
  if (points.length === 0) return null
  const far = (a, b) => Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180))
  const steps = points.slice(1).map((b, n) => far(points[n], b))
  let left = steps.reduce((sum, one) => sum + one, 0) * Math.min(1, Math.max(0, share))
  for (const [n, step] of steps.entries()) {
    if (left <= step) return points[n + 1]
    left -= step
  }
  return points.at(-1)
}
/** How far off a way something may lie and still be on it, in kilometres: a town is known by its middle, and not by its services on the motorway. */
const OFF = 15
/** After what share of a way one is nearest to somewhere, and how far off that is, in kilometres. */
export function shareAt(line, at) {
  const points = pointsOf(line)
  const far = (a, b) => 111.2 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180))
  let [gone, best] = [0, { off: Infinity, gone: 0 }]
  for (const [n, a] of points.entries()) {
    const b = points[n + 1] ?? a
    const step = far(a, b)
    const wide = Math.cos((a.lat * Math.PI) / 180) ** 2
    const [y, x] = [b.lat - a.lat, b.lng - a.lng]
    const all = y * y + x * x * wide
    const into = all === 0 ? 0 : Math.min(1, Math.max(0, ((at.lat - a.lat) * y + (at.lng - a.lng) * x * wide) / all))
    const off = far({ lat: a.lat + y * into, lng: a.lng + x * into }, at)
    if (off < best.off) best = { off, gone: gone + step * into }
    gone += step
  }
  return { share: gone === 0 ? 0 : best.gone / gone, off: best.off }
}
/** Without Google: the way OpenStreetMap knows, and about when one passes each stop. How much longer a stop makes it, it can't say. */
async function roughly(way, leaves, travel, signal) {
  const nothing = { facts: null, line: '' }
  // It can't be told what to avoid, and knows no trains.
  if (!travel || way.by === 'train' || way.without.length > 0) return nothing
  const [from, to, ...stops] = await Promise.all(
    [way.from, way.to, ...way.stops].map((is) =>
      typeof is === 'string'
        ? travel.locates(is, signal)
        : { lat: is.location.latLng.latitude, lng: is.location.latLng.longitude },
    ),
  )
  if (!from || !to || stops.includes(null)) return nothing
  const drive = await (way.by === 'car'
    ? travel.drives(from, to, leaves, signal)
    : travel.goes(way.by, from, to, signal))
  if (!drive?.line) return nothing
  const on = stops.map((at) => shareAt(drive.line, at))
  if (on.some(({ off }) => off > OFF)) return nothing
  const ends = [...on.map(({ share }) => share), 1]
  const legs = ends.map((end, n) => Math.max(0, end - (ends[n - 1] ?? 0)) * drive.hours)
  return { facts: { hours: drive.hours, km: drive.km, over: '', legs, isRough: true }, line: drive.line }
}
/** How long a way takes, and each part of it from stop to stop; nothing where it isn't found out. */
export const reckoner =
  ({ key = '', get = globalThis.fetch, note = () => {}, now = () => new Date(), travel = null }) =>
  async (way, leaves, signal) => {
    if (key === '') return roughly(way, leaves, travel, signal)
    try {
      const r = await get('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': key,
          'x-goog-fieldmask':
            'routes.duration,routes.distanceMeters,routes.description,routes.legs.duration,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify(wayAsked(way, leaves !== null && leaves > now() ? leaves : null)),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12_000)]) : AbortSignal.timeout(12_000),
      })
      const { routes: [is] = [] } = r.ok ? await r.json() : {}
      if (!is) throw new Error(`${String(r.status)}, no way`)
      const hoursOf = (duration) => (Number(String(duration ?? '').replace(/s$/u, '')) || 0) / 3600
      const facts = {
        hours: hoursOf(is.duration),
        km: Math.round((is.distanceMeters ?? 0) / 1000),
        over: is.description ?? '',
        legs: (is.legs ?? []).map(({ duration }) => hoursOf(duration)),
      }
      return { facts, line: is.polyline?.encodedPolyline ?? '' }
    } catch (error) {
      if (signal?.aborted) throw error
      note(`The way was not reckoned: ${error.message}`)
      return roughly(way, leaves, travel, signal)
    }
  }

/** Whether Google's map can stand in the page with this key, asked as the page asks. */
export async function mapTakes(key, get = fetch) {
  if (key === '') return { ok: false, why: 'no key' }
  try {
    const r = await get(`https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=Genova`, {
      headers: { referer: 'http://127.0.0.1:4762/' },
      signal: AbortSignal.timeout(6000),
    })
    const says = r.ok ? '' : plain((await r.text()).slice(0, 4000)).slice(0, 160)
    return { ok: r.ok, why: r.ok ? '' : `${String(r.status)} ${says.replaceAll(key, '…')}`.trim() }
  } catch {
    return { ok: false, why: 'Google’s map did not answer' }
  }
}

export function seer({
  shaped,
  searched,
  talk,
  model,
  travel,
  seenOnly,
  key = '',
  get = globalThis.fetch,
  note = () => {},
  now = () => new Date(),
  reckoned = reckoner({ key, get, note, now, travel }),
  relieved = reliefer({ get, note }),
}) {
  const thinks = (what, rules, content, schema, signal) =>
    shaped(what, { model, rules, content, schema, most: 1600, keep: 0.004, signal })
  const { onMap } = looker({ shaped, model, travel, get, note })
  const about = ({ lines, latest, memory }) =>
    `What lies on the table:\n${memory || 'nothing'}\n\nThe conversation:\n${talk(lines)}\n\nTheir latest words: "${latest}"`

  /* ── Photos ── */
  async function archive(query, signal) {
    const asked = new URLSearchParams({
      action: 'query',
      format: 'json',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata|mime|size',
      iiurlwidth: '1280',
      ...query,
    })
    const stop = AbortSignal.timeout(12_000)
    const until = signal ? AbortSignal.any([signal, stop]) : stop
    const asks = () => get(`${COMMONS}?${asked.toString()}`, { headers: WHO, signal: until })
    try {
      let r = await asks()
      // It is asked by many at once: a moment later there is room again.
      if (r.status === 429) {
        await new Promise((done) => setTimeout(done, Math.min(4, Number(r.headers.get('retry-after')) || 2) * 1000))
        until.throwIfAborted()
        r = await asks()
      }
      if (!r.ok) throw new Error(String(r.status))
      const { query: found } = await r.json()
      return Object.values(found?.pages ?? {}).toSorted((a, b) => a.index - b.index)
    } catch (error) {
      if (signal?.aborted) throw error
      note(`The photo archive did not answer: ${error.message}`)
      return []
    }
  }
  const byName = (search) => ({
    generator: 'search',
    gsrnamespace: '6',
    gsrlimit: '12',
    gsrsearch: `${search.replaceAll(/["|:]/gu, ' ').trim()} filetype:bitmap`,
  })
  const near = ({ lat, lng }) => ({
    generator: 'geosearch',
    ggsnamespace: '6',
    ggslimit: '14',
    ggsradius: '1500',
    ggscoord: `${String(lat)}|${String(lng)}`,
  })
  async function photosOf({ name, town, isPlace, searches, wish }, at, signal) {
    // One after another, and no more than it takes: it is a public archive.
    const all = isPlace && at ? [await archive(near(at), signal)] : []
    for (const search of [...new Set(searches)].slice(0, 3))
      if (all.flat().length < ENOUGH) all.push(await archive(byName(search), signal))
    const photos = [
      ...new Map(
        all.flat().flatMap((page) => {
          const is = photoOf(page)
          return is ? [[is.id, is]] : []
        }),
      ).values(),
    ].slice(0, 30)
    if (photos.length === 0) return []
    const { picks } = await thinks(
      'photos',
      PICKS,
      `They want to see: ${[name, town].filter(Boolean).join(', ')}${wish ? `, above all ${wish}` : ''}\n\nThe photos:\n${photos.map(({ id, title, about: says }) => `${id}: ${title}${says && says !== title ? `. ${says}` : ''}`).join('\n')}`,
      obj({ picks: list(obj({ id: text, shows: one('it', 'around', 'no'), says: text })) }),
      signal,
    )
    const by = new Map(photos.map((photo) => [photo.id, photo]))
    const some = picks.flatMap(({ id, shows, says }) => {
      const photo = by.get(id)
      by.delete(id)
      return photo && shows !== 'no' ? [{ ...photo, shows, says }] : []
    })
    return [...some.filter(({ shows }) => shows === 'it'), ...some.filter(({ shows }) => shows === 'around')].slice(
      0,
      6,
    )
  }

  /** Asked once it is needed; a yes is kept. */
  let embeds = null
  async function takesMap() {
    if (embeds?.ok) return embeds
    embeds = await mapTakes(key, get)
    if (!embeds.ok && key !== '') note(`Google’s map can’t stand in the page: ${embeds.why}`)
    return embeds
  }

  return {
    /** What they want to see, on Google's own card where it is a place, and in photos that may be shown, each with who took it. */
    async photos({ lines, latest, memory }, signal) {
      const is = await thinks(
        'photos wanted',
        WANTED,
        about({ lines, latest, memory }),
        obj({
          name: text,
          town: text,
          isPlace: { type: 'boolean' },
          searches: list(text),
          wish: text,
          others: list(obj({ name: text, town: text })),
        }),
        signal,
      )
      const finds = async ({ name, town }) => {
        const at = await onMap({ name, town }, false, signal)
        return { name, town, place: at?.id ?? '', url: at?.url ?? '', at }
      }
      const [first, ...others] = is.isPlace
        ? await Promise.all([is, ...is.others.slice(0, 3)].map(finds))
        : [{ name: is.name, town: is.town, place: '', url: '', at: null }]
      // Several are seen on Google's cards alone: one of them has no more to show than the next.
      const photos = others.length > 0 ? [] : await photosOf(is, first.at, signal)
      const { at: _at, ...its } = first
      return { ...its, wish: is.wish, photos, others: others.map(({ at: _, ...one }) => one) }
    },
    /** The way as it has to be now, and how long that one takes. */
    async route({ lines, latest, memory, way, places = [], date = '', leaves = null }, signal) {
      const is = await thinks(
        'way',
        WAY,
        `${way ? `The way that is open: from ${way.from} to ${way.to}${way.stops.length > 0 ? ` with stops at ${way.stops.join('; ')}` : ''}, by ${way.by}${way.without.length > 0 ? `, without ${way.without.join(' and ')}` : ''}.` : 'No way is open yet.'}\n\nKnown places:\n${places.map(({ says, name }) => `${says}: ${name}`).join('\n') || 'none'}\n\n${about({ lines, latest, memory })}`,
        obj({
          does: one('way', 'stops', 'unclear'),
          from: text,
          to: text,
          stops: list(text),
          by: one('car', 'train', 'foot', 'bike'),
          without: list(one('motorway', 'tolls', 'ferry')),
          seeks: text,
          at: maybe,
          after: maybe,
          most: maybe,
          until: maybe,
          detour: one('none', 'short', 'unknown'),
          ask: text,
          what: text,
        }),
        signal,
      )
      const isWhole = is.from !== '' && is.to !== ''
      if (!isWhole) return { ...is, does: 'unclear', facts: null }
      const at = date === '' ? now() : momentOf(date, leaves ?? 9)
      return { ...is, facts: is.does === 'way' ? (await reckoned(is, at, signal)).facts : null }
    },
    /** The same for a way that is known already, such as one that was pressed. */
    way: async ({ way, date = '', leaves = null }, signal) => ({
      facts: (await reckoned(way, date === '' ? now() : momentOf(date, leaves ?? 9), signal)).facts,
    }),
    /** The ground that way goes over, as high as it really is, with the way on it: for a map of the page's own, where Google's can't stand. */
    async relief({ way = null, line = '', marks = [] }, signal) {
      const is = way ? await reckoned(way, now(), signal) : { facts: null, line }
      return { ground: is.line || marks.length > 0 ? await relieved(is.line, signal, marks) : null, facts: is.facts }
    },
    embeds: takesMap,
    /** The page they mean: one that is known, or else it is looked for. */
    async site({ lines, latest, memory, pages = [] }, signal, came = () => {}) {
      const is = await thinks(
        'page wanted',
        PAGE,
        `Known pages:\n${pages.map(({ name, url }) => `${name}: ${url}`).join('\n') || 'none'}\n\n${about({ lines, latest, memory })}`,
        obj({ url: text, what: text }),
        signal,
      )
      const known = pages.find(({ url }) => url === is.url)
      if (known) return { ...known, isOfficial: true, found: true }
      const { is: page, seen } = await searched(
        'page',
        {
          rules: FINDS,
          content: `The page they want: ${is.what}`,
          schema: obj({ url: text, name: text, isOfficial: one('yes', 'no') }),
          tell: (what) => came({ tell: what }),
          calls: 3,
        },
        signal,
      )
      const url = httpOnly(seenOnly(page.url, seen))
      return { url, name: page.name || is.what, isOfficial: page.isOfficial === 'yes', found: url !== '' }
    },
  }
}
