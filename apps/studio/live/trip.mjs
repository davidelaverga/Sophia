// A day away, from facts: what they really want of it is written down, places that could be it are found on the web, and how far each is and
// what the sky does there is asked of services that know it (travel.mjs). Which of them it is, is reckoned in the page
// (fixtures/live-trip-rules.ts), so that a wish such as "one hour at most" decides, and not a model's feeling for it.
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

const WANTS = `Somebody wants a day away, and you write down what they said of it, nothing they did not say. The newest counts over the older.
"isFixed": true if they named one town or place they go to, false if it is open which, such as "in the snow", "in Piemonte" or "somewhere by the sea".
"where": that place, or the kind of place or the region, in their words.
"home": where they set off from, a town. Empty if they did not say.
"by": how they travel: "car" or "train", "other" for anything else, "unknown" if they did not say.
"limit": how many hours the way may take at most, one way, as a number. Null if they gave none; "not so far" is 1.5.
"needs": "snow" if there has to be snow, "sun" if it has to be warm or sunny, otherwise "none".
"leave": the hour from which they can set off, "backBy": the hour by which they want to be home, as numbers (20 is eight in the evening). Null if they did not say.
"wishes": what they want to do or see there, each in a few words.`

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
"times": they want to set off or be home at another hour. "leave" or "backBy" as a number. Only for the day as a whole, not for another train.
"search": none of the places is right, or they want another kind of place, another region or a town that is not among them. "where": what to look for, in their words.
"week": it is about another day for it, or about something else in their days, such as a meeting.
"plan": anything within the day there: something to do or eat, more details, another order, an earlier or later train.
"show": they only want to see it, or ask something that stands there already.
"nothing": they agree, or it has nothing to do with it.
Give null or an empty string for what does not apply.`

const BYS = new Set(['car', 'train'])
export function tripper({ shaped, searched, talk, model, travel, seenOnly, now = () => new Date() }) {
  const thinks = (what, rules, content, schema, signal) =>
    shaped(what, { model, rules, content, schema, most: 1600, keep: 0.004, signal })
  const wantsOf = ({ trip, lines }, signal) =>
    thinks(
      'trip wants',
      WANTS,
      `It is ${clockOf(now())}. The day away is ${trip.start}.\nIt is about: ${[trip.name, trip.where, trip.from && `from ${trip.from}`, `by ${trip.by}`].filter(Boolean).join(', ')}\n\nThe conversation:\n${talk(lines, 40)}`,
      obj({
        isFixed: flag,
        where: text,
        home: text,
        by: one('car', 'train', 'other', 'unknown'),
        limit: maybe(number),
        needs: one('snow', 'sun', 'none'),
        leave: maybe(number),
        backBy: maybe(number),
        wishes: list(text),
      }),
      signal,
    )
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
          wants.wishes.length > 0 && `Besides: ${wants.wishes.join('; ')}`,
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
  async function waysTo(home, at, { by, leave, backBy }, { start, end = start }, signal) {
    if (!home || !at) return null
    if (by === 'train') {
      const is = await travel.trains(
        home,
        at,
        { there: start, back: end, leave: leave ?? undefined, by: backBy },
        signal,
      )
      if (!is) return null
      const quickest = Math.min(
        ...is.there.map(({ leaves, arrives, before, after }) => arrives - leaves + before + after),
      )
      return { by, hours: quickest, trains: { there: is.there, back: is.back }, source: is.source }
    }
    const is = await travel.drives(home, at, momentOf(start, leave ?? 8.5), signal)
    return is && { by: 'car', hours: is.hours, km: is.km, line: is.line, traffic: is.traffic, source: is.source }
  }
  const looked = () => now().toISOString()

  return {
    /** Where it could be, and what is so of each: how far it is, by what, and what the sky does there on that day. */
    async spots({ trip, lines }, signal, came = () => {}) {
      const said = await wantsOf({ trip, lines }, signal)
      const wants = {
        ...said,
        home: said.home || trip.from || '',
        by: BYS.has(said.by) ? said.by : BYS.has(trip.by) ? trip.by : 'car',
        // What else is on that day leaves them only so much of it.
        leave: said.leave ?? trip.between?.from ?? null,
        backBy: said.backBy ?? trip.between?.to ?? null,
      }
      const [places, home] = await Promise.all([
        placesFor(wants, trip, signal, came),
        wants.home ? travel.locates(wants.home, signal) : null,
      ])
      const spots = await Promise.all(
        places.map(async (place, i) => {
          const at = await travel.locates(place.town, signal)
          const [way, sky] = await Promise.all([
            waysTo(home, at, wants, trip, signal),
            at && travel.sky(at, trip.start, signal),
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
          s.at && travel.sky(s.at, trip.start, signal),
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
          does: one('limit', 'choose', 'by', 'times', 'search', 'week', 'plan', 'show', 'nothing'),
          limit: maybe(number),
          id: text,
          by: one('car', 'train', 'none'),
          leave: maybe(number),
          backBy: maybe(number),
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
    async waysOf({ from, by, start, end, place }, signal) {
      if (!from || !BYS.has(by)) return null
      const [home, at] = await Promise.all([travel.locates(from, signal), travel.locates(place, signal)])
      return waysTo(home, at, { by, leave: null, backBy: null }, { start, end }, signal)
    },
  }
}
