// The rules of a plan, without a model: what can't be is found here (two things at once, a place that is closed, something before one has
// got there), what is certain of each part is marked, and it is written as a calendar file. Pure.
import { breaksOn, lenOf, staysOver, stopsOn } from './brief.mjs'

const quarter = (hour) => Math.round(hour * 4) / 4
export const clock = (hour) => {
  const all = Math.round(hour * 60)
  // An evening that goes on after midnight still belongs to its day: 25 is one o'clock.
  return `${String(all === 1440 ? 24 : Math.floor(all / 60) % 24)}:${String(all % 60).padStart(2, '0')}`
}
/** Whoever is there before the hour has time to park. */
const BEFORE = 0.25
/** Nobody is hours late on purpose: what begins at its hour stays there, and that it doesn't go together is said. */
function isTooLate({ things, leave, isExact }, len) {
  const begins = things.find((t) => t.from !== null)?.from ?? null
  return isExact && leave !== null && begins !== null && leave + len > begins + 0.02 && begins - BEFORE - len >= 5
}
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
/** Whether that hour was named: as a number or in words, by twelve or by twenty-four, or as a part of the next one ("quarter to nine"). */
export function isNamed(text, hour) {
  const words = new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u))
  if (/\b(?:noon|midday)\b/iu.test(text) && Math.round(hour) === 12) return true
  return [Math.floor(hour), Math.ceil(hour)].some((h) => {
    const twelve = h % 12 === 0 ? 12 : h % 12
    return [
      String(h),
      String(h).padStart(2, '0'),
      String(twelve),
      NUMBERS[twelve],
      `${String(twelve)}am`,
      `${String(twelve)}pm`,
    ].some((one) => words.has(one))
  })
}
/** When it is open on the days they are there. */
export function hoursOf({ hours }, days) {
  return days
    .flatMap(({ date, name }) => {
      const on = hours.filter((h) => h.date === date)
      return on.length === 0
        ? []
        : [
            `${name} ${on.map(({ from, until }) => (until - from >= 24 ? 'all day' : `${clock(from)} to ${clock(until)}`)).join(' and ')}`,
          ]
    })
    .join(', ')
}
const isOpen = ({ hours }, date, from, to) =>
  hours.some((h) => h.date === date && h.from <= from && (h.until < h.from ? h.until + 24 : h.until) >= to)

