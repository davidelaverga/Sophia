// Which place a day away goes to, reckoned from what is so of each and not from a feeling for it: the way may take only so long, and there
// has to be snow or sun. Where nothing has both, that is said, with the nearest there is. Pure.
import type { Compared, Spot, Wants } from './live-ask.ts'

/** So much of it is snow: what lies there by the model, or falls that day, in centimetres. */
const SNOW = { lies: 5, falls: 3 }
/** Five minutes more than the most is still that. */
const NEARLY = 5 / 60
/** «1 h 21», «49 min». */
export function took(hours: number): string {
  const minutes = Math.round(hours * 60)
  if (minutes < 60) return `${String(minutes)} min`
  const over = minutes % 60
  return `${String(Math.floor(minutes / 60))} h${over === 0 ? '' : ` ${String(over)}`}`
}
export const isNear = ({ way }: Spot, { limit }: Pick<Wants, 'limit'>): boolean =>
  way !== null && (limit === null || way.hours <= limit + NEARLY)
/** What its own page says of now counts more than what a model reckons for the village below. */
export function hasSnow({ sky, snow }: Spot): boolean | null {
  if (snow === 'yes') return true
  if (!sky?.snow) return snow === 'no' ? false : null
  const { depth, falls } = sky.snow
  return (depth ?? 0) >= SNOW.lies || falls >= SNOW.falls
}
const isSunny = ({ sky }: Spot): boolean | null => {
  if (!sky || sky.hours.length === 0) return null
  return sky.hours.filter((h) => h.sky === 'clear' || h.sky === 'some clouds').length >= sky.hours.length / 2
}
/** Whether it has what has to be there; null where nobody knows. */
export const isRight = (spot: Spot, { needs }: Pick<Wants, 'needs'>): boolean | null =>
  needs === 'none' ? true : needs === 'snow' ? hasSnow(spot) : isSunny(spot)

const far = ({ way }: Spot) => way?.hours ?? 99
export interface Choice {
  spot: Spot | null
  /** It has all they asked for. */
  isWhole: boolean
  /** What it doesn't have, said plainly. */
  but: string
}
const WHAT = { snow: 'enough snow', sun: 'much sun', none: '' }
/** Nowhere is what has to be there: the nearest, with what is known of that. */
function nearestOf(some: readonly Spot[], wants: Wants): Choice {
  const near = some.find((s) => isNear(s, wants)) ?? some[0] ?? null
  if (!near) return { spot: null, isWhole: false, but: 'I found no place for it.' }
  const isUnknown = isRight(near, wants) === null
  const lacks = isUnknown
    ? `I couldn’t find out whether there is ${wants.needs} on that day.`
    : `None of the places I compared has ${WHAT[wants.needs]} on that day, by the forecast.`
  const over = isNear(near, wants)
    ? ''
    : near.way
      ? ` It is ${took(far(near))} away.`
      : ' I couldn’t find out how long the way takes.'
  return { spot: near, isWhole: false, but: `${wants.needs === 'none' ? '' : lacks}${over}`.trim() }
}
/** A place that says itself that snow lies there comes before one where it is only reckoned, as long as that isn't much farther. */
const FARTHER = 0.75
function seenSnow(first: Spot, all: readonly Spot[]): Choice {
  const seen = all.find((s) => s.snow === 'yes' && far(s) <= far(first) + FARTHER)
  if (seen) return { spot: seen, isWhole: true, but: '' }
  return {
    spot: first,
    isWhole: true,
    but: 'That there is snow is only reckoned by the forecast: I found no report from there, so look again the day before.',
  }
}
/** The one that has all of it, and is nearest; or else what is missing counts more than how far it is. */
export function chooses({ spots, wants }: Compared): Choice {
  const reached = spots.filter(({ way }) => way !== null)
  const some = (reached.length > 0 ? reached : spots).toSorted((a, b) => far(a) - far(b))
  const all = some.filter((s) => isNear(s, wants) && isRight(s, wants) === true)
  const [first] = all
  if (first && wants.needs === 'snow') return seenSnow(first, all)
  if (first) return { spot: first, isWhole: true, but: '' }
  const right = wants.needs === 'none' ? undefined : some.find((s) => isRight(s, wants) === true)
  const limit = wants.limit === null ? '' : took(wants.limit)
  if (right)
    return {
      spot: right,
      isWhole: false,
      but: `Within ${limit} none of the places I compared has ${WHAT[wants.needs]}. The nearest one that has takes ${took(far(right))}.`,
    }
  return nearestOf(some, wants)
}
/** Of one place, what counts for the choice: how far, and what the sky does. */
/** The deeper of what is said and reckoned: where its own page has snow, a model without any isn’t told. */
function snowOf({ sky, snow }: Spot, needs: Wants['needs']): string[] {
  const depth = sky?.snow?.depth ?? 0
  const reckoned = depth > 0 ? [`about ${String(depth)} cm of snow by the forecast`] : []
  if (snow === 'yes') return ['snow reported from there', ...reckoned]
  if (depth > 0) return reckoned
  if (needs !== 'snow') return []
  return [sky?.snow ? 'no snow' : 'snow not known']
}
export function factsOf(spot: Spot, needs: Wants['needs']): string[] {
  const { way, sky } = spot
  const temps = (sky?.hours ?? []).flatMap(({ temp }) => (temp === null ? [] : [Math.round(temp)]))
  return [
    way ? `${took(way.hours)} by ${way.by}` : 'way not found',
    ...snowOf(spot, needs),
    ...(temps.length > 0 ? [`${String(Math.min(...temps))} to ${String(Math.max(...temps))}°`] : []),
  ]
}
/** All of them in words, for her and for whoever plans. */
export const comparedInWords = ({ spots, wants }: Compared, chosen: string): string =>
  spots
    .map(
      (s) =>
        `${s.name}${s.id === chosen ? ' (chosen)' : ''}: ${[...factsOf(s, wants.needs), s.news].filter(Boolean).join(', ')}`,
    )
    .join('\n')

/* ── The line of a route ── */
export type LatLng = readonly [number, number]
/** A route as both services write it: each point as its distance from the one before, in signs. */
export function points(line: string): LatLng[] {
  const all: LatLng[] = []
  let [i, lat, lng] = [0, 0, 0]
  const next = (): number => {
    let [shift, is, part] = [0, 0, 32]
    while (part >= 32 && i < line.length) {
      part = (line.codePointAt(i) ?? 63) - 63
      i += 1
      is |= (part & 31) << shift
      shift += 5
    }
    return is & 1 ? ~(is >> 1) : is >> 1
  }
  while (i < line.length) {
    lat += next()
    lng += next()
    all.push([lat / 1e5, lng / 1e5])
  }
  return all
}
