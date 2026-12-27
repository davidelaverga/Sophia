// A weekend, a trip or a day, planned from what a person said: what is known of it, what there really is there (looked up on the web, each
// with where it stands), and the days themselves. What was not found out is never passed off as if it was: a train's time is made up here
// and says so, and a place whose hours nobody found is marked as not checked.
import { briefLines, conflictOf, onlyThat } from './brief.mjs'
import { looker } from './look.mjs'
import { clockOf } from './now.mjs'
import { asLines, faults, hoursOf, isNamed, settledPlan, skyLine, waysLines } from './plan-rules.mjs'

const DAY = 86_400_000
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

/** The next weeks, each day with its name: nobody has to reckon. */
export function calendar(today, many = 45) {
  const from = Date.parse(`${today}T12:00:00Z`)
  return Array.from({ length: many }, (_, i) => {
    const day = new Date(from + i * DAY)
    const name = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
    return `${day.toISOString().slice(0, 10)} ${name}${i === 0 ? ' (today)' : ''}`
  }).join('\n')
}
/** The Monday of the week they most likely mean: that one, and from Saturday on the next. */
export function weekOf(date) {
  const at = new Date(`${date}T12:00:00Z`)
  const day = (at.getUTCDay() + 6) % 7
  at.setUTCDate(at.getUTCDate() - day + (day > 4 ? 7 : 0))
  return at.toISOString().slice(0, 10)
}
/** «Friday 15», for each day of it. */
export function daysOf({ start, days }) {
  const from = Date.parse(`${start}T12:00:00Z`)
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(from + i * DAY)
    return {
      date: day.toISOString().slice(0, 10),
      name: `${day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} ${String(day.getUTCDate())}`,
    }
  })
}

const TRIP = `Someone wants time planned: a weekend, a trip, a day out, an evening. You write down what they said about it, and nothing they did not say.
"kind": "week" if it is about their own days and what belongs in them: work, workouts, meetings, appointments, errands, dinners, all of it in one calendar, even if an outing or a hike is among it. "help me organize my week", "plan my day tomorrow" and "plan an activity for this week" are that. "trip" if it is about one thing: some days away, a weekend together, a day out or an evening, where the question is what to do there.
"where": the town, the region or the kind of place they want, in their words ("Camogli", "somewhere by the sea in Liguria"). Empty if they said nothing about it. For time at home or in their own town, that. The home of somebody is no place of its own: for "dinner at Ada’s in Ancona" it is "Ancona", and empty if they did not say which town.
"isPlace": true if "where" names one town or place, false if it is still open which.
"start": the first day as a date from the calendar, empty if they did not say when. "This weekend" is the coming Saturday, or today if it is Saturday or Sunday; "next weekend" is the one after that; "a weekend in January" is the first whole one in it that is still to come. For a weekend with Friday, the Friday. A day that is nearly over is not meant: from the afternoon on, the name of today's weekday is that day next week, unless they say "today" or "tonight".
"days": how many days, 1 to 7. Their week is 7, whatever is in it. A weekend is 2, and 3 if they leave on Friday or say a long weekend. A day or an evening is 1, and so is one dinner, visit or appointment somewhere else, even if they stay the night after it.
"from": where they start from, empty if they did not say.
"by": how they travel. "none" if they stay where they are, "unknown" if they did not say.
"party": who comes along, short, such as "with Inés" or "with the team, eight people". Empty if they did not say.
"wishes": what they like, want or can't do, each in a few words. Also times they gave, such as "the train is at 10:30".
"free": true only if they say that she should simply plan all of it, without asking more. That she may choose the place is not enough.
Everything counts that was said in the conversation, the newest over the older. What a letter to somebody says about the trip counts too, if it is that trip.`

const FIND = `You find out what a plan for a few days needs, on the web, and give back only what you have really found there. Today is part of what you are told.
Look for: the opening hours on exactly these dates of places that fit what they want; good places to eat; one or two things for bad weather; markets or events on these days; how long the way there takes; and the weather, as a forecast if the days are at most ten days away, otherwise what it is usually like then, in at most 14 words, such as "usually 6 to 12 degrees, with a few wet days".
If it is still open where they go, choose one place that fits, that is within reach of where they start, and say why in one sentence.
Six to nine places, of different kinds: things to see, to do, to eat. Real ones that are there today. None that is closed all of these days.
"hours": for each day they are there, from when until when it is open, in hours as a number (14.5 is half past two), only where a page says so for that weekday and season. Several times of a day are several entries. Leave a day out that it is closed, or that you do not know. "closed": the dates on which a page says it is closed.
"known" is true only if a page you read gives the hours. A square, a beach or a path that is always open: known true, hours for every day 0 to 24.
"source": the address of the page it is from, exactly as you saw it. Never one you did not see. Prefer the place's own page, then the town's.
"note": at most seven words that help, such as "Book ahead on Saturdays".
Search a few times and well, rather than often.`