/* ── The ways, as they were looked up ── */
const took = (hours) => {
  const minutes = Math.round(hours * 60)
  return minutes < 60
    ? `${String(minutes)} min`
    : `${String(Math.floor(minutes / 60))} h${minutes % 60 ? ` ${String(minutes % 60)}` : ''}`
}
const trainLine = ({ leaves, arrives, changes, before, after, rides }) => {
  const its = rides.map(({ line, from, to }) => `${line} ${from} to ${to}`).join(', then ')
  const walk = before + after > 0.1 ? `, ${took(before + after)} on foot besides` : ''
  return `${clock(leaves)} to ${clock(arrives)}, ${changes === 0 ? 'direct' : `${String(changes)} change${changes > 1 ? 's' : ''}`}: ${its}${walk}`
}
/** What is known of both ways, for whoever plans the day. */
export function waysLines({ by, hours, km, trains }) {
  if (by !== 'train') return `The way was looked up: ${took(hours)} by car, ${String(km)} km, each way.`
  const lines = (some) => some.map((one) => `  ${one.id}: ${trainLine(one)}`).join('\n')
  return `The trains there were looked up:\n${lines(trains.there)}\nThe trains back:\n${lines(trains.back)}`
}
/** The sky of a day in a few words. */
export function skyLine(sky) {
  if (!sky || sky.hours.length === 0) return ''
  const temps = sky.hours.map(({ temp }) => temp).filter((temp) => temp !== null)
  const kinds = [...Map.groupBy(sky.hours, ({ sky: is }) => is)].toSorted((a, b) => b[1].length - a[1].length)
  const wet = sky.hours.filter(({ sky: is }) => is === 'rain' || is === 'snow' || is === 'thunder')
  const when = wet.length > 0 ? `, ${wet[0].sky} from ${clock(wet[0].hour)} to ${clock(wet.at(-1).hour + 1)}` : ''
  const snow =
    sky.snow && (sky.snow.depth > 0 || sky.snow.falls > 0)
      ? `, ${String(sky.snow.depth ?? 0)} cm of snow on the ground by the model`
      : ''
  return `${String(Math.round(Math.min(...temps)))} to ${String(Math.round(Math.max(...temps)))} degrees, mostly ${kinds[0][0]}${when}${snow}`
}
/** A way is as it was looked up: a train goes when it goes, and a drive takes as long as it takes. */
function asLooked(b, ways, wants) {
  if (!ways || ways.by !== b.by || (b.kind !== 'there' && b.kind !== 'back') || b.said) return b
  const from = { state: 'looked', source: ways.source.url }
  if (ways.by === 'car') {
    // A break they want on the way belongs to it.
    const breaks = breaksOn(wants, b.kind)
    const len = lenOf(wants, ways.hours, b.kind)
    const stops = stopsOn(wants, b.kind)
    const isExact = b.kind === 'there' && wants?.isExact && wants.leave !== null && !isTooLate(wants, len)
    // Who gets there at ten gets there at ten, and sets off earlier; who said when they leave gets there when that takes them.
    return {
      ...b,
      ...from,
      len,
      from: isExact ? wants.leave : b.kind === 'there' ? b.from + b.len - len : b.from,
      ...(stops.length > 0 && { stops }),
      note: `${String(wants?.breaks?.findLast((o) => o.way === b.kind && o.at)?.at.km ?? ways.km)} km${breaks > 0 ? `, with a ${String(Math.round(breaks * 60))}-minute stop` : ''}`,
    }
  }
  const some = ways.trains[b.kind]
  const near = some.toSorted((x, y) => Math.abs(x.leaves - b.from) - Math.abs(y.leaves - b.from))[0]
  const is = some.find(({ id }) => id === b.train) ?? near
  if (!is) return b
  const { rides } = is
  const note = `${rides.map(({ line }) => line).join(', ')}, ${is.changes === 0 ? 'direct' : `${String(is.changes)} change${is.changes > 1 ? 's' : ''}`}`
  return {
    ...b,
    ...from,
    train: is.id,
    from: is.leaves,
    len: is.arrives - is.leaves,
    note,
    // The metro in town that comes after it is part of the way, not where the train goes.
    name: `Train to ${(rides.findLast(({ isTrain }) => isTrain) ?? rides.at(-1)).to}`,
  }
}

