// What somebody wants of a day away, written down before anything is planned: what it is for, when they have to be there, whether they stop
// on the way or stay the night. What was not said stays open, and is asked where it would change the plan (fixtures/live-brief.ts). Who goes
// for one thing only gets that and the way to it, reckoned here without a model: no hour in it is anybody's guess. Rules, and one question.
import { clockOf } from './now.mjs'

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

const BRIEF = `Somebody wants to go somewhere for a day or an evening, and you write down what they said of it, and nothing they did not say. The newest counts over the older, and what they agreed to counts as said. What they did not say stays null, empty or "unknown": it will be asked, and must never be guessed.
Only this one outing counts. What they say of other things in their week does not belong here.
"told": first, everything they said of this outing that has an hour, a length or a day in it, each by itself in their words, from the first sentence to the last: when it begins, when they want to be there, a stop, when they set off, whether they stay, when they go home. The last sentence counts as much as the first. Each with its "words", as they were said, "who" said it ("person" if it stands in one of the person's own lines; "agreed" if Sophia asked about just that and the person said yes; "sophia" if only Sophia said it, such as when she tells what is planned), what it "means" and its "hour" (null if it has none): "begins" for the hour of the dinner, concert or whatever they go for, "leave" for setting off on the way there, "there by" for being there, "stays" for sleeping there (staying at a party until four is not that, but "other"), "leave for home" for setting off on the way home, whichever day that is, "home by" for being home, "other" for anything else, such as a stop. Every one of these has its place in one of the fields below, and none is left out there.
"what": what they go there for, in two to five words as they would call it, such as "Dinner at Ada’s" or "Hike in the snow". Empty if they did not say.
"size": "only" if they go for one thing or for a few things they named, and want nothing else planned: a dinner, a visit, a party, a meeting, a match, a concert, picking somebody up. "day" if they want to spend some hours there and see, do or try something, such as a hike, a walk, a nice lunch out, skiing, the beach, a town to look at, or if they ask what there is to do. If they say that it is just for that one thing, it is "only", whatever was said before. "unknown" if neither can be told.
"things": what is fixed there, each with its "name" (two to five words), "from" (the hour it begins, null if they did not say), "usual" (the hour at which such a thing usually begins, always a number), "len" (how many hours it takes, null if they did not say; if they say until when they stay, it is until then, whatever hours it was announced for), "usualLen" (how long such a thing usually takes, always a number, 3 for a dinner with friends, 6 for a New Year’s Eve party in the evening), and "isHome": true if it is at the home of somebody they know, or with family or friends without a restaurant or another place being named; and "place": where it is, as that place was called when it was found or named, such as a club, a hall or a square, without the town; empty if none was, or if it is the thing's own name. Only what they go there for: no way, no break, no night, no idea of yours. A hike or a day by the sea without an hour is no fixed thing, but a wish.
"isFixed": true if they named the town or the place they go to, false if it is open which, such as "in the snow", "in Piemonte" or "somewhere by the sea".
"where": that town or place, as a map would find it, or the kind of place or the region in their words. A person's name never belongs in it: for "dinner at Ada’s in Ancona" it is "Ancona". Empty if they did not say.
"home": where they set off from, a town. Empty if they did not say.
"by": how they travel: "car" or "train", "other" for anything else, "unknown" if they did not say.
"limit": how many hours the way may take at most, one way. Null if they gave none; "not so far" is 1.5.
"needs": "snow" if there has to be snow, "sun" if it has to be warm or sunny, otherwise "none".
"arriveBy": the hour by which they want to be there, if they said one for the arrival. The hour at which a dinner begins is not that.
"leave": the hour at which or from which they want to set off. "isExact": true if they leave at that very hour ("I leave at quarter to one"), false if it is only the earliest. Who goes to another town "half an hour before" something wants to be there by then: that is "arriveBy", and says nothing of when they leave. "Not in the morning" is 12, "after lunch" 14, "not too early" 10, each as the earliest.
"breaks": every break they want on the way: "name" (what they stop for, such as "Break", "Lunch" or "Coffee", without the place), "len" in hours (0.75 for forty-five minutes; if they did not say how long, 0.75 for a meal and 0.5 for anything else), "way", "there" or "back", and "place": the place they chose for it, as it was called when it was found or named, such as "Area Conero Ovest". It is empty as long as they chose none: one that Sophia only found, offered or asked about is not chosen. A break they spoke of and the meal or the place they then choose for it are one and the same break, not two: "a break of forty-five minutes", and later "we have lunch at Area Conero Ovest", is one of 0.75, called "Lunch", at that place. If they give up the meal or the place, as in "forget about the lunch", but had asked for a stop or a break before that ("a stop of 45 minutes for lunch" is one), the break stays with its length, called "Break", with "place" empty: only a word that they want no stop at all takes it out.
"nights": "one" if they stay there until the next day, "none" if they go home the same day or that night, also late in it, such as "we stay until four and then drive home", "unknown" if they did not say. Being home by an hour of that day is "none". That they go for an evening, a dinner or a concert says neither: it is "unknown" until they say it.
"homeFrom": the hour at which they want to set off for home, whichever day that is: "we drive back on Sunday at ten", after a dinner on Saturday, is 10. "backBy": the hour by which they want to be home.
"free": true only if they say that Sophia should plan all of it herself, without asking more.
"wishes": what else they want to do or see there, or can't do, each in a few words. No hours that stand elsewhere already.
Hours are numbers: 18.5 is half past six in the evening. What is after midnight goes on counting: one in the night is 25. Between morning and evening take what fits the thing: a dinner "at seven" is 19, and a party "from twelve-thirty", on an evening they are out for a dinner, is 24.5 and never noon.
If something was written down before, all of it stays exactly as it is, word by word, except for what they have said differently since.`