const PLAN = `You plan a few days for a person, as a good friend with taste who knows the place. They see it as a calendar with one column for each day, and can move every part of it.
Use what they said first of all. Then the places that were found, by their id: only while they are open, and near each other on the same day. What was not found is not named: no restaurant, museum or shop of your own memory. Things that need no checking may be yours, such as a slow breakfast, a walk along the water, time to read.
What they said of their hours, of breaks, of the night and of what is fixed holds without exception, and you plan only between those hours. What they go there for comes first; if that is all they want, nothing else is in it.
Leave room. Two to four things a day, with breaks between them, one stretch of free time a day where the days allow it, and never a race. Each day has something to look forward to. Eat at the hours of that country. If rain is expected, have something under a roof that day.
"day" counts from 0. "from" and "len" are hours as numbers, in quarters: 13.5 is half past one. Nothing overlaps. Everything lasts at least 1. Where they gave no hours, a day begins at 8 at the earliest and ends by 23. What goes on after midnight still belongs to the day it began on: one in the night is 25.
"kind": "there" is the way there and "back" the way home, where they travel; the first is the first thing of the trip, and the last is the last. "free" is a stretch with nothing in it. All the rest is "thing".
"by": for the ways, how they travel, otherwise "none". If they gave a time for a train or a flight, use it and set "said" to true. Where trains were looked up, take one of them for "there" and one for "back": give its id in "train", and its times; the day is planned round them, with the time from and to the station. Where the drive was looked up, it takes that long. Otherwise choose a likely time: it will be marked as simulated. "train" is null for all else.
A day away is spent there by daylight, and they are home by about 20, unless they want the evening there or gave an hour.
Who has a day away sees when they set off and when they are home again: both ways are in it, except for the way home of those who stay the night, and lunch if they are there at noon, and for what is done there at least how long it takes and what helps to know.
"look": "out" under the open sky, "eat" for meals, "see" for what is looked at, "own" for the rest.
"name": two to five words, plain, such as "Lunch at Da Paolo" or "Walk to San Rocco". "note": at most six words, or empty.
"title": what the plan is called, two to five words, such as "A weekend in Camogli".
"why": one plain sentence of at most 24 words on what you made of it, said to them, with the reason for one choice. No hour, no length of time and no number in it: those they see.`

const CHANGE = `${PLAN}

A plan is there already, and they want it to be different. Give the whole plan as it has to be afterwards. What they did not speak of stays as it is, with its id and its times; move something else only where it has to make way. A part that was there keeps its id; a new one has the id "new". A way whose time they gave stays "said": true.
"why" is one plain sentence of at most 18 words that says what is different now, such as "Dinner is on Saturday now, and the museum comes first on Sunday." No hour in it.`

const MOVE = `A person has a plan beside them, and says what should be different. You only say what that means; somebody else does it.
"does":
"move": one part goes to another day or time. Give its "id", its new "day" (counted from 0) and its new "from" (an hour as a number, 13.5 is half past one). If they name only the day, keep its time; if only a time, keep its day. "Earlier" or "later" without more is one hour. "In the evening" is 20, "in the morning" 10, "at noon" 13, "in the afternoon" 15. "exact" is true only if they name an hour themselves.
"time": they name the hour at which a train, a flight or another way goes or arrives. Without an hour of theirs it is "new". Give "id", "day", "from", and "len" if they say how long it takes or when it arrives, otherwise its length now.
"length": one part becomes longer or shorter. "id" and the new "len"; half an hour more or less if they don't say how much.
"days": they want other days altogether: a day more or less, another weekend, another place, or all of it anew.
"remove": one part goes out and nothing comes in its place. "id".
"new": all else: something is added, replaced or swapped, several parts change, they want it calmer or fuller, or something for the rain.
"unclear": it can't be made out which part or what they mean.
"nothing": the plan is like that already, or they only agree, such as "yes, please", to something that was done before.
Give null for what does not apply.
"search": only with "new", and only if a real place, an opening hour or an event has to be found for it that is not among what was found: what to look for, in a few words. Otherwise empty.
"ask": only with "unclear": the one short question to ask them. Otherwise empty.`

