// What is so about getting somewhere: where it is, how long the way takes, which trains go, what the sky and the snow will be like. Asked of
// services that know it, and never of a model. With a key of Google's it is Google's (places, routes, trains, the hours of the day); without
// one the way is OpenStreetMap's (OSRM) and the sky is Open-Meteo's, which has the snow in either case, and no train is known.
// Nothing about the person goes along: only a place, a date and an hour.
const HOUR = 3_600_000
const WAIT = 12_000
const OPEN = 'https://api.open-meteo.com/v1/forecast'
const FROM = {
  google: { name: 'Google Maps', url: 'https://www.google.com/maps' },
  osrm: { name: 'OpenStreetMap, OSRM', url: 'https://www.openstreetmap.org/copyright' },
  open: { name: 'Open-Meteo', url: 'https://open-meteo.com/' },
}
const pad = (n) => String(n).padStart(2, '0')
/** That hour of that day, where the person is. */
export const momentOf = (date, hour) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, Math.floor(hour), Math.round((hour % 1) * 60))
}
/** The hour a moment has, counted from the beginning of that day: 25 is one o'clock in the night after. */
export const hourAt = (date, moment) => (new Date(moment).getTime() - momentOf(date, 0).getTime()) / HOUR
/** How far from each other two places are, in kilometres. */
export const apart = (a, b) => 111.2 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180))
const seconds = (duration) => Number(String(duration ?? '').replace(/s$/u, '')) || 0

/* ── Trains, as Google gives them ── */
const TRAINS = new Set([
  'HEAVY_RAIL',
  'HIGH_SPEED_TRAIN',
  'LONG_DISTANCE_TRAIN',
  'COMMUTER_TRAIN',
  'RAIL',
  'INTERCITY_RAIL',
])
/** One connection: when it goes and arrives, and each train of it; null where there is no train in it. */
export function connectionOf(route, date) {
  const steps = (route.legs ?? []).flatMap(({ steps: some = [] }) => some)
  const rides = steps.flatMap(({ transitDetails: is }) => {
    if (!is?.stopDetails?.departureTime || !is.stopDetails.arrivalTime) return []
    const line = is.transitLine ?? {}
    return [
      {
        from: is.stopDetails.departureStop?.name ?? '',
        to: is.stopDetails.arrivalStop?.name ?? '',
        leaves: hourAt(date, is.stopDetails.departureTime),
        arrives: hourAt(date, is.stopDetails.arrivalTime),
        line: line.nameShort || line.name || '',
        company: line.agencies?.[0]?.name ?? '',
        url: line.agencies?.[0]?.uri ?? '',
        isTrain: TRAINS.has(line.vehicle?.type ?? ''),
        stops: is.stopCount ?? 0,
      },
    ]
  })
  if (!rides.some(({ isTrain }) => isTrain)) return null
  const [first, last] = [rides[0], rides.at(-1)]
  // Before the first and after the last of them one walks.
  const walks = (some) =>
    some.reduce((all, step) => all + (step.transitDetails ? 0 : seconds(step.staticDuration)), 0) / 3600
  const at = steps.findIndex(({ transitDetails }) => transitDetails)
  const end = steps.findLastIndex(({ transitDetails }) => transitDetails)
  return {
    leaves: first.leaves,
    arrives: last.arrives,
    changes: rides.length - 1,
    before: walks(steps.slice(0, at)),
    after: walks(steps.slice(end + 1)),
    fare: route.localizedValues?.transitFare?.text ?? '',
    rides,
  }
}
/** The same train, counted from a day before. */
const laterBy = (one, hours) => ({
  ...one,
  leaves: one.leaves + hours,
  arrives: one.arrives + hours,
  rides: one.rides.map((ride) => ({ ...ride, leaves: ride.leaves + hours, arrives: ride.arrives + hours })),
})
const leaving = (date, hours) => hours.map((hour) => ({ departureTime: momentOf(date, hour).toISOString() }))
const arriving = (date, hours) => hours.map((hour) => ({ arrivalTime: momentOf(date, hour).toISOString() }))
/** Who has to be there at an hour takes one that arrives before it; else they go in the morning. */
const whenThere = ({ there, leave = 7.5, arrive = null }) =>
  arrive === null
    ? leaving(there, [leave, leave + 1.5, leave + 3])
    : arriving(there, [arrive, arrive - 1.25, arrive - 2.5])
