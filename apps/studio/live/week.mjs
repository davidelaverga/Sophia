// A week of one's own, taken apart as it is told: what has its time, what only needs to find room, and what is a way out and back. A model
// only writes down what was said; where each thing goes is reckoned in the page (fixtures/live-week-rules.ts), so that nothing is said to be
// in the week that isn't there.
import { clockOf } from './now.mjs'

const text = { type: 'string' }
const flag = { type: 'boolean' }
const number = { type: 'number' }
const whole = { type: 'integer' }
const maybe = (is) => ({ anyOf: [is, { type: 'null' }] })
const list = (items) => ({ type: 'array', items })
const one = (...values) => ({ type: 'string', enum: values })
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const WEEK = `A person tells what belongs in their week, bit by bit, aloud. You keep the entries of that week: you write down what they said, and never add anything of your own. Where the things without a time go is reckoned by a program afterwards.
Go through the conversation from its beginning. Whatever they told for the week that is not among the entries yet becomes one, also from earlier lines, and also what Sophia had not taken in. What they took back, or changed later, counts as they said it last. What Sophia proposed counts only if they agreed.
"entries": only the ones that are new or different now, each complete. A new one has the id "new"; one that was there keeps its id. One entry for one thing, even if it comes several times: "work, Monday to Friday" is one entry, "four workouts" is one with "times" 4. Things at different hours are entries of their own: a meeting on Tuesday at 7 and one on Thursday at 7:15 are two.
"kind":
"day": it is on that day and has no hour by its nature: a holiday, a birthday, being away, something that is closed, such as "the gym is closed on the first". "days": the days it is on. "from" null, "len" 24. What follows from it for the others is written into them as well: with a gym closed on one day, the "days" of the workouts are all days of their week but that one.
"set": it has its day or days and its hour, or it was said on which day it is and the hour is still missing. "days": all the days it is on. "from": its hour, null if they did not say it.
"flexible": it has to happen, and they left open when. "times": how often in the week. "days": the only days it may be on, empty if any. "earliest" and "latest": from when until when it may be, only if they said so or it follows from what they said, such as "I can work out only from six to eight" (18 and 20). "from": the hour at which one usually does such a thing, for dinner 20, for lunch 13, otherwise null.
"outing": a trip, a hike, a visit or a dinner in another town, all that has a way there and back which takes a while. "days": the day they named, or the days it may be on, such as both days of the weekend. "from": when it begins there, only if they said so, otherwise null. "where": the town, the place or the region, in their words and never a person's name, such as "Ancona" for a dinner at a friend's in Ancona, empty if they did not say. "home": where they set off from. "by": how they travel, "unknown" if they did not say.
"days" are numbers from the list of days, which goes on for some weeks. Their week is marked in it, and so is today: "on Thursday" is the one in their week, "today" and "tomorrow" are the days marked so, also where those are not in their week. A date is that date. A thing whose day is after the list is not written down: ask for another day.
What is after midnight belongs to the evening before, for that is how people speak: a party after midnight on the 31st is on the day of the 31st with "from" 24, one o'clock that night is 25. A dinner until one in the night is 20 with "len" 5.
If a day and a date they say do not go together, or "tomorrow" is not the day they take it for, write it down on the weekday or date they named, and ask in "ask" which of the two it is, with both dates, such as "Tomorrow is Sunday the 27th. Is the meeting then, or on Monday the 28th?"
"from", "earliest", "latest" and "len" are hours as numbers: 18.5 is half past six in the evening.
Mornings and evenings: work from nine to six is 9 to 18. "Thursday at 7:15", said right after "Tuesday at 7 p.m.", is 19.25 as well. Where somebody works all day, a meeting at seven of their own is in the evening. If you had to choose between morning and evening, say so in "took", such as "Thursday at 7:15 in the evening".
"told": false only if they have just named it among other things, and nothing at all was said yet about when, on which day or how often; true as soon as they say any of that, or leave it to Sophia, such as "you choose", "find a time" or "put all of it in".
"len": how long it takes, as they said, or as long as such a thing usually takes: a meeting or a workout 1, a dinner 2, a hike 5. "lenSaid" is true only if they said it.
"times": 1 except for "flexible". "earliest" and "latest": null except for "flexible". "where", "home": empty and "by" "none" except for "outing".
"name": as few words as possible, one to four, plain, only the first with a capital letter, as they called it: "Work", "Workout", "Meeting", "Dinner with my wife" becomes "Dinner with your wife". If several have the same name and they said nothing to tell them apart, the same name is right.
"look": "out" under the open sky, "eat" for meals, "see" for what is looked at, "own" for the rest.
"anyway": true only if they were told that it is at the same time as something else and want it there all the same.
"gone": the ids of entries that they no longer want at all, also an outing they don't go to after all, with everything that was planned for it: then "trip" is empty.
"puts": only where one single time of an entry is to be elsewhere, and the others stay: the id of that part of the calendar, such as "e2-1", with its new "day", "from" and "len". If they name only a day, keep its hour, and the other way round. Only what the latest words ask for: what was moved before stands in the calendar already. Also when they say yes to a time Sophia proposed for something that was not placed: then the "id" is that entry's id with "-new".
"outs": the ids of single parts of the calendar that go, while the others of that entry stay. Only what the latest words ask for.
An entry with "isGoogles" stands in their Google Calendar: you can look at it, and nobody can change it here. It is never given in "entries", "gone", "puts" or "outs". Only if the latest words want such a one moved, changed or taken out, say so in "ask", with its name, such as "The dentist is in your Google Calendar, and I can only look at it. Would you like to change it there?" Every entry without that mark is changed and taken out here as any other, also if it was put into their Google Calendar from here.
"trip": the id of an outing, if the latest words are about that outing by itself: how far it may be, by what they go there, which place, another one, what there is to do, more details, or to see it. Also if they tell of something else they go to there, in that same town and on that same day or in the night after it, such as a party after the dinner, or until when they stay at it: that belongs to the outing, and is no entry by itself. Then its entry is given again only if its day, its hours or where they set off from is different. Otherwise empty.
An entry with "isPlanned" is an outing that was planned already: when they set off, how long the way takes, the stops, everything they do there and its hours stand in the plan of that day, and only there. Whatever the latest words say of any of that, an hour included, is "trip" with its id and nothing else: it is not given in "entries", and none of its parts is ever in "puts" or "outs". It is given in "entries" once more only if it goes to another day, if they set off from another place, or if they travel by other means, and then as it stands but for that. If it is not to be at all any more, it is in "gone".
"start": a date, only if they say that another week than the marked one is meant as their week: its first day. What is to go along to that week is given again in "entries" with its new days. Otherwise empty; one thing in another week is no reason.
"ask": only if something they said cannot be written down at all without knowing more, such as which of two things they mean, or if a day and its date do not go together: the one short question. A missing hour, a missing room or a place that is still open is not that: it is asked by itself. Otherwise empty.
If the latest words change nothing in the week, all of it is empty.`