const LIST = `You keep a list with a person, such as what to pack, to book or to buy. Give the whole list as it has to be now: what they did not speak of stays as it is, in its order, ticked or not.
Each entry is two to six words, plain, starting with what matters ("Swimming things", "Book dinner at Da Paolo"). A new list has five to nine entries that really fit what they do, when, and the weather; nothing everybody has with them anyway.
Never tick anything they did not say is done.
"name": what the list is called, two to four words, such as "To pack" or "Before we go".
"said": one plain sentence of at most 12 words that says what is different now.`

const CARRY = `A person has a letter to somebody, and beside it a plan, which has just changed or was just made. You see whether the letter now says something about it that is no longer so: another day, another time, another place, how long they stay or until when, something that is no longer planned. Go through every day, hour and place the letter names, one after another, and hold it against the plan.
"needs": true only if a sentence of the letter contradicts the plan as it is now, or promises something the plan has settled and the reader has to know, such as which day or which train. False if the letter does not speak of it, and always false for what is only simulated or not checked.
"how": what has to be changed in the letter, as an instruction in one sentence. Empty if nothing.
"ask": the question to the person, at most 18 words, such as "The letter still says Friday. Shall I change it to Saturday?" Empty if nothing.`

const LOOK = `A person asks something in a talk, and you find it out on the web. Answer in one to three short spoken sentences, with the one thing they want to know first. Only what you found on a page. If you did not find it, or the pages do not agree, say that. What they said of it holds: an hour, a day, a price, a place. Something "after midnight" begins at 0:00 or later, and what begins at 23:00 is not it: go on looking, and if there is only that, say first that it is not what they asked for. If it is an event, say when it begins and ends and what the place is called. No addresses and no markdown in the answer.
"source": the address of the page it is mostly from, exactly as you saw it; empty if you found nothing.
"found": whether you found it.
"card": the same to look at while you speak: they see it, with a picture. "title": what it is about, one to six words, by its full name; for an event the whole event, not one act of it, and with its town if its name does not tell which one it is, such as "New Year’s Eve in Ancona". "kind": "event" for what takes place at a certain time, "place" for anything else that is on a map, "other" for the rest. "venue": only for an event, the square, the hall or the club it takes place at, as a map has it, never the name of the event or of who plays; "town": its town and country; both empty where they do not apply or no page says it. "what": one sentence of at most 14 words on what it is. "rows": two to five facts that belong to it, the one they asked for first, each with a "label" of one to three words, such as "Begins", "Who plays", "Price", and what a page "says", in at most 9 words. For an event with several acts, one row has all of them. No rows if you found nothing, or if there is nothing to see of it, such as a yes or a no.`

const HOURS = list(obj({ date: text, from: number, until: number }))
const PLACE = obj({
  name: text,
  what: text,
  known: flag,
  hours: HOURS,
  closed: list(text),
  note: text,
  source: text,
})
const FOUND = obj({
  place: text,
  why: text,
  travel: obj({ hours: maybe(number), says: text, source: text }),
  weather: obj({ says: text, isForecast: flag, source: text }),
  places: list(PLACE),
})
const CARD = obj({
  title: text,
  kind: one('place', 'event', 'other'),
  venue: text,
  town: text,
  what: text,
  rows: list(obj({ label: text, says: text })),
})
const BLOCK = {
  id: text,
  name: text,
  note: text,
  kind: one('thing', 'free', 'there', 'back'),
  by: one('none', 'train', 'car', 'plane', 'ferry', 'bus'),
  said: flag,
  look: one('out', 'eat', 'see', 'own'),
  day: { type: 'integer' },
  from: number,
  len: number,
  place: maybe(text),
  train: maybe(text),
}
const PLANNED = obj({ title: text, why: text, blocks: list(obj(BLOCK)) })

/** The address without what only follows who came there. */
const bare = (url) => {
  if (!URL.canParse(url)) return null
  const is = new URL(url)
  return /^https?:$/u.test(is.protocol)
    ? `${is.hostname.replace(/^www\./u, '')}${is.pathname.replace(/\/$/u, '')}`
    : null
}
/** Only a page that was really among what it saw counts. */
export const seenOnly = (url, seen) => (seen.has(bare(url) ?? '') ? url : '')

