// A day away, from facts: what they really want of it was written down (brief.mjs), places that could be it are found on the web, and how
// far each is and what the sky does there is asked of services that know it (travel.mjs). Which of them it is, is reckoned in the page
// (fixtures/live-trip-rules.ts), so that a wish such as "one hour at most" decides, and not a model's feeling for it.
import { briefer, briefLines, staysOver, skyFor } from './brief.mjs'
import { clockOf } from './now.mjs'
import { momentOf } from './travel.mjs'

const text = { type: 'string' }
const flag = { type: 'boolean' }
const number = { type: 'number' }
const maybe = (is) => ({ anyOf: [is, { type: 'null' }] })
const list = (items) => ({ type: 'array', items })
const one = (...values) => ({ type: 'string', enum: values })
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const SPOTS = `Somebody wants a day away, and it is open where. You find real places they could choose from, on the web, and give back only what you have seen on a page.
Five of them, as different as the wish allows, and at different distances from where they set off: with a limit for the way, at least three that are likely within it and one or two just beyond. How long the way takes is found out by somebody else: never write it.
Where there has to be snow, take places that have a page saying so in this season, small ones near by as well as known ones, and look whether their own page or a snow report says how much lies now, or what is open.
"name": what the place is called, one to four words. "town": how a map finds it: the place, its town or province, its country, such as "Prato Nevoso, Cuneo, Italy".
"what": one sentence of at most 16 words on what one does there and why it fits what they want.
"news": what its own page or a report says of right now, such as the snow or what is open, at most 14 words with the date if there is one; empty if you found nothing of now. "newsSource": the address of that page.
"snow": "yes" only if that page says that snow lies there in these days, or that runs or trails on snow are open; "no" if it says there is none; "unknown" otherwise.
"source": the address of the page that tells of the place, exactly as you saw it.
Search a few times and well, rather than often.`

const CHANGE = `Somebody has a day away before them: places that were compared, one of them chosen, and the day planned there. You only say what their latest words mean for it; somebody else does it.
"does":
"limit": the way may take only so long, or longer than before. "limit" is the hours one way, "not so far" without a number is three quarters of what it is now.
"choose": they want one of the places that were compared. "id" is that one, also when they say "the second one", "the nearest" or "the one with the most snow".
"by": they want to travel by car or by train instead. "by".
"times": they want to set off, be there or be home at another hour, stop on the way, choose, change or drop the place where they stop, stay the night or drive home that night, or it begins at another hour than was thought. Only for the day as a whole, not for another train.
"search": none of the places is right, or they want another kind of place, another region or a town that is not among them. "where": what to look for, in their words.
"week": it is about another day for it, or about something else in their days, such as a meeting.
"only": they want nothing else planned than what they go there for, or the other way round, now they do want something to do there.
"plan": anything within the day there: something to do or eat, more details, another order, an earlier or later train.
"show": they only want to see it, or ask something that stands there already.
"nothing": they agree, or it has nothing to do with it.
Give null or an empty string for what does not apply.`

