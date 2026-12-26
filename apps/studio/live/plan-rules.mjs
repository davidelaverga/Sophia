// The rules of a plan, without a model: what can't be is found here (two things at once, a place that is closed, something before one has
// got there), what is certain of each part is marked, and it is written as a calendar file. Pure.

const quarter = (hour) => Math.round(hour * 4) / 4
export const clock = (hour) => {
  const all = Math.round(hour * 60)
  // An evening that goes on after midnight still belongs to its day: 25 is one o'clock.
  return `${String(Math.floor(all / 60) - (all > 1440 ? 24 : 0))}:${String(all % 60).padStart(2, '0')}`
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
        source: place?.source ?? '',
      }
    })
    .toSorted((a, b) => a.day - b.day || a.from - b.from)
  if (strict) {
    // Whatever can't be goes, the way there and back last of all.
    const kept = []
    for (const b of all.toSorted(
      (x, y) => Number(isWayOf(y)) - Number(isWayOf(x)) || Number(x.kind === 'free') - Number(y.kind === 'free'),
    ))
      if (faults({ days, found, blocks: [...kept, b] }).length === 0) kept.push(b)
    all = kept.toSorted((a, b) => a.day - b.day || a.from - b.from)
  }
  const hours = {
    from: Math.max(0, Math.floor(Math.min(SPAN.from, ...all.map((b) => b.from)))),
    to: Math.min(24, Math.ceil(Math.max(SPAN.to, ...all.map((b) => b.from + b.len)))),
  }
  return { title: title.trim().slice(0, 48), why: why.trim(), days, hours, blocks: all, found }
}
const isWayOf = ({ kind }) => kind === 'there' || kind === 'back'

/** What can't be, each in a sentence. */
export function faults({ days, blocks, found }) {
  const wrong = []
  const at = (b) => `${days[b.day].name} at ${clock(b.from)}`
  const there = blocks.find(({ kind }) => kind === 'there')
  const back = blocks.findLast(({ kind }) => kind === 'back')
  for (const [i, b] of blocks.entries()) {
    if (b.from < 6 || b.from + b.len > 24) wrong.push(`“${b.name}” is outside the day: ${at(b)}.`)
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
  checked: '',
  own: '',
}
/** A day after another, each part with its id, for whoever plans on. */
export function asLines({ days, blocks }) {
  return days
    .map(({ name }, i) => {
      const its = blocks.filter((b) => b.day === i)
      return `Day ${String(i)}, ${name}:\n${its.map((b) => `  ${b.id}: ${clock(b.from)} to ${clock(b.from + b.len)} ${b.name}${b.kind === 'thing' ? '' : ` [${b.kind}${b.by && b.by !== 'none' ? `, ${b.by}` : ''}]`}${b.place ? ` (${b.place})` : ''}${STATE[b.state] ?? ''}`).join('\n') || '  nothing'}`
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