const about = ({ trip, days }) =>
  [
    `Where: ${trip.where}${trip.isPlace ? '' : ' (still open which place)'}`,
    `Days: ${days.map(({ name, date }) => `${name} (${date})`).join(', ')}`,
    trip.from && `They start from: ${trip.from}`,
    `How they travel: ${trip.by}`,
    trip.party && `Who: the person ${trip.party}`,
    trip.wants
      ? briefLines(trip.wants)
      : `What they said they want: ${trip.wishes.join('; ') || 'nothing in particular'}`,
  ]
    .filter(Boolean)
    .join('\n')
const foundLines = ({ places, weather, travel, ways, sky, spot, compared, wants }, days) =>
  [
    briefLines(compared?.wants ?? wants ?? null),
    spot &&
      `It is settled that they go to ${spot.name}, even if the way takes longer than they once said: plan the whole day there.`,
    spot && `${spot.name}: ${[spot.what, spot.news].filter(Boolean).join(' ')}`,
    `Weather: ${skyLine(sky) || weather.says || 'not found out'}`,
    ways ? waysLines(ways) : `The way there: ${travel.says || 'not found out'}`,
    'Places that were found:',
    ...places.map(
      (p) =>
        `${p.id}: ${p.name}, ${p.what}. ${p.known ? `Open: ${hoursOf(p, days) || 'on none of these days'}` : 'Hours not found'}. ${p.note}`,
    ),
  ]
    .filter(Boolean)
    .join('\n')