const SPAN = { from: 9, to: 22 }
/** As the page has it: each part with what is certain of it, in quarters of an hour, and with what it was looked up from. */
export function settledPlan({ title, why, blocks }, { found, days, was, said = '', strict = false }) {
  const had = new Map((was?.blocks ?? []).map((b) => [b.id, b]))
  let free = Math.max(0, ...[...had.keys()].map((id) => Number(id.slice(1)) || 0))
  const seen = new Set()
  let all = blocks
    .filter(({ day }) => Number.isInteger(day) && day >= 0 && day < days.length)
    .map((b) => {
      const isKnown = had.has(b.id) && !seen.has(b.id)
      const id = isKnown ? b.id : strict && /^b\d+$/u.test(b.id) && !seen.has(b.id) ? b.id : `b${String((free += 1))}`
      seen.add(id)
      const place = found.places.find((p) => p.id === b.place) ?? null
      const isWay = b.kind === 'there' || b.kind === 'back'
      // A time counts as theirs only where they named it.
      const isTheirs =
        isWay &&
        b.said === true &&
        (had.get(b.id)?.state === 'said' || isNamed(said, b.from) || isNamed(said, b.from + b.len))
      const hours = place?.known ? place.hours.filter((h) => days.some(({ date }) => date === h.date)) : []
      return {
        id,
        name: b.name.trim().slice(0, 60),
        // What was said of it before stays, unless there is something new to say.
        note: ((b.note ?? '').trim() || (had.get(b.id)?.place === b.place ? (had.get(b.id)?.note ?? '') : '')).slice(
          0,
          60,
        ),
        kind: b.kind,
        by: isWay ? b.by : 'none',
        said: isTheirs,
        look: b.look,
        day: b.day,
        from: quarter(b.from),
        len: Math.max(0.5, quarter(b.len)),
        place: place?.id ?? null,
        // A way whose time nobody gave is made up; a place counts as checked where a page says that it is open.
        state: isWay
          ? isTheirs
            ? 'said'
            : ['car', 'none'].includes(b.by)
              ? 'own'
              : 'simulated'
          : !place
            ? 'own'
            : place.known
              ? 'checked'
              : 'unsure',
        open: place?.known
          ? hours.map((h) => ({
              day: days.findIndex(({ date }) => date === h.date),
              from: h.from,
              until: h.until < h.from ? h.until + 24 : h.until,
            }))
          : null,
        source: place?.source ?? b.source ?? '',
        train: b.train ?? null,
      }
    })
    .map((b) => asLooked(b, found.ways, wantsOf(found)))
    .filter((b) => !isMadeUp(b, wantsOf(found)))
    .toSorted((a, b) => a.day - b.day || a.from - b.from)
  if (strict) {
    // Whatever can't be goes, the way there and back last of all.
    const kept = []
    for (const b of all.toSorted(
      (x, y) => Number(isWayOf(y)) - Number(isWayOf(x)) || Number(x.kind === 'free') - Number(y.kind === 'free'),
    ))
      if (faults({ days, found, blocks: [...kept, b] }, true).length === 0) kept.push(b)
    all = kept.toSorted((a, b) => a.day - b.day || a.from - b.from)
  }
  const hours = {
    from: Math.max(0, Math.floor(Math.min(SPAN.from, ...all.map((b) => b.from)))),
    // An evening may go on after midnight, and the way home from a night there is on the next day.
    to: Math.ceil(Math.max(SPAN.to, ...all.map((b) => b.from + b.len))),
  }
  return { title: title.trim().slice(0, 48), why: why.trim(), days, hours, blocks: all, found }
}
const isWayOf = ({ kind }) => kind === 'there' || kind === 'back'
/** What they want of it, for a day away as for some days. */
const wantsOf = (found) => found?.compared?.wants ?? found?.wants ?? null
/** Who stays the night has no way home that evening. */
const isMadeUp = (b, wants) => b.kind === 'back' && staysOver(wants) && b.from < 24
/** So late an evening may go on; the way home after a night there is on the next day. */
const NIGHT = 30
const latest = (b, wants) => (b.kind === 'back' && staysOver(wants) ? 48 : NIGHT)
/** Against what they said of its hours, each in a sentence. */
function againstWishes(wants, { there, back, blocks, days }) {
  if (!wants) return []
  const { leave = null, isExact = false, arriveBy = null, backBy = null, things = [] } = wants
  const night = staysOver(wants) ? 24 : 0
  const gets = there ? there.from + there.len : null
  const isLate = there && isTooLate({ leave, isExact, things }, there.len)
  const missing = things.filter(
    ({ from }) => from !== null && !blocks.some((b) => b.kind === 'thing' && Math.abs(b.from - from) < 0.02),
  )
  return [
    there &&
      leave !== null &&
      !isLate &&
      there.from < leave - 0.02 &&
      `They can set off at ${clock(leave)} at the earliest, and not at ${clock(there.from)}.`,
    there &&
      isExact &&
      there.from > leave + 0.02 &&
      `They set off at ${clock(leave)}, and not at ${clock(there.from)}.`,
    gets !== null &&
      arriveBy !== null &&
      gets > arriveBy + 0.02 &&
      `They have to be there by ${clock(arriveBy)}, and not at ${clock(gets)}.`,
    back &&
      backBy !== null &&
      days.length === 1 &&
      back.from + back.len > backBy + night + 0.02 &&
      `They want to be home by ${clock(backBy)}, and not at ${clock(back.from + back.len)}.`,
    ...missing.map(({ name, from }) => `“${name}” has to be in it at ${clock(from)}.`),
  ].filter(Boolean)
}

/** What can't be, each in a sentence. */
export function faults({ days, blocks, found }, strict = false) {
  const wrong = []
  const at = (b) => `${days[b.day].name} at ${clock(b.from)}`
  const there = blocks.find(({ kind }) => kind === 'there')
  const back = blocks.findLast(({ kind }) => kind === 'back')
  const wants = wantsOf(found)
  // Hours of theirs that can't go together are said (brief.mjs), and are no reason to leave something out.
  if (!strict) wrong.push(...againstWishes(wants, { there, back, blocks, days }))
  for (const [i, b] of blocks.entries()) {
    if (b.from < 5 || b.from + b.len > latest(b, wants)) wrong.push(`“${b.name}” is outside the day: ${at(b)}.`)
    const over = blocks.slice(i + 1).find((o) => o.day === b.day && o.from < b.from + b.len && b.from < o.from + o.len)
    if (over)
      wrong.push(
        `“${b.name}” (${at(b)}, ${String(b.len)} hours) and “${over.name}” (${at(over)}) are at the same time.`,
      )
    if (there && b !== there && (b.day < there.day || (b.day === there.day && b.from < there.from + there.len)))
      wrong.push(`“${b.name}” is before they get there (${days[there.day].name} at ${clock(there.from + there.len)}).`)
    if (back && b !== back && (b.day > back.day || (b.day === back.day && b.from + b.len > back.from)))
      wrong.push(`“${b.name}” is after they leave (${at(back)}).`)
    if (b.open && !isOpen({ hours: b.open.map((h) => ({ ...h, date: h.day })) }, b.day, b.from, b.from + b.len)) {
      const place = found?.places.find(({ id }) => id === b.place)
      wrong.push(
        `“${b.name}” is not open then (${at(b)} until ${clock(b.from + b.len)}). It is open: ${(place && hoursOf(place, days)) || 'on none of these days'}.`,
      )
    }
  }
  return wrong
}