const BYS = new Set(['car', 'train'])
const dayAfter = (date) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
export function tripper({ shaped, searched, talk, model, travel, seenOnly, now = () => new Date() }) {
  const thinks = (what, rules, content, schema, signal) =>
    shaped(what, { model, rules, content, schema, most: 1600, keep: 0.004, signal })
  async function placesFor(wants, trip, signal, came) {
    if (wants.isFixed)
      return [{ name: wants.where, town: wants.where, what: '', news: '', newsSource: '', snow: 'unknown', source: '' }]
    const { is, seen } = await searched(
      'spots',
      {
        rules: SPOTS,
        content: [
          `It is ${clockOf(now())}. The day is ${trip.start}.`,
          `They want: ${wants.where || trip.name}`,
          `They set off from: ${wants.home}, by ${wants.by}`,
          wants.limit !== null && `The way may take at most ${String(wants.limit)} hours.`,
          wants.needs !== 'none' && `There has to be ${wants.needs}.`,
          briefLines(wants),
        ]
          .filter(Boolean)
          .join('\n'),
        schema: obj({
          spots: list(
            obj({
              name: text,
              town: text,
              what: text,
              news: text,
              newsSource: text,
              snow: one('yes', 'no', 'unknown'),
              source: text,
            }),
          ),
        }),
        tell: (what) => came({ tell: what }),
        calls: 5,
      },
      signal,
    )
    return is.spots.map((s) => {
      const newsSource = seenOnly(s.newsSource, seen)
      // Of right now only what a page says counts.
      return {
        ...s,
        source: seenOnly(s.source, seen),
        newsSource,
        news: newsSource === '' ? '' : s.news,
        snow: newsSource === '' ? 'unknown' : s.snow,
      }
    })
  }
  /** Both ways of that day, by what they travel with; nothing where it was not found out. */
  async function waysTo(home, at, wants, { start, end = start }, signal) {
    if (!home || !at) return null
    const { by, leave, backBy } = wants
    const first = wants.things?.[0]
    const arrive = wants.arriveBy ?? (wants.size === 'only' ? (first?.from ?? first?.usual ?? null) : null)
    if (by === 'train') {
      // Who stays the night goes home on the next day, and its hours go on from there.
      const night = staysOver(wants) && end === start
      const is = await travel.trains(
        home,
        at,
        {
          there: start,
          back: night ? dayAfter(start) : end,
          leave: leave ?? undefined,
          by: backBy,
          arrive,
          home: wants.homeFrom ?? null,
          isLoose: wants.size === 'only',
          night: night ? 24 : 0,
        },
        signal,
      )
      if (!is) return null
      const quickest = Math.min(
        ...is.there.map(({ leaves, arrives, before, after }) => arrives - leaves + before + after),
      )
      return { by, hours: quickest, trains: { there: is.there, back: is.back }, source: is.source }
    }
    const is = await travel.drives(home, at, momentOf(start, leave ?? (arrive === null ? 8.5 : arrive - 3)), signal)
    return is && { by: 'car', hours: is.hours, km: is.km, line: is.line, traffic: is.traffic, source: is.source }
  }
  const looked = () => now().toISOString()
  const brief = briefer({ shaped, talk, model, now })

  return {
    /** What they want of it, as far as they have said it. */
    brief,
    /** Where it could be, and what is so of each: how far it is, by what, and what the sky does there on that day. */
    async spots({ trip, lines, wants: known }, signal, came = () => {}) {
      const wants = known ?? (await brief({ trip, lines }, signal))
      const [places, home] = await Promise.all([
        placesFor(wants, trip, signal, came),
        wants.home ? travel.locates(wants.home, signal) : null,
      ])
      const spots = await Promise.all(
        places.map(async (place, i) => {
          const at = await travel.locates(place.town, signal)
          const [way, sky] = await Promise.all([
            waysTo(home, at, wants, trip, signal),
            at && travel.sky(at, trip.start, signal, skyFor(wants)),
          ])
          return { ...place, id: `s${String(i + 1)}`, at, way, sky }
        }),
      )
      return { wants, home: home && { ...home, name: wants.home }, spots, looked: looked() }
    },
    /** The same places by other means, at other hours or on another day. */
    async ways({ trip, wants, home, spots }, signal) {
      const again = async (s) => {
        const [way, sky] = await Promise.all([
          waysTo(home, s.at, wants, trip, signal),
          s.at && travel.sky(s.at, trip.start, signal, skyFor(wants)),
        ])
        return { ...s, way, sky }
      }
      return {
        spots: await Promise.all(spots.map(again)),
        looked: looked(),
      }
    },
    /** What their latest words mean for the day. */
    async retrip({ latest, lines, wants, spots, chosen, plan }, signal) {
      const lineOf = (s, i) =>
        `${String(i + 1)}. ${s.id}: ${s.name}${s.id === chosen ? ' (chosen)' : ''}, ${s.way ? `${s.way.hours.toFixed(1)} hours by ${s.way.by}` : 'way not found'}${s.sky?.snow?.depth === null || !s.sky?.snow ? '' : `, ${String(s.sky.snow.depth)} cm of snow`}`
      const is = await thinks(
        'trip change',
        CHANGE,
        `The places that were compared, as they see them numbered:\n${spots.map(lineOf).join('\n')}\nThey travel by ${wants.by}${wants.limit === null ? '' : `, at most ${String(wants.limit)} hours one way`}.\n\nThe day:\n${plan || 'not planned yet'}\n\nThe conversation:\n${talk(lines)}\n\nTheir latest words: "${latest}"`,
        obj({
          does: one('limit', 'choose', 'by', 'times', 'search', 'week', 'only', 'plan', 'show', 'nothing'),
          limit: maybe(number),
          id: text,
          by: one('car', 'train', 'none'),
          where: text,
        }),
        signal,
      )
      const isThere = spots.some(({ id }) => id === is.id)
      if (is.does === 'choose' && !isThere) return { ...is, does: 'plan' }
      if (is.does === 'by' && is.by === 'none') return { ...is, does: 'plan' }
      return is.does === 'limit' && is.limit === null ? { ...is, does: 'plan' } : is
    },
    /** For a trip of some days: the way to the place that was found, and back on the last day. */
    async waysOf({ from, by, start, end, place, wants = null }, signal) {
      if (!from || !BYS.has(by)) return null
      const [home, at] = await Promise.all([travel.locates(from, signal), travel.locates(place, signal)])
      return waysTo(
        home,
        at,
        { ...wants, by, leave: wants?.leave ?? null, backBy: wants?.backBy ?? null },
        { start, end },
        signal,
      )
    },
  }
}