const THING = obj({
  name: text,
  from: maybe(number),
  usual: number,
  len: maybe(number),
  usualLen: number,
  isHome: flag,
  place: text,
})
const WANTED = obj({
  told: list(
    obj({
      words: text,
      who: one('person', 'agreed', 'sophia'),
      means: one('begins', 'leave', 'there by', 'stays', 'leave for home', 'home by', 'other'),
      hour: maybe(number),
    }),
  ),
  what: text,
  size: one('only', 'day', 'unknown'),
  things: list(THING),
  isFixed: flag,
  where: text,
  home: text,
  by: one('car', 'train', 'other', 'unknown'),
  limit: maybe(number),
  needs: one('snow', 'sun', 'none'),
  arriveBy: maybe(number),
  leave: maybe(number),
  isExact: flag,
  breaks: list(obj({ name: text, len: number, way: one('there', 'back'), place: text })),
  nights: one('none', 'one', 'unknown'),
  homeFrom: maybe(number),
  backBy: maybe(number),
  free: flag,
  wishes: list(text),
})

const BYS = new Set(['car', 'train'])
const quarter = (hour) => Math.round(hour * 4) / 4
const hourOf = (hour, most = 30) =>
  hour === null || !Number.isFinite(hour) || hour < 0 || hour > most ? null : quarter(hour)
/** Who has named one thing and no wish goes for that; who leaves all of it to her wants a day there. */
function sizeOf({ size, wishes, free }, things) {
  if (size !== 'unknown') return size
  if (things.length > 0) return 'only'
  return free || wishes.length > 0 ? 'day' : 'unknown'
}
/* ── Whose hour it is ── */
const plain = (some) =>
  ` ${some
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `
/** Only Sophia has said it, as she tells what is planned: nobody asked for that hour. */
function isHers({ who, words }, lines) {
  const by = (whose) => lines.some((line) => line.who === whose && plain(line.text).includes(plain(words)))
  return who === 'sophia' || (who === 'person' && by('sophia') && !by('you'))
}
const sameHour = (a, b) => a !== null && b !== null && Math.abs(a - b) % 12 < 0.01
const HOURS = { arriveBy: 'there by', leave: 'leave', homeFrom: 'leave for home', backBy: 'home by' }
/** What begins at its hour goes on beginning then, until they say another: being there half an hour before is no earlier dinner. */
function begins(t, told, stood) {
  if (!stood || t.from === null || t.from === stood.from) return t
  const its = told.filter(({ means, hour }) => means === 'begins' && sameHour(hour, t.from))
  if (its.some(({ isHer }) => !isHer)) return t
  // It isn't what they said: as it was before, or open where only she has named it.
  return stood.from !== null || its.length > 0 ? { ...t, from: stood.from } : t
}
/** The same one as before, also where it is called a little differently now. */
const stoodBefore = (t, things, was = []) =>
  was.find(({ name }) => plain(name) === plain(t.name)) ?? (was.length === 1 && things.length === 1 ? was[0] : null)
