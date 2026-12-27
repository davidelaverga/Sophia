// Some of a kind next to each other, to choose from: places to stop on the way, restaurants, hotels, products. They are found on the web, and
// each is held against the same few questions, answered only from a page that was seen. Where a stop is, is reckoned: when they would be
// there, and how much longer the way takes with it. A place is seen on Google's own card (in the page), a thing to buy in the picture its page gives.
import { clockOf } from './now.mjs'
import { momentOf } from './travel.mjs'
import { pointOn } from './see.mjs'

const text = { type: 'string' }
const list = (items) => ({ type: 'array', items })
const one = (...values) => ({ type: 'string', enum: values })
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const WHICH = `Somebody wants to choose between several of a kind, and sees them next to each other. You write down what has to be found for that. Their latest words count, and what lies on the table and the talk explain them.
"title": what they choose, two to six words, such as "Dinner in Ancona" or "Headphones for running".
"kind": "place" for anything that is at a place on a map, such as a restaurant, a hotel, a town or a beach; "product" for something one buys; "other" for anything else.
"seeks": what is looked for, with everything they said of it: for how many, what kind, how much it may cost, when.
"where": the town or the region, with its country, for a place. Take it from the trip that lies there, if they mean that one. Empty for a product.
"names": those they named, or that were found or spoken of before, if just these are to be compared; at most four. Empty if they are still to be found.
"many": how many they want to see, 3 if they did not say, never more than 4.
"rows": three or four things that decide between such options, each in one to three words, the most telling first, such as "Price", "Kitchen", "Parking", "Battery". What they said matters to them comes first. For something that has its hour, such as a party or a concert, "Begins" is one of them. Never a rating.
"for": "stop" if it is where they stop on the way while they drive from one place to another, to eat, to rest or to look at something: "lunch an hour after we leave", "a place to stop on the way there"; "trip" if the one they choose belongs in the day away or the plan that lies there, such as where they eat that evening or an event they go to; "none" otherwise.
"ask": one short question, only where something they have not said decides which options are right at all, so that without it they would most likely be the wrong ones: who a present is for, or whether a hotel has to take the dog they spoke of. Empty if they said enough to look for some, if it is only one more thing to know, if options that differ in it can be compared, such as a price, or if such a question was asked before. Mostly it is empty. "answers": two or three short answers to it, each in at most five words as they would say it; none without a question.`

const OPTIONS = `You find real options somebody can choose between, on the web, and give back only what you have seen on a page. They are seen next to each other, so each answers the same questions, in the same order.
"name": what it is called, without its town. "town": how a map finds it: its town and its country; empty for a product.
"what": one sentence of at most 14 words on what it is.
"facts": one answer for each question, in the order of the questions, each at most 7 words and as a page says it, such as "€18 to €30" or "Seafood, local wines". An empty string where you did not see it: never guess.
"best": what it has that the others don’t have, in at most 9 words, such as "The only one with a view of the sea". Empty if nothing sets it apart.
"but": what of all they said it does not meet, in at most 10 words, such as "Begins an hour before midnight" or "Not confirmed for 31 December". Empty if it meets everything. That you did not find something they never asked for, such as a price, does not belong there.
"source": the address of the page that says it, exactly as you saw it: its own page rather than a portal.
What they said holds: an hour, a day, a price, a place. Something "after midnight" begins at 0:00 or later, and what begins at 23:00 is not it.
Take options that really differ from each other. If names are given, take just these. Search a few times and well, rather than often.`
const ON_WAY = `Somebody drives from one place to another and wants to stop on the way. The options are near where they are at that time of the drive. Never one near where they set off or where they are going, unless the drive is short. "what" says for each whether it is right on the motorway or in which town it lies. "on": "motorway" only for a service area or rest area that one drives into straight from the motorway, in the direction they drive, without taking an exit; "off" for everything else, also for an outlet, a shopping centre or a restaurant right beside an exit; "unknown" if you can't tell. If the day is given, take only what is open on that day at about that hour, as far as a page says it: never one whose page says that it is closed then, or that what is offered is for other days.`

/** Whether they would leave the motorway for it: asked for once, and kept (fixtures/live-route.ts). */
const DETOUR = {
  none: 'They want to stop on the motorway itself. Take only service areas and rest areas on it, on their side of the road. If you find fewer than asked for, give fewer, and never one that is off it.',
  short:
    'A short detour is fine: the options lie on that way or at most fifteen minutes from it. If there is a service area on the motorway at that time that is good for it, it is one of them.',
}