const ENTRY = obj({
  id: text,
  name: text,
  kind: one('set', 'flexible', 'outing', 'day'),
  look: one('out', 'eat', 'see', 'own'),
  days: list(whole),
  from: maybe(number),
  len: number,
  lenSaid: flag,
  times: whole,
  earliest: maybe(number),
  latest: maybe(number),
  where: text,
  home: text,
  by: one('none', 'train', 'car', 'plane', 'ferry', 'bus', 'unknown'),
  told: flag,
  anyway: flag,
  took: text,
})
const TOLD = obj({
  entries: list(ENTRY),
  gone: list(text),
  puts: list(obj({ id: text, day: whole, from: number, len: number })),
  outs: list(text),
  trip: text,
  start: text,
  ask: text,
})
const quarter = (hour) => Math.round(hour * 4) / 4
/** Until six in the morning after. */
const hourOf = (hour) => (hour === null || hour < 0 || hour >= 30 ? null : quarter(hour))
/** The first hours of a day are the night of the evening before: that is where somebody looks for a party. */
const nightOf = (e) =>
  e.kind === 'set' && e.from !== null && e.from < 3 && e.days.length > 0 && e.days.every((day) => day > 0)
    ? { ...e, from: e.from + 24, days: e.days.map((day) => day - 1) }
    : e