/** An hour counts if they said it or agreed to it. One that only she has said, telling them the plan, leaves what they said as it was. */
function onlyTheirs({ told = [], ...is }, { lines = [], was = null }) {
  const all = told.map((one) => ({ ...one, isHer: isHers(one, lines) }))
  const hours = Object.entries(HOURS).flatMap(([field, what]) => {
    const its = all.filter(({ means, hour }) => means === what && sameHour(hour, is[field]))
    return its.length > 0 && its.every(({ isHer }) => isHer) ? [[field, was?.[field] ?? null]] : []
  })
  const { leave } = Object.fromEntries(hours)
  return {
    ...is,
    ...Object.fromEntries(hours),
    ...(leave !== undefined && { isExact: leave !== null && was?.isExact === true }),
    things: is.things.map((t) => begins(t, all, stoodBefore(t, is.things, was?.things))),
    told: all.filter(({ isHer }) => !isHer),
  }
}
/** Whatever they said has its place: what was listed of it, and then left out, is put there after all. */
function withAll({ told = [], ...is }) {
  const hour = (means) => told.findLast((one) => one.means === means && one.hour !== null)?.hour ?? null
  const nights = is.nights === 'unknown' && told.some(({ means }) => means === 'stays') ? 'one' : is.nights
  // Ten on the next morning is ten, also where it was counted on from the day before.
  const next = (at) => (nights === 'one' && at !== null && at >= 24 ? at - 24 : at)
  const [homeFrom, backBy] = [next(is.homeFrom ?? hour('leave for home')), next(is.backBy ?? hour('home by'))]
  // Who drives home at four in the morning doesn't stay the night: that is still the same one.
  const isStillNight = nights !== 'unknown' && homeFrom !== null && homeFrom < 6
  return {
    ...is,
    arriveBy: is.arriveBy ?? hour('there by'),
    leave: is.leave ?? hour('leave'),
    homeFrom: isStillNight ? homeFrom + 24 : homeFrom,
    backBy: isStillNight && backBy !== null && backBy < 24 ? backBy + 24 : backBy,
    nights: isStillNight ? 'none' : nights,
  }
}
/** Nobody is expected anywhere: it is open where they go, and nothing there has its hour. A walk and a lunch are what the day is made of. */
const isOut = ({ isFixed, things, arriveBy }) =>
  !isFixed && arriveBy === null && things.every(({ from, isHome }) => from === null && !isHome)