const NOTHING_FOUND = {
  why: '',
  travel: { hours: null, says: '', source: '' },
  weather: { says: '', isForecast: false, source: '' },
  places: [],
}
export function planner({ shaped, searched, talk, models, travel, waysOf, note = () => {}, now = () => new Date() }) {
  const today = () => now().toLocaleDateString('en-CA')
  const thinks = (what, rules, content, schema, signal, more = {}) =>
    shaped(what, { model: models.decides, rules, content, schema, most: 1600, keep: 0.004, signal, ...more })
  const { looksAt } = looker({ shaped, model: models.decides, travel, note })
  /** What was looked up, to be seen as well: one of a kind, as those are that one chooses from (live/options.mjs). */
  async function seenOf({ title, kind, venue, town, what, rows }, source, signal) {
    const all = rows.filter(({ label, says }) => label.trim() !== '' && says.trim() !== '').slice(0, 5)
    if (title.trim() === '' || all.length === 0) return null
    const o = { name: title.trim().slice(0, 60), town, venue, what, best: '', but: '', source }
    const { at: _, ...is } = await looksAt(o, { isPlace: kind !== 'other', isEvent: kind === 'event' }, signal)
    return {
      title: o.name,
      seeks: title,
      kind,
      for: kind === 'event' ? 'trip' : 'none',
      rows: all.map(({ label }) => label.trim().slice(0, 24)),
      options: [{ ...is, id: 'o1', facts: all.map(({ says }) => says.trim().slice(0, 90)) }],
      isAnswer: true,
    }
  }

  /** What stands in the plan is checked by rule, and where something is wrong, it is thought over once more with that. */
  async function planned(rules, content, { found, days, was, lines, signal }) {
    const said = lines
      .filter(({ who }) => who === 'you')
      .map(({ text: t }) => t)
      .join('\n')
    const tries = async (input) => {
      const is = await shaped('plan', {
        model: models.writes,
        rules,
        content: input,
        schema: PLANNED,
        most: 4500,
        signal,
      })
      const plan = settledPlan(is, { found, days, was, said })
      return { plan, wrong: faults(plan) }
    }
    const first = await tries(content)
    if (first.wrong.length === 0) return first.plan
    note(`The plan has ${String(first.wrong.length)} faults, once more: ${first.wrong.join(' ')}`)
    const again = await tries(
      `${content}\n\nYou tried it already:\n${asLines(first.plan)}\nThis is wrong with it:\n${first.wrong.join('\n')}\nPut that right.`,
    )
    const best = again.wrong.length < first.wrong.length ? again : first
    // What still can't be is left out, rather than shown as if it could.
    const is = settledPlan(best.plan, { found, days, was, said, strict: true })
    return days.length > 1 ? is : { ...is, but: conflictOf(found.compared?.wants, is.blocks) }
  }

  return {
    /** What is known of it, and the one thing that has to be asked first. */
    async trip({ lines, memory, asked = [] }, signal) {
      const is = await thinks(
        'trip',
        TRIP,
        `It is ${clockOf(now())}.\nThe calendar:\n${calendar(today(), 60)}\n\n${memory ? `What is beside them:\n${memory}\n\n` : ''}The conversation:\n${talk(lines)}`,
        obj({
          kind: one('trip', 'week'),
          where: text,
          isPlace: flag,
          start: text,
          days: { type: 'integer' },
          from: text,
          by: one('none', 'train', 'car', 'plane', 'ferry', 'bus', 'unknown'),
          party: text,
          wishes: list(text),
          free: flag,
        }),
        signal,
      )
      const isDate = /^\d{4}-\d\d-\d\d$/u.test(is.start) && is.start >= today()
      const trip = { ...is, start: isDate ? is.start : '', days: Math.max(1, Math.min(7, is.days)) }
      // Their own week begins on its Monday, unless they said another day; nothing has to be known before it is open.
      if (trip.kind === 'week') {
        const start = trip.days === 7 ? weekOf(trip.start || today()) : trip.start || today()
        return { trip: { ...trip, start }, missing: [] }
      }
      const open = [
        ['where', trip.where === ''],
        ['when', trip.start === ''],
        ['from', trip.from === '' && trip.by !== 'none' && !trip.free],
      ]
      // Each is asked once; what they leave open is chosen for them.
      return { trip, missing: open.flatMap(([what, isOpen]) => (isOpen && !asked.includes(what) ? [what] : [])) }
    },
    /** What there is, from the web; what it does meanwhile is told on the way. */
    async found({ trip, spot = null }, signal, came = () => {}) {
      const days = daysOf(trip)
      // Who goes for one thing only wants no places looked up.
      if (spot && trip.wants?.size === 'only') return { ...NOTHING_FOUND, spot, sky: spot.sky, place: spot.name, days }
      const { is, seen } = await searched(
        'find',
        {
          rules: FIND,
          content: `Today is ${today()}.\n${about({ trip, days })}${spot ? `\nWhat is known of it: ${spot.what} ${spot.news}\nThe way and the weather are known already: leave both empty.` : ''}`,
          schema: FOUND,
          tell: (what) => came({ tell: what }),
          calls: 7,
        },
        signal,
      )
      const places = is.places.map((p, i) => {
        const source = seenOnly(p.source, seen)
        return { ...p, id: `f${String(i + 1)}`, source, known: p.known && source !== '' }
      })
      // For some days away the way is looked up as well, once it is clear where they go.
      const { from, by, wants = null } = trip
      const where = { from, by, start: days[0].date, end: days.at(-1).date, place: is.place, wants }
      const ways = spot ? spot.way : await waysOf(where, signal)
      return {
        ...is,
        ...(ways && { ways: { ...ways, looked: now().toISOString() } }),
        ...(spot ? { spot, sky: spot.sky, place: spot.name } : { wants }),
        places,
        weather: { ...is.weather, source: seenOnly(is.weather.source, seen) },
        travel: { ...is.travel, source: seenOnly(is.travel.source, seen) },
        days,
      }
    },
    plan({ trip, found, lines }, signal) {
      const wants = found.compared?.wants
      if (wants?.size === 'only') {
        const is = settledPlan(onlyThat(wants, found.ways, found.place), { found, days: found.days })
        return { ...is, but: conflictOf(wants, is.blocks) }
      }
      return planned(
        PLAN,
        `${about({ trip: { ...trip, where: found.place || trip.where, isPlace: true }, days: found.days })}\n\n${foundLines(found, found.days)}\n\nThe conversation:\n${talk(lines)}`,
        { found, days: found.days, lines, signal },
      )
    },
    /** The same day with other ways, such as one with a stop: reckoned without a model, and with what can't be so any more. */
    settles({ plan, found }) {
      const { title, why, days, blocks } = plan
      const its = blocks.map((b) => ({ ...b, said: b.state === 'said' }))
      const is = settledPlan({ title, why, blocks: its }, { found, days, was: plan })
      return {
        plan: { ...is, but: days.length > 1 ? '' : conflictOf(found.compared?.wants, is.blocks) },
        wrong: faults(is),
      }
    },
    /** What they want different, understood; done here only where it takes more than a move. */
    async moves({ plan, latest, lines, pressed }, signal) {
      const is = await thinks(
        'replan',
        MOVE,
        `The plan, each part with its id:\n${asLines(plan)}\n\nWhat was found:\n${foundLines(plan.found, plan.days)}\n\nThe conversation:\n${talk(lines)}\n${pressed ? `\nThey have pressed ${pressed}, so "this" is that one.` : ''}\nWhat they want different: "${latest}"`,
        obj({
          does: one('move', 'time', 'length', 'remove', 'days', 'new', 'unclear', 'nothing'),
          id: maybe(text),
          day: maybe({ type: 'integer' }),
          from: maybe(number),
          len: maybe(number),
          exact: flag,
          search: text,
          ask: text,
        }),
        signal,
      )
      const isThere = plan.blocks.some(({ id }) => id === is.id)
      // An hour nobody has named is not one that they gave.
      if (is.does === 'time' && !isNamed(latest, is.from) && !isNamed(latest, is.from + (is.len ?? 0)))
        return { ...is, does: 'new', id: null }
      return !isThere && !['new', 'days', 'unclear', 'nothing'].includes(is.does)
        ? { ...is, does: 'new', id: null }
        : is
    },
    async replan({ plan, latest, lines, search }, signal, came = () => {}) {
      let { found } = plan
      if (search) {
        const { is, seen } = await searched(
          'find',
          {
            rules: FIND.replace(
              'Six to nine places, of different kinds: things to see, to do, to eat.',
              'One to three places that fit exactly this, and nothing else.',
            ),
            content: `Today is ${today()}.\nThey are in ${found.place} on ${plan.days.map(({ name, date }) => `${name} (${date})`).join(', ')}.\nFind this: ${search}\nThey have already: ${found.places.map(({ name }) => name).join(', ')}`,
            schema: obj({ places: list(PLACE) }),
            tell: (what) => came({ tell: what }),
            calls: 3,
          },
          signal,
        )
        const from = found.places.length
        const more = is.places.map((p, i) => {
          const source = seenOnly(p.source, seen)
          return { ...p, id: `f${String(from + i + 1)}`, source, known: p.known && source !== '' }
        })
        found = { ...found, places: [...found.places, ...more] }
      }
      return planned(
        CHANGE,
        `The plan now, each part with its id:\n${asLines(plan)}\n\nIt is called: ${plan.title}\nDays: ${plan.days.map(({ name, date }) => `${name} (${date})`).join(', ')}\n\n${foundLines(found, plan.days)}\n\nThe conversation:\n${talk(lines)}\n\nWhat they want different: "${latest}"`,
        { found, days: plan.days, was: plan, lines, signal },
      )
    },
    /** A list, new or as it is to be now. */
    list: ({ items, name, memory, lines, latest }, signal) =>
      shaped('list', {
        model: items ? models.decides : models.writes,
        rules: LIST,
        content: `${memory ? `What is beside them:\n${memory}\n\n` : ''}The conversation:\n${talk(lines)}\n\n${items ? `The list now, “${name}”:\n${items.map(({ t, done }) => `${done ? '[x]' : '[ ]'} ${t}`).join('\n')}` : 'There is no list yet.'}\n\nWhat they want: "${latest}"`,
        schema: obj({ name: text, items: list(obj({ t: text, done: flag })), said: text }),
        most: 1500,
        keep: items ? 0.003 : 0.05,
        signal,
      }),
    /** Whether the letter still says what is so. */
    async carry({ letter, plan, what }, signal) {
      const is = await thinks(
        'carry',
        CARRY,
        `The letter:\n${letter}\n\nThe plan now, from ${plan.days[0].name} to ${plan.days.at(-1).name}:\n${asLines(plan)}\n\nWhat has just happened to it: ${what}`,
        // Each is held against the plan before it is said whether anything is needed.
        obj({ named: list(obj({ inLetter: text, inPlan: text, same: flag })), needs: flag, how: text, ask: text }),
        signal,
      )
      return is.needs && is.how && is.ask ? is : { needs: false, how: '', ask: '' }
    },
    /** One thing they want to know. */
    async look({ lines, latest, memory }, signal, came = () => {}) {
      const { is, seen } = await searched(
        'look',
        {
          rules: LOOK,
          content: `Today is ${today()}.\n${memory ? `What is beside them:\n${memory}\n\n` : ''}The conversation:\n${talk(lines)}\n\nWhat they want to know: "${latest}"`,
          schema: obj({ says: text, source: text, found: flag, card: CARD }),
          tell: (what) => came({ tell: what }),
          calls: 3,
        },
        signal,
      )
      const source = seenOnly(is.source, seen)
      return { ...is, source, card: is.found && source !== '' ? await seenOf(is.card, source, signal) : null }
    },
  }
}