/** Home when they said; or in the evening, and on the morning after a night there. */
function whenBack({ back, by = null, home = null, night = 0 }) {
  if (home !== null) return leaving(back, [home, home + 1.25, home + 2.5])
  if (by !== null) return arriving(back, [by, by - 1.25])
  return leaving(back, night > 0 ? [9, 11, 14] : [16.5, 18, 19.5])
}
/** Nobody changes more often to be on the way for longer; nor, leaving at the same time, to be there later. */
const isWorse = (one, other) =>
  (one.changes > other.changes && one.leaves <= other.leaves && one.arrives >= other.arrives) ||
  (one.changes >= other.changes && one.leaves === other.leaves && one.arrives > other.arrives)
/** Each once, as they go. */
export function inOrder(some, called) {
  const key = ({ leaves, arrives }) => `${leaves.toFixed(3)} ${arrives.toFixed(3)}`
  return [...new Map(some.filter(Boolean).map((one) => [key(one), one])).values()]
    .toSorted((a, b) => a.leaves - b.leaves || a.arrives - b.arrives)
    .filter((one, _, all) => !all.some((other) => isWorse(one, other)))
    .map((one, i) => ({ id: `${called}${String(i + 1)}`, ...one }))
}

/* ── The sky ── */
const WMO = [
  [[0, 1], 'clear'],
  [[2], 'some clouds'],
  [[3], 'cloudy'],
  [[45, 48], 'fog'],
  [[71, 73, 75, 77, 85, 86], 'snow'],
  [[95, 96, 99], 'thunder'],
]
const skyOf = (code) => WMO.find(([codes]) => codes.includes(code))?.[1] ?? 'rain'
/** What Google calls it, in as few kinds. */
function kindOf(type = '') {
  if (/SNOW|FLURR|BLIZZARD/u.test(type)) return 'snow'
  if (/THUNDER/u.test(type)) return 'thunder'
  if (/RAIN|SHOWER|DRIZZLE|HAIL|SLEET/u.test(type)) return 'rain'
  if (/FOG|HAZE|MIST/u.test(type)) return 'fog'
  if (/^CLEAR|MOSTLY_CLEAR/u.test(type)) return 'clear'
  return /PARTLY/u.test(type) ? 'some clouds' : 'cloudy'
}
const BY_DAY = { from: 7, to: 21 }
const nextDay = (date) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}
/** An hour there, counted from the beginning of that day: what is after midnight goes on counting. Null on any other day. */
const countedFrom = (date, day, hour) => (day === date ? hour : day === nextDay(date) ? hour + 24 : null)
/** The hours of that day from Open-Meteo, and how much snow lies and falls. */
export function openSky(is, date, when = BY_DAY) {
  const { hourly: h } = is
  const all = h.time.flatMap((time, i) => {
    const hour = countedFrom(date, time.slice(0, 10), Number(time.slice(11, 13)))
    return hour === null ? [] : [{ i, hour }]
  })
  const at = all.filter(({ hour }) => hour < 24)
  const hours = all
    .filter(({ hour }) => hour >= when.from && hour <= when.to)
    .map(({ i, hour }) => ({
      hour,
      temp: h.temperature_2m[i],
      sky: skyOf(h.weather_code[i]),
      wet: h.precipitation_probability?.[i] ?? null,
      wind: h.wind_speed_10m?.[i] ?? null,
    }))
  const noon = at.find(({ hour }) => hour === 12)?.i
  const lies = noon === undefined ? null : h.snow_depth?.[noon]
  const falls = at.reduce((all, { i }) => all + (h.snowfall?.[i] ?? 0), 0)
  return {
    hours,
    snow: {
      depth: lies === null || lies === undefined ? null : Math.round(lies * 100),
      falls: Math.round(falls * 10) / 10,
    },
    height: is.elevation ?? null,
  }
}