const asDay = (is) => ({
  ...is,
  size: is.size === 'only' ? 'day' : is.size,
  things: [],
  wishes: [...is.wishes, ...is.things.map(({ name }) => name).filter((name) => !is.wishes.includes(name))],
})
/** The place they stop at is still where it was found, as long as it is the same one. */
function foundAt({ place = '', ...b }, was) {
  const name = place.trim().slice(0, 60)
  const stood = name === '' ? null : (was?.breaks ?? []).find((one) => one.at && plain(one.place) === plain(name))
  return { ...b, place: name, ...(stood && { at: stood.at }) }
}
/** As it was written down, with only what can be, and with what is known of that day from elsewhere. */
export function settledBrief(written, trip = {}, before = {}) {
  const all = withAll(onlyTheirs(written, before))
  const is = isOut(all) ? asDay(all) : all
  const things = is.things
    .filter(({ name }) => name.trim() !== '')
    .slice(0, 4)
    .map((t) => ({
      name: t.name.trim().slice(0, 60),
      from: hourOf(t.from),
      usual: hourOf(t.usual) ?? 12,
      len: t.len === null || !(t.len > 0) ? null : Math.min(12, quarter(t.len) || 0.25),
      usualLen: Math.max(0.5, Math.min(8, quarter(t.usualLen) || 1)),
      isHome: t.isHome,
      place: t.isHome ? '' : (t.place ?? '').trim().slice(0, 60),
    }))
    .toSorted((a, b) => (a.from ?? a.usual) - (b.from ?? b.usual))
  const leave = hourOf(is.leave)
  return {
    ...is,
    what: is.what.trim().slice(0, 60) || (things[0]?.name ?? ''),
    size: sizeOf(is, things),
    things,
    home: is.home || trip.from || '',
    by: BYS.has(is.by) ? is.by : BYS.has(trip.by) ? trip.by : 'car',
    // What else is on that day leaves them only so much of it.
    leave: leave ?? trip.between?.from ?? null,
    isExact: leave !== null && is.isExact,
    arriveBy: hourOf(is.arriveBy),
    homeFrom: hourOf(is.homeFrom),
    // Who goes home at four in the morning may want to be there by ten.
    backBy: hourOf(is.backBy, 36) ?? (is.nights === 'one' ? null : (trip.between?.to ?? null)),
    breaks: is.breaks
      .filter(({ len }) => len > 0)
      .slice(0, 4)
      .map((b) => ({ ...b, name: b.name.trim().slice(0, 40) || 'Break', len: Math.min(6, quarter(b.len) || 0.25) }))
      .map((b) => foundAt(b, before.was)),
  }
}
/** It is written down from the talk, and what stood there before stays unless they said otherwise. */
export const briefer =
  ({ shaped, talk, model, now = () => new Date() }) =>
  async ({ trip, lines, was = null, chose = '' }, signal) => {
    const about = [trip.name, trip.where, trip.from && `from ${trip.from}`, trip.by && `by ${trip.by}`]
    const is = await shaped('trip wants', {
      model,
      rules: BRIEF,
      content: [
        `It is ${clockOf(now())}.${trip.start ? ` The outing is on ${trip.start}.` : ''}`,
        about.some(Boolean) && `It is about: ${about.filter(Boolean).join(', ')}`,
        was &&
          `Written down before:\n${JSON.stringify(was, (key, is) => (key === 'at' || key === 'source' ? undefined : is))}`,
        chose &&
          `What they chose on the page, which counts as said by them where it is about this outing; a place for a stop goes into "breaks" with its "place", and an event or somewhere to go there is one of the "things", called by its own name and never by what was looked for, with its "place" and the hour they want to be there:\n${chose}`,
        `The conversation:\n${talk(lines, 40)}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: WANTED,
      most: 1800,
      keep: 0.004,
      signal,
    })
    return settledBrief(is, trip, { lines, was })
  }

/* ── What it means for a plan ── */
export const breaksOn = (wants, way) =>
  (wants?.breaks ?? []).filter((b) => b.way === way).reduce((all, { len }) => all + len, 0)
/** Up to five minutes more than a quarter are no reason to set off a whole quarter earlier. */
const SLACK = 0.34
/** How long that way takes, with every stop on it and the way round to get there. */
export function lenOf(wants, hours, way) {
  const through = (wants?.breaks ?? []).findLast((b) => b.way === way && b.at)?.at.of ?? hours
  return Math.max(0.25, Math.ceil(through * 4 - SLACK) / 4) + breaksOn(wants, way)
}
/** Where they stop on it, so many hours after they set off; a break without a place only makes the way longer. */
export function stopsOn(wants, way) {
  let before = 0
  return (wants?.breaks ?? []).flatMap((b) => {
    if (b.way !== way || !b.at) return []
    const after = quarter(b.at.after) + before
    before += b.len
    return [{ name: b.name, place: b.place, after, len: b.len, source: b.at.source ?? '' }]
  })
}
/** They stay there: the way home is on the next day, and its hours go on from that night. */
export const staysOver = (wants) => wants?.nights === 'one'

const said = (hour) => {
  const all = Math.round(hour * 60)
  return `${String(Math.floor(all / 60) % 24)}:${String(all % 60).padStart(2, '0')}`
}
const minutes = (hours) => {
  const all = Math.round(hours * 60)
  return all < 60
    ? `${String(all)} minutes`
    : `${String(Math.floor(all / 60))} hours${all % 60 ? ` ${String(all % 60)} minutes` : ''}`
}
/** For whoever looks something up or plans: what they said, each in a sentence. */
export function briefLines(wants) {
  if (!wants) return ''
  const { what, size, things, arriveBy, leave, isExact, breaks, nights, homeFrom, backBy, wishes } = wants
  return [
    what && `They go there for: ${what}.${size === 'only' ? ' For that only: nothing else is planned.' : ''}`,
    ...things.map(
      (t) =>
        `Fixed: “${t.name}”${t.from === null ? '' : ` at ${said(t.from)}`}${t.len === null ? '' : `, ${minutes(t.len)}`}.${t.isHome ? ' It is at the home of somebody they know: that is no restaurant and no place to look up.' : ''}`,
    ),
    leave !== null &&
      (isExact ? `They set off at ${said(leave)}.` : `They can set off at ${said(leave)} at the earliest.`),
    arriveBy !== null && `They have to be there by ${said(arriveBy)}.`,
    ...breaks.map(
      (b) =>
        `On the way ${b.way === 'back' ? 'home' : 'there'} they ${b.place ? `stop at ${b.place} for ${minutes(b.len)}` : `want a break of ${minutes(b.len)}`} (${b.name}): it is part of that way, which takes that much longer, and no part of the day by itself.`,
    ),
    nights === 'one' && 'They stay there for the night: no way home on that day.',
    homeFrom !== null &&
      `They set off for home at ${said(homeFrom)}${nights === 'one' ? ' on the next day' : homeFrom >= 24 ? ' in the night' : ''}.`,
    backBy !== null && nights !== 'one' && `They have to be home by ${said(backBy)}.`,
    wishes.length > 0 && `They want: ${wishes.join('; ')}.`,
  ]
    .filter(Boolean)
    .join('\n')
}

/* ── For one thing only ── */
const block = (is) => ({
  id: 'new',
  note: '',
  by: 'none',
  said: false,
  look: 'own',
  day: 0,
  place: null,
  train: null,
  ...is,
})
/** Whoever is there before the hour has time to park. */
const BEFORE = 0.25
/** The last train that gets there in time, or the first that goes when they want to leave. */
function trainFor(all, { from = null, by = null }) {
  const some = all.filter(
    (t) => (from === null || t.leaves - t.before >= from - 0.02) && (by === null || t.arrives + t.after <= by + 0.02),
  )
  const last = by !== null
  return some.toSorted((a, b) => (last ? b.leaves - a.leaves : a.leaves - b.leaves))[0] ?? null
}
/** Nobody is hours late on purpose: what begins at its hour stays there, and that it doesn't go together is said. */
export function isTooLate({ things, leave, isExact }, len) {
  const begins = things.find((t) => t.from !== null)?.from ?? null
  return isExact && leave !== null && begins !== null && leave + len > begins + 0.02 && begins - BEFORE - len >= 5
}
/** The way there: so that they are there when they want to be, and never before they can set off. */
function thereOf(wants, ways, first) {
  const { arriveBy, leave, isExact } = wants
  const begins = first ? (first.from ?? first.usual) : null
  const target = arriveBy ?? (begins === null ? null : begins - BEFORE)
  if (ways.by === 'train') {
    const it = trainFor(ways.trains.there, { from: leave, by: target }) ?? trainFor(ways.trains.there, { from: leave })
    return it && { from: it.leaves, len: it.arrives - it.leaves, train: it.id }
  }
  const len = lenOf(wants, ways.hours, 'there')
  if (isExact || target === null) {
    const from = leave ?? 9
    return { from: isTooLate(wants, len) ? target - len : from, len }
  }
  return { from: Math.max(target - len, leave ?? 0, 5), len }
}
function backOf(wants, ways, ends) {
  const { nights, homeFrom, backBy } = wants
  // Where nobody knows yet when they go home, no way home is made up.
  if (nights === 'unknown' && homeFrom === null && backBy === null) return null
  const night = nights === 'one' ? 24 : 0
  if (nights === 'one' && homeFrom === null && backBy === null) return null
  const len = ways.by === 'car' ? lenOf(wants, ways.hours, 'back') : ways.hours
  const from = homeFrom === null ? (backBy === null ? ends : backBy + night - len) : homeFrom + night
  if (ways.by === 'car') return { from: Math.max(from, ends), len }
  const it = trainFor(ways.trains.back, { from: Math.max(from, ends), by: backBy === null ? null : backBy + night })
  return it && { from: it.leaves, len: it.arrives - it.leaves, train: it.id }
}
/** The things one after another, each at its hour, or as soon as they are there. */
function thingsOf(wants, arrives) {
  const its = []
  let free = arrives
  for (const [i, t] of wants.things.entries()) {
    const from = Math.max(t.from ?? (i === 0 ? t.usual : free), Math.ceil(free * 4 - 0.01) / 4)
    const next = wants.things.slice(i + 1).find((o) => o.from !== null)?.from ?? null
    const last = i === wants.things.length - 1
    const until = last && wants.nights !== 'one' && wants.homeFrom !== null ? wants.homeFrom : next
    const len = t.len ?? (until !== null && until > from ? Math.min(t.usualLen, until - from) : t.usualLen)
    its.push(
      block({
        name: t.name,
        note: t.place ?? '',
        source: t.source ?? '',
        kind: 'thing',
        look: 'own',
        from,
        len: Math.max(0.5, len),
      }),
    )
    free = from + len
  }
  return its
}
/** Only what they go for, and the way there and back, as far as that is known. */
export function onlyThat(wants, ways, place = wants.where) {
  const there = ways && thereOf(wants, ways, wants.things[0])
  const gets = there ? there.from + there.len : 0
  const things = thingsOf(wants, gets)
  const ends = things.length > 0 ? Math.max(...things.map((b) => b.from + b.len)) : gets
  const back = there && backOf(wants, ways, ends)
  const by = ways?.by ?? 'none'
  const name = by === 'train' ? 'Train' : 'Drive'
  return {
    title: wants.what || (place ? `To ${place}` : 'The day'),
    why: '',
    blocks: [
      ...(there ? [block({ name: place ? `${name} to ${place}` : `${name} there`, kind: 'there', by, ...there })] : []),
      ...things,
      ...(back ? [block({ name: 'Way home', kind: 'back', by, ...back })] : []),
    ],
  }
}
/** What of their hours doesn't go together, in one sentence; empty where all of it does. */
export function conflictOf(wants, blocks) {
  if (!wants) return ''
  const there = blocks.find(({ kind }) => kind === 'there')
  const gets = there ? there.from + there.len : null
  const first = wants.things.find((t) => t.from !== null)
  const leaves = there ? `Leaving at ${said(there.from)}` : ''
  const withStop = breaksOn(wants, 'there') > 0 ? ' with the stop' : ''
  if (first && there && wants.isExact && wants.leave > there.from + 0.02)
    return `Leaving at ${said(wants.leave)} is too late for “${first.name}” at ${said(first.from)}, for the way takes ${minutes(there.len)}. For now it stands there with leaving at ${said(there.from)}.`
  if (gets !== null && first && gets > first.from + 0.02)
    return `${leaves}${withStop}, they get there at ${said(gets)}, and “${first.name}” begins at ${said(first.from)}.`
  if (gets !== null && wants.arriveBy !== null && gets > wants.arriveBy + 0.02)
    return `${leaves}${withStop}, they get there at ${said(gets)} and not by ${said(wants.arriveBy)}.`
  const back = blocks.findLast(({ kind }) => kind === 'back')
  if (there?.by === 'train' && !back && (wants.nights === 'none' || wants.homeFrom !== null))
    return 'There is no train home at that hour.'
  if (back && wants.backBy !== null && wants.nights !== 'one' && back.from + back.len > wants.backBy + 0.02)
    return `They are home at ${said(back.from + back.len)} and not by ${said(wants.backBy)}.`
  return ''
}
/** Until when the sky of that day matters to them: as long as what they do goes on, also into the night after it. */
export const skyFor = (wants) => ({
  from: 7,
  to: Math.min(
    29,
    Math.max(21, ...(wants?.things ?? []).map((t) => Math.ceil((t.from ?? t.usual) + (t.len ?? t.usualLen)))),
  ),
})