const STATE = {
  simulated: ', time simulated',
  unsure: ', hours not checked',
  said: ', time given by the person',
  looked: ', looked up',
  checked: '',
  own: '',
}
const stopLines = ({ from, stops = [] }) =>
  stops
    .map((s) => `, with ${s.name} at ${s.place} from ${clock(from + s.after)} to ${clock(from + s.after + s.len)}`)
    .join('')
/** A day after another, each part with its id, for whoever plans on. */
export function asLines({ days, blocks }) {
  return days
    .map(({ name }, i) => {
      const its = blocks.filter((b) => b.day === i)
      return `Day ${String(i)}, ${name}:\n${its.map((b) => `  ${b.id}: ${b.from >= 30 ? 'the next day, ' : ''}${clock(b.from)} to ${clock(b.from + b.len)} ${b.name}${b.kind === 'thing' ? '' : ` [${b.kind}${b.by && b.by !== 'none' ? `, ${b.by}` : ''}]`}${b.place ? ` (${b.place})` : ''}${stopLines(b)}${STATE[b.state] ?? ''}`).join('\n') || '  nothing'}`
    })
    .join('\n')
}

/* ── As a calendar file ── */
const escaped = (words) => words.replaceAll(/[\\;,]/gu, (sign) => `\\${sign}`).replaceAll(/\r?\n/gu, String.raw`\n`)
/** No line is longer than 75 bytes there; the rest goes on in the next, after a space. */
function folded(line) {
  const lines = ['']
  let size = 0
  for (const sign of line) {
    const bytes = Buffer.byteLength(sign)
    if (size + bytes > 73) {
      lines.push(' ')
      size = 1
    }
    lines[lines.length - 1] += sign
    size += bytes
  }
  return lines.join('\r\n')
}
function stamp(date, hour) {
  const at = new Date(Date.parse(`${date}T00:00:00Z`) + Math.round(hour * 60) * 60_000)
  return at.toISOString().slice(0, 19).replaceAll(/[-:]/gu, '')
}
/** Each part as an event, at the hour the clock shows where one is then; what is free is no event. */
export function calendarFile({ id, title, days, blocks, made: since }, when = new Date(since ?? Date.now())) {
  const made = `${when.toISOString().slice(0, 19).replaceAll(/[-:]/gu, '')}Z`
  const events = blocks
    .filter(({ kind }) => kind !== 'free')
    .flatMap((b) => {
      const more = [
        b.state === 'simulated' && 'This time is simulated: check the real timetable.',
        b.state === 'unsure' && 'The opening hours are not checked.',
        b.note,
        b.source,
      ].filter(Boolean)
      const { date } = days[b.day]
      return [
        'BEGIN:VEVENT',
        `UID:${id}-${b.id}@sophia.local`,
        `DTSTAMP:${made}`,
        ...(b.allDay
          ? [`DTSTART;VALUE=DATE:${stamp(date, 0).slice(0, 8)}`, `DTEND;VALUE=DATE:${stamp(date, 24).slice(0, 8)}`]
          : [`DTSTART:${stamp(date, b.from)}`, `DTEND:${stamp(date, b.from + b.len)}`]),
        `SUMMARY:${escaped(`${b.name}${b.state === 'simulated' ? ' (simulated time)' : ''}`)}`,
        ...(more.length > 0 ? [`DESCRIPTION:${escaped(more.join('\n'))}`] : []),
        'END:VEVENT',
      ]
    })
  const all = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sophia//Plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaped(title)}`,
    ...events,
    'END:VCALENDAR',
  ]
  return `${all.map(folded).join('\r\n')}\r\n`
}