/** How much of what was said to be around it is around that one. */
/** Without its accents: the same town is written with them in one language, and without in another. */
const plain = (words) => words.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase()
const around = ({ country, code, admin1, admin2, admin3, name }, parts) => {
  const its = plain([country, ...calledIn(code), admin1, admin2, admin3, name].filter(Boolean).join(' '))
  return parts.filter((part) => its.includes(plain(part))).length
}
/** What people call a country in their own language: «Italia» and «Italien» are Italy, and no other place. */
const COUNTRIES = ['en', 'es', 'it', 'fr', 'de', 'pt', 'nl'].map(
  (of) => new Intl.DisplayNames([of], { type: 'region' }),
)
const calledIn = (code) => (/^[a-z]{2}$/iu.test(code ?? '') ? COUNTRIES.map((all) => all.of(code.toUpperCase())) : [])
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
/** Every country by all of those names. */
const NAMED = new Set(
  LETTERS.flatMap((a) => LETTERS.flatMap((b) => COUNTRIES.map((all) => all.of(a + b))))
    .filter((name) => name && name.length > 2)
    .map((name) => plain(name)),
)
/** They named a country, and it isn’t there: a town of that name, and not the one they mean. */
const isAbroad = (is, parts) =>
  Boolean(is.country) &&
  parts.some((part) => NAMED.has(plain(part)) && around({ country: is.country, code: is.code }, [part]) === 0)

/** The same of one that OpenStreetMap's finder gives. */
const regionOf = ({ country, countrycode, state, county, city, name }) => ({
  country,
  code: countrycode,
  admin1: state,
  admin2: county,
  admin3: city,
  name,
})

/** Why, in Google's one word for it, such as API_KEY_INVALID. */
const reasonOf = (is) => is?.error?.details?.find(({ reason }) => reason)?.reason ?? is?.error?.status ?? ''

