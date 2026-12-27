// A stop is part of its way: one drive, with a lunch in it. Where it is looked at or put into a calendar, it is what it is made of, one after
// another: driving, the stop, driving on. Pure.
import type { OnWay, PlanBlock, Planned } from './live-ask.ts'

/** «Lunch at Area Conero Ovest». */
export const stopCalled = ({ name, place }: Pick<OnWay, 'name' | 'place'>): string =>
  place === '' ? name : name.toLowerCase().includes(place.toLowerCase()) ? name : `${name} at ${place}`
const MEAL = /\b(?:lunch|dinner|supper|breakfast|brunch|eat|meal|pizza|coffee|snack)\b/iu

/** Each part of a way with stops, and which it is: the first drive keeps the name of the whole. */
export function legsOf(b: PlanBlock): readonly { leg: string; b: PlanBlock }[] {
  const { stops = [], ...way } = b
  const [first] = stops
  if (!first) return [{ leg: '', b }]
  const by = /^\p{L}+/u.exec(b.name)?.[0] ?? 'Drive'
  const isHome = b.kind === 'back'
  const on = isHome ? 'Drive on home' : b.name.startsWith(`${by} to `) ? b.name.replace(' to ', ' on to ') : `${by} on`
  const drive = (from: number, until: number, leg: string, name: string) => ({
    leg,
    b: { ...way, id: leg === '' ? b.id : `${b.id}-${leg}`, name, note: '', from: b.from + from, len: until - from },
  })
  const parts = stops.flatMap((s, i) => {
    const next = stops[i + 1]
    const ends = s.after + s.len
    const n = String(i + 1)
    return [
      {
        leg: `stop${n}`,
        b: {
          ...way,
          id: `${b.id}-stop${n}`,
          name: stopCalled(s),
          note: '',
          kind: 'thing' as const,
          by: 'none' as const,
          look: MEAL.test(s.name) ? ('eat' as const) : ('own' as const),
          from: b.from + s.after,
          len: s.len,
          source: s.source,
          train: null,
        },
      },
      drive(ends, next ? next.after : b.len, `on${n}`, next ? `Drive to ${next.place}` : on),
    ]
  })
  return [
    { ...drive(0, first.after, '', `Drive to ${first.place}`), leg: '' },
    ...parts.filter(({ b: { len } }) => len > 0.01),
  ].map((one, i, all) => (i === all.length - 1 ? { ...one, b: { ...one.b, note: b.note } } : one))
}
export const withLegs = (blocks: readonly PlanBlock[]): PlanBlock[] =>
  blocks.flatMap((b) => legsOf(b).map(({ b: one }) => one))
export const planWithLegs = (plan: Planned): Planned => ({ ...plan, blocks: withLegs(plan.blocks) })
