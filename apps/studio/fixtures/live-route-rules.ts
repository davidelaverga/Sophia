// A way as Google's own map draws it in the page, and as its app opens it: the address of each, from what is wanted of the way. Pure.
export interface WayAsked {
  from: string
  to: string
  stops: readonly string[]
  by: 'car' | 'train' | 'foot' | 'bike'
  without: readonly ('motorway' | 'tolls' | 'ferry')[]
}
export interface Facts {
  hours: number
  km: number
  /** The roads it mostly takes. */
  over: string
  /** From stop to stop. */
  legs?: readonly number[]
  /** Without Google: the drive OpenStreetMap knows, with no traffic. */
  isRough?: boolean
}

const MODE = { car: 'driving', train: 'transit', foot: 'walking', bike: 'bicycling' } as const
const AVOID = { motorway: 'highways', tolls: 'tolls', ferry: 'ferries' } as const
export const BY = { car: 'by car', train: 'by train', foot: 'on foot', bike: 'by bike' } as const
/** Only by car something can be avoided, and with public transport there are no stops of one's own. */
const has = ({ by, stops, without }: WayAsked) => ({
  stops: by === 'train' ? [] : stops,
  without: by === 'car' ? without.map((one) => AVOID[one]) : [],
})
/** On a map in the page (the Maps Embed API). */
export function embedOf(way: WayAsked, key: string): string {
  const { stops, without } = has(way)
  const is = new URLSearchParams({ key, origin: way.from, destination: way.to, mode: MODE[way.by], units: 'metric' })
  if (stops.length > 0) is.set('waypoints', stops.join('|'))
  if (without.length > 0) is.set('avoid', without.join('|'))
  return `https://www.google.com/maps/embed/v1/directions?${is.toString()}`
}
/** In Google Maps itself, filled in; it needs no key. */
export function linkOf(way: WayAsked): string {
  const { stops, without } = has(way)
  const is = new URLSearchParams({ api: '1', origin: way.from, destination: way.to, travelmode: MODE[way.by] })
  if (stops.length > 0) is.set('waypoints', stops.join('|'))
  if (without.length > 0) is.set('avoid', without.join(','))
  return `https://www.google.com/maps/dir/?${is.toString()}`
}
/** «Prato Nevoso», of «Prato Nevoso, Cuneo, Italy». */
export const short = (place: string): string => place.split(',')[0]?.trim() ?? place
/** With the town it is in, once. */
export const full = (name: string, town: string): string =>
  town.toLowerCase().includes(name.toLowerCase()) || name === '' ? town : town === '' ? name : `${name}, ${town}`
const WITHOUT = { motorway: 'the motorway', tolls: 'tolls', ferry: 'a ferry' } as const
/** «from Genoa to Prato Nevoso by car, with a stop in Mondovì, without the motorway». */
export function wayInWords(way: WayAsked): string {
  const stops = way.stops.map(short).join(' and ')
  const without = way.without.map((one) => WITHOUT[one]).join(' and ')
  return [
    `from ${short(way.from)} to ${short(way.to)} ${BY[way.by]}`,
    stops !== '' && `with a stop in ${stops}`,
    without !== '' && `without ${without}`,
  ]
    .filter(Boolean)
    .join(', ')
}
export const isSameWay = (a: WayAsked, b: WayAsked): boolean => embedOf(a, '') === embedOf(b, '')
/** As long and as far as before: what was to be avoided was not on it. */
export const isAsLong = (a: Facts | null, b: Facts | null): boolean =>
  a !== null && b !== null && Math.abs(a.hours - b.hours) < 0.02 && a.km === b.km