const its = { name: text, town: text, what: text, facts: list(text), best: text, but: text, source: text }
const OPTION = obj(its)
const STOP = obj({ ...its, on: one('motorway', 'off', 'unknown') })

/* ── The picture a page gives for a link to it ── */
const MOST = 400_000
/** Only a page out on the web: nothing on this computer or in this house is ever asked. */
export function isOut(url) {
  if (!URL.canParse(url)) return false
  const { protocol, hostname, port, username } = new URL(url)
  const isName = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/iu.test(hostname)
  return (
    /^https?:$/u.test(protocol) &&
    isName &&
    port === '' &&
    username === '' &&
    !/\.(?:local|localhost|internal|home|lan|arpa|test)$/iu.test(hostname)
  )
}
const unescaped = (is) => is.replaceAll('&amp;', '&').replaceAll('&#38;', '&').trim()
/** «og:image», which a page has so that others can show it beside a link. */
export function pictureIn(html, url) {
  const tags = html.match(/<meta\b[^>]*>/giu) ?? []
  const of = (name) =>
    tags.flatMap((tag) => {
      const is = new RegExp(`\\b(?:property|name)\\s*=\\s*["']${name}["']`, 'iu').test(tag)
      const [, , src] = /\bcontent\s*=\s*(["'])(.*?)\1/iu.exec(tag) ?? []
      return is && src ? [unescaped(src)] : []
    })[0]
  const src = of('og:image:secure_url') ?? of('og:image') ?? of('twitter:image')
  if (!src || !URL.canParse(src, url)) return ''
  const is = new URL(src, url).href
  return isOut(is) && is.startsWith('https:') && !/logo|icon|placeholder/iu.test(new URL(is).pathname) ? is : ''
}
async function headOf(r) {
  let html = ''
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    html += part
    if (html.length > MOST || html.includes('</head>')) break
  }
  return html
}
/** As the page has it; empty where it has none, or doesn't answer. */
export async function pictureOf(url, get = globalThis.fetch, signal = undefined) {
  const stop = AbortSignal.timeout(6000)
  try {
    let at = url
    for (let hop = 0; hop < 4; hop += 1) {
      if (!isOut(at)) return ''
      const r = await get(at, {
        redirect: 'manual',
        headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; SophiaLiveTest/1.0; link preview)' },
        signal: signal ? AbortSignal.any([signal, stop]) : stop,
      })
      const next = r.headers.get('location')
      if (r.status >= 300 && r.status < 400 && next) at = new URL(next, at).href
      else return r.ok && /html/u.test(r.headers.get('content-type') ?? '') ? pictureIn(await headOf(r), at) : ''
    }
  } catch (error) {
    if (signal?.aborted) throw error
  }
  return ''
}

/* ── A stop ── */
const clock = (hour) => {
  const all = Math.round(hour * 12) * 5
  return `${String(Math.floor(all / 60) % 24)}:${String(all % 60).padStart(2, '0')}`
}
const minutes = (hours) => Math.round(hours * 60)
/** «Thursday, 31 December 2026»: a restaurant is closed on some days of the week. */
const dayOf = (date) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
const townOf = (address) => address.split(',')[0].trim()
/** A meal has its hour; anything else is best about half way. */
const MEALS = [
  [/breakfast/iu, 8.5],
  [/lunch/iu, 13],
  [/dinner|supper/iu, 19.5],
]
/** So long after they set off it would be best, and never right after they leave or just before they are there. */
export function intoWay({ seeks = '', at = null, after = null, most = null, leaves, hours }) {
  const said = after ?? (most === null ? null : most * 0.85)
  if (said !== null) return Math.min(hours * 0.9, Math.max(0.1, said))
  const meal = MEALS.find(([is]) => is.test(seeks))?.[1] ?? null
  const wanted = at ?? (meal === null ? null : meal)
  const into = wanted === null ? hours * 0.45 : wanted - leaves
  return Math.min(hours * 0.8, Math.max(hours * 0.2, into))
}
/** So much longer a stop may make the way before it is more than they said: a service area on the other side of the road is as far as the next exit. */
const FAR = { none: 0.2, short: 0.35 }
/** What they said of when they want to stop is met, give or take a few minutes. */
const LATE = 0.08
const lateBy = (after, most) =>
  after === null || most === null || after <= most + LATE
    ? ''
    : `${said(after)} after you leave, and you wanted ${said(most)} at most`