export function weeks({ shaped, talk, model, now = () => new Date() }) {
  const today = () => now().toLocaleDateString('en-CA')
  return {
    /** What they told, as entries: only what is new or different. */
    async week(
      { days, week = { from: 0, to: days.length - 1 }, entries, parts, open, lines, latest, pressed },
      signal,
    ) {
      const isNow = days.findIndex(({ date }) => date === today())
      const marks = (i) =>
        [
          i === isNow && 'today',
          isNow >= 0 && i === isNow + 1 && 'tomorrow',
          i >= week.from && i <= week.to && 'their week',
        ]
          .filter(Boolean)
          .join(', ')
      const dayLine = ({ name, date }, i) => `${String(i)}: ${name} (${date})${marks(i) && `, ${marks(i)}`}`
      const known = entries.map(({ id, ...rest }) => `${id}: ${JSON.stringify(rest)}`).join('\n') || 'none yet'
      const is = await shaped('week', {
        model,
        rules: WEEK,
        content: [
          `It is ${clockOf(now())}.\nThe days, by number:\n${days.map(dayLine).join('\n')}`,
          `The entries so far:\n${known}`,
          `Where they stand in the calendar, each part with its id:\n${parts || 'nothing yet'}`,
          open && `Not placed yet:\n${open}`,
          `The conversation:\n${talk(lines, 60)}`,
          pressed && `They have pressed ${pressed} in the calendar, so "this" is that one.`,
          `The latest words: "${latest}"`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        schema: TOLD,
        most: 5000,
        keep: 0.02,
        signal,
      })
      const isDay = (day) => Number.isInteger(day) && day >= 0 && day < days.length
      // What is Google's is only looked at, whatever the model says.
      const isGoogles = (id) => entries.some((e) => e.isGoogles && e.id === id.split('-')[0])
      // And nothing is said to be Google's that isn't: what was put there from here can be changed there from here as well.
      const looked = entries.filter((e) => e.isGoogles).map(({ name }) => name.toLowerCase())
      const isOfTheirs = (says) => looked.some((name) => says.toLowerCase().includes(name))
      // Nor is anything asked of Google's where the latest words were about something else, and that was done.
      const isDone = is.entries.length + is.gone.length + is.puts.length + is.outs.length > 0
      const ids = new Set(entries.map(({ id }) => id))
      let free = Math.max(0, ...entries.map(({ id }) => (id.startsWith('e') ? Number(id.slice(1)) || 0 : 0)))
      return {
        ...is,
        ask: !/google/iu.test(is.ask) || (isOfTheirs(is.ask) && !isDone) ? is.ask : '',
        start: /^\d{4}-\d\d-\d\d$/u.test(is.start) && is.start !== days[week.from].date ? is.start : '',
        entries: is.entries
          .filter(({ id }) => !isGoogles(id))
          .map((e) => ({
            ...e,
            id: ids.has(e.id) ? e.id : `e${String((free += 1))}`,
            name: e.name.trim().slice(0, 40),
            days: [...new Set(e.days.filter(isDay))].toSorted((a, b) => a - b),
            from: hourOf(e.from),
            earliest: hourOf(e.earliest),
            latest: hourOf(e.latest),
            len: Math.max(0.25, Math.min(16, quarter(e.len))),
            times: Math.max(1, Math.min(7, e.times)),
          })),
        trip: ids.has(is.trip) ? is.trip : '',
        gone: is.gone.filter((id) => ids.has(id) && !isGoogles(id)),
        outs: is.outs.filter((id) => !isGoogles(id) && !is.entries.some((e) => e.id === id.split('-')[0])),
        // Where all of it was said anew, no single one is moved besides.
        puts: is.puts
          .filter(({ id, day }) => isDay(day) && !isGoogles(id) && !is.entries.some((e) => e.id === id.split('-')[0]))
          .map((p) => ({ ...p, from: quarter(p.from), len: Math.max(0.25, quarter(p.len)) })),
      }
    },
  }
}