export function traveller({ key, get = globalThis.fetch, note = () => {}, now = () => new Date() }) {
  async function asks(what, url, more = {}, signal = undefined) {
    const stop = AbortSignal.timeout(WAIT)
    const res = await get(url, { ...more, signal: signal ? AbortSignal.any([signal, stop]) : stop })
    const is = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`${what}: ${String(res.status)} ${reasonOf(is)}`.trim())
    return is
  }
  const google = (what, url, mask, body, signal) =>
    asks(
      what,
      url,
      {
        ...(body && { method: 'POST', body: JSON.stringify(body) }),
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': key,
          ...(mask && { 'x-goog-fieldmask': mask }),
        },
      },
      signal,
    )
  /** The first of them that answers; what doesn't is told where the test runs, and never made up. */
  async function either(...ways) {
    for (const way of ways.filter(Boolean)) {
      try {
        const is = await way()
        if (is) return is
      } catch (error) {
        if (error?.name === 'AbortError') throw error
        note(`Not answered: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    return null
  }

  /** Where it is. */
  const locates = (name, signal) =>
    either(
      key &&
        (async () => {
          const { places: [one] = [] } = await google(
            'places',
            'https://places.googleapis.com/v1/places:searchText',
            'places.id,places.location,places.googleMapsUri,places.photos.name',
            { textQuery: name, pageSize: 1 },
            signal,
          )
          return (
            one && {
              id: one.id ?? '',
              lat: one.location.latitude,
              lng: one.location.longitude,
              url: one.googleMapsUri ?? '',
              // Whether its card has anything to show; the photos themselves are only ever on that card.
              photos: one.photos?.length ?? 0,
            }
          )
        }),
      // OpenStreetMap's own finder knows a museum or a square as well, and a town by either of its names; where it lies has to be as they said.
      async () => {
        // Said twice, as the town of a place that is the town itself, it is still the town.
        const parts = [...new Set(name.split(',').map((part) => part.trim()))]
        const rest = parts.slice(1)
        const at = `https://photon.komoot.io/api/?limit=5&lang=en&q=${encodeURIComponent(parts.join(', '))}`
        const { features = [] } = await asks('places', at, {}, signal)
        const one = features.find(({ properties: is }) => around(regionOf(is), rest) === rest.length)
        const [lng, lat] = one?.geometry.coordinates ?? []
        return one ? { lat, lng, url: '' } : null
      },
      async () => {
        // Its towns are known by their own name, and which of those with that name it is, by what is around it.
        const parts = name.split(',').map((part) => part.trim())
        for (const part of parts.slice(0, 3)) {
          const at = `https://geocoding-api.open-meteo.com/v1/search?count=10&name=${encodeURIComponent(part)}`
          const { results = [] } = await asks('geocoding', at, {}, signal)
          // One of that name in another country is not the one they mean: then it is not known.
          const rest = parts.filter((other) => other !== part)
          const [one] = results
            .map((is) => ({ ...is, code: is.country_code }))
            .filter((is) => !isAbroad(is, parts))
            .map((is) => ({ ...is, near: around(is, rest) }))
            .toSorted((a, b) => b.near - a.near || (b.population ?? 0) - (a.population ?? 0))
          if (one) return { lat: one.latitude, lng: one.longitude, url: '' }
        }
        return null
      },
    )
  const point = ({ lat, lng }) => ({ location: { latLng: { latitude: lat, longitude: lng } } })
  /** By car, leaving then. */
  const drives = (from, to, leaves, signal) =>
    either(
      key &&
        (async () => {
          const { routes: [one] = [] } = await google(
            'routes',
            'https://routes.googleapis.com/directions/v2:computeRoutes',
            'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
            {
              origin: point(from),
              destination: point(to),
              travelMode: 'DRIVE',
              ...(leaves > now() && { routingPreference: 'TRAFFIC_AWARE', departureTime: leaves.toISOString() }),
            },
            signal,
          )
          return (
            one && {
              hours: seconds(one.duration) / 3600,
              km: Math.round(one.distanceMeters / 1000),
              line: one.polyline?.encodedPolyline ?? '',
              traffic: true,
              source: FROM.google,
            }
          )
        }),
      async () => {
        const at = `${String(from.lng)},${String(from.lat)};${String(to.lng)},${String(to.lat)}`
        const { routes: [one] = [] } = await asks(
          'osrm',
          `https://router.project-osrm.org/route/v1/driving/${at}?overview=simplified&geometries=polyline`,
          {},
          signal,
        )
        return (
          one && {
            hours: one.duration / 3600,
            km: Math.round(one.distance / 1000),
            line: one.geometry,
            traffic: false,
            source: FROM.osrm,
          }
        )
      },
    )
  /** On foot or by bike, as OpenStreetMap's own servers reckon it. */
  const goes = (by, from, to, signal) =>
    either(async () => {
      const at = `${String(from.lng)},${String(from.lat)};${String(to.lng)},${String(to.lat)}`
      const url = `https://routing.openstreetmap.de/routed-${by}/route/v1/driving/${at}?overview=simplified&geometries=polyline`
      const { routes: [one] = [] } = await asks(by, url, {}, signal)
      return one && { hours: one.duration / 3600, km: Math.round(one.distance / 1000), line: one.geometry }
    })
  /** The trains at that time, from Google's timetables; none where there is no key, or where it knows none. */
  async function trainsAt(from, to, date, when, signal) {
    const { routes = [] } = await google(
      'trains',
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      'routes.legs.steps.transitDetails,routes.legs.steps.staticDuration,routes.localizedValues.transitFare',
      {
        origin: point(from),
        destination: point(to),
        travelMode: 'TRANSIT',
        computeAlternativeRoutes: true,
        transitPreferences: { allowedTravelModes: ['TRAIN'] },
        ...when,
      },
      signal,
    )
    return routes.map((route) => connectionOf(route, date))
  }
  /** Those of a day, there in the morning and back in the evening; `by` is when they have to be home. */
  async function trains(from, to, asked, signal) {
    if (!key) return null
    const { there, back, by = null, isLoose = false, night = 0 } = asked
    const some = (called, whens, run) =>
      Promise.all(whens.map((when) => run(when).catch((error) => (note(`Trains: ${error.message}`), [])))).then((all) =>
        inOrder(all.flat(), called),
      )
    const [out, returns] = await Promise.all([
      some('t', whenThere(asked), (when) => trainsAt(from, to, there, when, signal)),
      some('r', whenBack(asked), (when) => trainsAt(to, from, back, when, signal)),
    ])
    const inTime = by === null ? returns : returns.filter(({ arrives, after }) => arrives + after <= by + 0.02)
    // Who goes for one thing only may well find no train home that night: the way there is known all the same.
    if (out.length === 0 || (inTime.length === 0 && !isLoose)) return null
    return { there: out, back: inTime.map((one) => laterBy(one, night)), source: FROM.google }
  }
  /** The hours of that day there, or the ones that are asked for, also in the night after it, and the snow; nothing where it is too far away to be told. */
  async function sky({ lat, lng }, date, signal, when = BY_DAY) {
    const far = (momentOf(date, 12).getTime() - now().getTime()) / (24 * HOUR)
    if (far > 15 || far < -1) return null
    const fields = 'temperature_2m,precipitation_probability,weather_code,wind_speed_10m,snowfall,snow_depth'
    const [open, own] = await Promise.all([
      either(async () => {
        const at = `${OPEN}?latitude=${String(lat)}&longitude=${String(lng)}&hourly=${fields}&start_date=${date}&end_date=${when.to >= 24 ? nextDay(date) : date}&timezone=auto`
        return openSky(await asks('open-meteo', at, {}, signal), date, when)
      }),
      far < 9.5 && key ? either(() => googleSky({ lat, lng }, date, signal, when)) : null,
    ])
    if (!open && !own) return null
    return {
      hours: own ?? open.hours,
      snow: open?.snow ?? null,
      height: open?.height ?? null,
      source: own ? FROM.google : FROM.open,
      snowSource: open ? FROM.open : null,
    }
  }
  async function googleSky({ lat, lng }, date, signal, when) {
    const until = Math.ceil((momentOf(date, when.to + 1).getTime() - now().getTime()) / HOUR)
    if (until < 1 || until > 240) return null
    const hours = []
    let page = ''
    do {
      const at = `https://weather.googleapis.com/v1/forecast/hours:lookup?location.latitude=${String(lat)}&location.longitude=${String(lng)}&hours=${String(until)}&pageSize=24${page && `&pageToken=${encodeURIComponent(page)}`}`
      const is = await google('weather', at, '', null, signal)
      hours.push(...(is.forecastHours ?? []))
      page = is.nextPageToken ?? ''
    } while (page && hours.length < until)
    const its = hours.flatMap((h) => {
      const { year, month, day, hours: at = 0 } = h.displayDateTime ?? {}
      const hour = countedFrom(date, `${String(year)}-${pad(month)}-${pad(day)}`, at)
      if (hour === null || hour < when.from || hour > when.to) return []
      return [
        {
          hour,
          temp: h.temperature?.degrees ?? null,
          sky: kindOf(h.weatherCondition?.type),
          wet: h.precipitation?.probability?.percent ?? null,
          wind: h.wind?.speed?.value ?? null,
        },
      ]
    })
    return its.length > 0 ? its : null
  }
  /** Whether each of Google's services answers with this key, asked once at the start: what is refused is said plainly. */
  async function checks() {
    if (!key) return {}
    const [genoa, turin] = [
      { lat: 44.417, lng: 8.921 },
      { lat: 45.062, lng: 7.678 },
    ]
    const tries = {
      Places: () =>
        google('places', 'https://places.googleapis.com/v1/places:searchText', 'places.id', {
          textQuery: 'Genova',
          pageSize: 1,
        }),
      Routes: () =>
        google('routes', 'https://routes.googleapis.com/directions/v2:computeRoutes', 'routes.duration', {
          origin: point(genoa),
          destination: point(turin),
          travelMode: 'DRIVE',
        }),
      Weather: () =>
        google(
          'weather',
          'https://weather.googleapis.com/v1/forecast/hours:lookup?location.latitude=44.417&location.longitude=8.921&hours=1',
          '',
          null,
        ),
    }
    const all = await Promise.all(
      Object.entries(tries).map(async ([name, one]) => [
        name,
        await one().then(
          () => 'ok',
          (error) => error.message,
        ),
      ]),
    )
    return Object.fromEntries(all)
  }
  return { locates, drives, goes, trains, sky, checks, has: Boolean(key) }
}