/** «1 h 40». */
function said(hours) {
  const all = Math.round(hours * 12) * 5
  const [h, m] = [Math.floor(all / 60), all % 60]
  return [h > 0 && `${String(h)} h`, m > 0 && `${String(m)}${h > 0 ? '' : ' minutes'}`].filter(Boolean).join(' ')
}
/** On the motorway, and yet it takes longer: a map has it on the other side of the road. */
const ACROSS = 0.1
const across = ({ adds, on }) =>
  on === 'motorway' && adds !== null && adds > ACROSS
    ? `The map reckons ${String(minutes(adds))} minutes more: it may be on the other side`
    : ''
/** How it is said how far it is off the way. */
function detourOf({ adds, on }) {
  if (on === 'motorway' && (adds === null || adds <= ACROSS)) return 'none, on the motorway'
  if (adds === null) return ''
  return minutes(adds) < 3 ? 'under 3 minutes' : `${String(minutes(adds))} minutes`
}

export function chooser({
  shaped,
  searched,
  talk,
  model,
  travel,
  reckoned,
  seenOnly,
  get = globalThis.fetch,
  note = () => {},
  now = () => new Date(),
}) {
  /** Looked for on the web, each held against the same questions. */
  async function finds(what, { rules, content, rows, names = [], many, option = OPTION }, signal, came) {
    const { is, seen } = await searched(
      what,
      {
        rules,
        content: `${content}\n${names.length > 0 ? `Just these: ${names.join('; ')}` : `So many: ${String(many)}`}\nThe questions, in this order: ${rows.join('; ')}`,
        schema: obj({ options: list(option) }),
        tell: (told) => came({ tell: told }),
        calls: names.length > 0 ? 5 : 4,
      },
      signal,
    )
    const unseen = is.options.filter(({ source }) => seenOnly(source, seen) === '')
    if (unseen.length > 0)
      note(
        `Left out, from no page that was seen: ${unseen.map(({ name, source }) => `${name} (${source})`).join(', ')}`,
      )
    const ends = (says) => says.trim().replace(/\.$/u, '')
    return is.options.slice(0, 4).map((o) => ({
      ...o,
      best: ends(o.best),
      name: o.name.trim().slice(0, 60),
      facts: rows.map((_, i) => (o.facts[i] ?? '').trim().slice(0, 70)),
      but: ends(o.but ?? '').slice(0, 90),
      source: seenOnly(o.source, seen),
    }))
  }
  /** What a map calls it, and the picture its page gives. */
  async function looksAt(o, isPlace, signal) {
    const [at, src] = await Promise.all([
      isPlace ? travel.locates([o.name, o.town].filter(Boolean).join(', '), signal) : null,
      isPlace || o.source === '' ? '' : pictureOf(o.source, get, signal),
    ])
    return { ...o, place: at?.id ?? '', url: at?.url ?? '', picture: src }
  }
  const numbered = (all) => all.map((o, i) => ({ ...o, id: `o${String(i + 1)}` }))

  return {
    /** Some of a kind to choose from: what is looked for is understood from the talk. */
    async options({ lines, latest, memory, asked = false }, signal, came = () => {}) {
      const is = await shaped('options wanted', {
        model,
        rules: WHICH,
        content: `It is ${clockOf(now())}.\nWhat lies on the table:\n${memory || 'nothing'}\n\nThe conversation:\n${talk(lines)}\n\nTheir latest words: "${latest}"`,
        schema: obj({
          title: text,
          kind: one('place', 'product', 'other'),
          seeks: text,
          where: text,
          names: list(text),
          many: { type: 'integer' },
          rows: list(text),
          for: one('stop', 'trip', 'none'),
          ask: text,
          answers: list(text),
        }),
        most: 900,
        keep: 0.004,
        signal,
      })
      const rows = is.rows
        .map((row) => row.trim().slice(0, 24))
        .filter(Boolean)
        .slice(0, 4)
      const names = is.names.slice(0, 4)
      const told = { title: is.title, seeks: is.seeks, kind: is.kind, for: is.for, rows, options: [] }
      // Where they stop on a drive is looked for by where they are then, and that is another search; and one question may come before any.
      if (is.for === 'stop') return told
      if (is.ask.trim() !== '' && !asked && names.length === 0)
        return { ...told, ask: is.ask.trim(), answers: is.answers.slice(0, 3) }
      came({ tell: { begins: true } })
      const some = await finds(
        'options',
        {
          rules: OPTIONS,
          content: `It is ${clockOf(now())}.\nWhat they choose: ${is.title}\nWhat is looked for: ${is.seeks}${is.where ? `\nWhere: ${is.where}` : ''}`,
          rows,
          names,
          many: Math.min(4, Math.max(2, is.many)),
        },
        signal,
        came,
      )
      const all = await Promise.all(
        some.filter(({ source }) => source !== '').map((o) => looksAt(o, is.kind === 'place', signal)),
      )
      return { ...told, options: numbered(all) }
    },
    /** Where they could stop on the way, near where they are at that hour: when they would be there and how much longer it takes is reckoned. */
    async stops(
      { way, seeks, at = null, after: wanted = null, most = null, detour = 'none', date = '', leaves = null },
      signal,
      came = () => {},
    ) {
      const sets = leaves ?? 9
      const moment = date === '' ? null : momentOf(date, sets)
      const { facts, line } = await reckoned(way, moment, signal)
      const into = facts && intoWay({ seeks, at, after: wanted, most, leaves: sets, hours: facts.hours })
      const near = facts && line ? pointOn(line, into / facts.hours) : null
      const where = facts
        ? `The drive takes ${String(minutes(facts.hours))} minutes, ${String(facts.km)} km${facts.over ? `, mostly on ${facts.over}` : ''}. They leave at ${clock(sets)}, and want to stop after about ${String(minutes(into))} minutes, at about ${clock(sets + into)}: that is some ${String(Math.round((facts.km * into) / facts.hours))} km from where they set off${near ? `, near latitude ${near.lat.toFixed(2)}, longitude ${near.lng.toFixed(2)}` : ''}. Look there, and not elsewhere.${most === null ? '' : ` They want to stop ${said(most)} after they leave at the latest.`}`
        : ''
      const rows = ['What there is', 'Price', ...(date === '' ? [] : ['Open that day'])]
      const some = await finds(
        'stops',
        {
          rules: `${ON_WAY}\n${DETOUR[detour]}\n${OPTIONS}`,
          option: STOP,
          content: `The way: from ${way.from} to ${way.to}, by ${way.by}${way.without.length > 0 ? `, without ${way.without.join(' and ')}` : ''}.\n${date === '' ? '' : `The day: ${dayOf(date)}.\n`}${where}\nWhat for: ${seeks || 'a nice stop'}`,
          rows,
          // Some of them turn out to be too far from it, or on the other side.
          many: 4,
        },
        signal,
        came,
      )
      const all = await Promise.all(
        some
          .filter(({ source }) => source !== '')
          .map(async (o) => {
            const stops = [...way.stops, [o.name, o.town].filter(Boolean).join(', ')]
            const [is, through] = await Promise.all([
              looksAt(o, true, signal),
              facts && reckoned({ ...way, stops }, moment, signal),
            ])
            const its = through?.facts ?? null
            if (!its || !facts) return { ...is, after: null, adds: null }
            // Up to there: every part of the way but the last.
            const after = its.legs.slice(0, -1).reduce((sum, hours) => sum + hours, 0)
            return { ...is, after, adds: its.isRough ? null : Math.max(0, its.hours - facts.hours) }
          }),
      )
      const isFine = ({ adds, on }) =>
        (detour === 'short' || on === 'motorway') && (adds === null || adds <= FAR[detour])
      // What comes at the time they wanted is before what comes later, or what may be across the road.
      const missed = (o) => Number(lateBy(o.after, most) !== '') + Number(across(o) !== '')
      const onIt = all
        .filter(isFine)
        .toSorted((a, b) => missed(a) - missed(b))
        .slice(0, 3)
      if (onIt.length < all.length)
        note(
          `Left out, too far from the way: ${all
            .filter((o) => !onIt.includes(o))
            .map(({ name }) => name)
            .join(', ')}`,
        )
      const known = onIt.some(({ after }) => after !== null)
      const isExact = onIt.some((o) => detourOf(o) !== '')
      return {
        title: `${seeks === '' ? 'A stop' : `${seeks.charAt(0).toUpperCase()}${seeks.slice(1)}`} between ${townOf(way.from)} and ${townOf(way.to)}`,
        seeks,
        kind: 'place',
        for: 'stop',
        // So many were found that are further off the way than they said.
        further: all.length - onIt.length,
        rows: [...(known ? ['There at'] : []), ...(isExact ? ['Detour'] : []), ...rows],
        options: numbered(
          onIt.map(({ after, adds, on, facts: its, ...o }) => ({
            ...o,
            after,
            adds,
            but: lateBy(after, most) || across({ adds, on }) || o.but,
            // What sets it apart is said of it next to others.
            best: onIt.length === 1 ? '' : o.best,
            facts: [
              ...(known ? [after === null ? '' : `about ${clock(sets + after)}`] : []),
              ...(isExact ? [detourOf({ adds, on })] : []),
              ...its,
            ],
          })),
        ),
      }
    },
  }
}
