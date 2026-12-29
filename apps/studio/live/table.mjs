// What lies on the table between the two of them: the text, the picture, the calendar, a trip, a route, photos, a list, each with its name
// and what it says. Which of them is meant is asked by itself, before anything happens to one, so that the calendar can be asked for while
// the trip is open. And where something is to be looked at, it is understood from what they need whether that is real or painted.

/** What each kind of thing is, as whoever decides is told it. */
const KIND = {
  text: 'the text',
  picture: 'the painted picture, or the words on it',
  week: 'their calendar, their own week with everything in it',
  trip: 'the trip, the day away: its steps, the places compared, the weather there',
  plan: 'the plan: its days, a part of it, the train, what to do there',
  route: 'the route on the map: the way there and back',
  photos: 'the real photos of a place',
  options: 'options that were found, next to each other, to choose one of them',
  answer: 'what was looked up for them, on a card with its picture and a few facts',
  weather: 'the forecast they asked for, hour by hour',
  links: 'the pages that were found, with their addresses',
  list: 'the list: an entry on it',
  mail: 'the finished card, with the mail it goes out with',
  prototype: 'the prototype, something she built that works: it can be used, run and changed',
  lesson: 'the lesson: a small model to try, with a question',
  designs: 'the painted designs of something that is to be built, to choose from',
  explanation: 'the explanation: its pages, its parts, its drawings',
  report: 'the report, with what was read for it',
  package: 'the package for a coding tool',
}
/** What it is for whoever changes, sends or takes back one of them. */
const ABOUT = { text: 'letter', picture: 'picture', week: 'plan', trip: 'plan', plan: 'plan', list: 'list' }

/** Everything there is; told only as a text, a plan and a list, these are the things. */
export function tableOf({ table, letter, picture, plan, list, open }) {
  if (table) return table
  const isOpen = (is) => open === is
  return [
    letter?.length > 0 && { id: 'letter', kind: 'text', name: '', says: '', isOpen: isOpen('letter') },
    picture && { id: 'picture', kind: 'picture', name: '', says: picture.says, isOpen: false },
    plan && {
      id: 'plan',
      kind: plan.isWeek ? 'week' : 'plan',
      name: plan.title,
      says: '',
      isOpen: isOpen('plan'),
    },
    list && { id: 'list', kind: 'list', name: list.name, says: '', isOpen: isOpen('list') },
  ].filter(Boolean)
}
const openSaid = ({ isOpen, wasOpen }) => (isOpen ? ' (open before them now)' : wasOpen ? ' (open just before)' : '')
const lineOf = ({ kind, name, says, ...is }, most = 200) =>
  `${KIND[kind] ?? kind}${name ? `, “${name}”` : ''}${openSaid(is)}${says ? `: ${says.slice(0, most)}` : ''}`
export const inWords = (table) =>
  table.length === 0
    ? ''
    : `What lies on the table between them, open or put away below:\n${table.map((one) => `- ${lineOf(one, 700)}`).join('\n')}`

/** What there is to do with things on the table, or to put there. */
export const ACTIONS = {
  show: 'They want to see, read or open something that lies on the table already, or go back to it: the text, the calendar, their week, the trip, the plan, the list, the photos, the picture, whichever is open just now.',
  beside:
    'They want two different things from the table next to each other, or want one of them put next to what is open, such as the trip and the week.',
  photos:
    'They want to see what something that really exists looks like, or be shown it: a place, the restaurant, a hotel, a town, a trail, a dish. Such as "show me some pictures of the place", "what does it look like there?", or that they want an idea of it before they go.',
  route:
    'They want to look at a way from one place to another: the route, the itinerary or the directions opened on the map, the map larger, how to get somewhere, another way without the motorway or tolls, where to stop, eat or rest on the way, or how that same way would be by car, by train or on foot. Not when the day itself is to be planned with a train or other hours.',
  compare:
    'They want to choose between several of a kind and see them: some restaurants, hotels, towns, beaches, products or ideas found and put next to each other with photos and facts, such as “show me a few places for dinner there”, “what are the options for lunch?”, “I need a new bag, what could I buy for fifty euros?” or “compare these three”. Also when they want something found that they could go to, such as a concert or an event, or want others than those that lie there, or only such as fit what they say now, such as “the expensive ones can go”. Not for one answer to one question, and not for a stop on the way, such as lunch an hour after they leave: that is the route.',
  choose:
    'They take one of the options that lie next to each other, by its name, its number or what is said of it: “the second one”, “let’s take the one by the sea”, “we stop at Area Conero Ovest”, “put that one in the plan”.',
  site: 'They want the page of something opened, or its address: a website, a link, a menu, a booking page, or the source something is from.',
  enter:
    'They want what was planned here, such as the trip, put into the calendar or their week as it is: “add it to the calendar”, “put it directly on the calendar”, “put it in my calendar”, “I confirm it, add it to my week”. Not when they tell something new for their week, or want something in it moved, nor when they mean something that was only found or spoken of and is not in the trip yet, such as an event: that goes into the plan first.',
  export:
    'They want what is planned here in another calendar than the one that lies here, and say so: on their phone or computer, in Apple or Outlook, or as a file. Not when they name Google.',
  to_google:
    'They name Google, and want what was planned here put or synced into their Google Calendar: the trip, the week, or something in it, such as the workouts. Also if what stands there already should be changed there too, or brought up to date.',
  google:
    'They want their own, real Google Calendar connected, opened, looked into or read again, or want to see here what stands in it already: “connect my Google Calendar”, “can you see my real appointments?”, “what do I have in my Google Calendar?”.',
}
export const canOf = (table, plan) => ({
  // With nothing there yet it is what they were just talking of.
  enter: Boolean(plan) || table.length === 0,
  beside: table.length > 1,
  choose: table.some(({ choices }) => choices?.length > 0),
  export: Boolean(plan),
  to_google: Boolean(plan),
})

const LOOK = {
  real: 'What something that exists really looks like: the place they would go to, a restaurant, a hotel, a town, a trail, a dish, somebody’s work. A photo tells them, and a painting would not help them.',
  painted:
    'Something made for them, that is nowhere yet: a picture for their card, letter or invitation, an idea or a scene of theirs, a present; or the painted picture that lies there is to be different.',
  neither: 'Nothing is to be looked at, or it is something that lies on the table already.',
}
const KNOWN = {
  yes: 'Yes: it is a question about one of these things, such as when, where, how long, what it costs or what the weather is, they want nothing changed, and the answer is written there.',
  no: 'No: they ask nothing, they want something changed, shown or made, or the answer is not written there and has to be looked up elsewhere, such as whether one can park at a place where no word is said of parking.',
}
const choice = (name, instructions, choices) => ({
  type: 'choice',
  name,
  instructions,
  choices: Object.entries(choices).map(([value, description]) => ({ value, description })),
})
const pairsOf = (table) =>
  table.slice(-6).flatMap((a, i, all) => all.slice(i + 1).map((b) => [`${a.id} + ${b.id}`, [a, b]]))
/** Those that are open to choose from, or else were found last. */
const choosing = (table) => {
  const some = table.filter(({ choices }) => choices?.length > 0)
  return some.find(({ isOpen }) => isOpen) ?? some.at(-1)
}
const choicesOf = (table) => choosing(table)?.choices ?? []
/** Each is told to whoever decides by its place alone: whose it is, only the table knows. */
const nth = (i) => `o${String(i + 1)}`
const optionAt = (table, value) => choicesOf(table).find((_, i) => nth(i) === value) ?? null
export const questionsOf = (table) => [
  choice('look', 'If they want to see something: what would serve them now?', LOOK),
  ...(choicesOf(table).length > 0
    ? [
        choice('option', 'Do the latest words take one of these options, that it shall be this one? Which?', {
          ...Object.fromEntries(choicesOf(table).map(({ says }, i) => [nth(i), says])),
          none: 'None: they only ask about one or speak of it, want others, want something about it to be different, or it is not clear which one.',
        }),
      ]
    : []),
  ...(table.length > 0
    ? [
        choice(
          'thing',
          'Which thing on the table do the latest words mean? The one they name or describe, even while another one is open. Where they say "it" or "this", or name none, the one that is open or was just spoken of. “Back” to something is most likely the one that was open just before, if what they call it can be that at all: an event, a place or a restaurant lies among the options until it was taken.',
          {
            ...Object.fromEntries(table.map((one) => [one.id, lineOf(one)])),
            several: 'several of these, or everything together',
            none: 'none of them: something new, something that does not lie there, or they only talk',
          },
        ),
        choice('known', 'Do they ask something that is answered by what lies on the table?', KNOWN),
      ]
    : []),
  ...(table.length > 1
    ? [
        choice('pair', 'If two things are to be next to each other: which two? "It" is the one that is open now.', {
          ...Object.fromEntries(
            pairsOf(table).map(([value, two]) => [value, two.map((one) => lineOf({ ...one, says: '' })).join(' and ')]),
          ),
          none: 'no two of them',
        }),
      ]
    : []),
]

/* ── From the likelihoods ── */
const likely = (is, value) => (is?.probabilities ?? []).find((one) => one.value === value)?.probability ?? 0
const byLikely = (is) => (is?.probabilities ?? []).toSorted((a, b) => b.probability - a.probability)
/**
 * Whether something is to be seen as it really is, or painted: by what would serve them, and not by a word they use. Close to even, what
 * really is there comes first, and that it can be painted as well is said.
 */
export function looksAt(by) {
  const some = ['photos', 'picture']
  const all = some.reduce((sum, value) => sum + likely(by.action, value), 0)
  if (all < 0.3 || !by.look) return { action: by.action, isClose: false }
  const [real, painted] = [likely(by.look, 'real'), likely(by.look, 'painted')]
  const value = real >= painted * 0.8 ? 'photos' : 'picture'
  const others = by.action.probabilities.filter((one) => !some.includes(one.value))
  const isClose = Math.abs(real - painted) < 0.35 * (real + painted)
  return { action: { ...by.action, value, probabilities: [...others, { value, probability: all }] }, isClose }
}
/** Which thing it is, which could be it as well, which two, and whether what lies there answers it. */
export function meantOf(by, table) {
  const [first, second] = byLikely(by.thing)
  const isOne = ({ value } = {}) => table.some(({ id }) => id === value)
  const isOpenNow = ({ value } = {}) => table.some(({ id, isOpen }) => id === value && isOpen)
  // To be shown what they have before them already is rarely what was meant.
  const isOther =
    byLikely(by.action)[0]?.value === 'show' && isOpenNow(first) && isOne(second) && second.probability >= 0.1
  const thing = isOther ? second.value : isOne(first) && first.probability >= 0.4 ? first.value : null
  const isOpen = !isOther && isOne(first) && isOne(second) && second.probability >= 0.3 && first.probability < 0.55
  const [pair] = byLikely(by.pair)
  const two = pairsOf(table).find(([value]) => value === pair?.value && pair.probability >= 0.4)?.[1]
  const kind = table.find(({ id }) => id === first?.value)?.kind
  return {
    thing,
    unsure: isOpen ? [first.value, second.value] : [],
    pair: two ? two.map(({ id }) => id) : null,
    known: likely(by.known, 'yes'),
    about: first?.value === 'several' ? 'all' : first?.value === 'none' ? 'none' : (ABOUT[kind] ?? null),
    aboutSure: first?.probability ?? 0,
  }
}
const NTH = ['first|1st|one|1', 'second|2nd|two|2', 'third|3rd|three|3', 'fourth|4th|four|4'].map((is) => {
  const [word, th, ...count] = is.split('|')
  return new RegExp(
    `\\b(?:${word}|${th}) (?:one|option|place|choice)\\b|\\b(?:number|option) (?:${count.join('|')})\\b`,
    'iu',
  )
})
/** They ask about it, or want another than that one. */
const NOT_TAKEN = /\?|\b(?:not|than|except|instead of|without|show|see|open|tell|photos?|pictures?|about)\b|n[’']t\b/iu
/** «The second one is good», while some lie open next to each other: which one that is needs nobody to guess. */
export function named(answers, latest, table) {
  const its = choosing(table)
  const some = NTH.flatMap((is, n) => (is.test(latest) ? [n] : []))
  const one = its?.choices[some[0]]
  if (!its?.isOpen || !one || some.length !== 1 || NOT_TAKEN.test(latest)) return answers
  const is = (name, value) => ({ name, value, probabilities: [{ value, probability: 1 }] })
  return [
    ...answers.filter(({ name }) => name !== 'option' && name !== 'action'),
    is('option', nth(some[0])),
    is('action', 'choose'),
  ]
}
/** The one they take. Said while it is clear which, it is that, whatever else it sounded like. */
const TAKES = new Set(['choose', 'replan', 'enter', 'route', 'look_up', 'talk'])
export function takes(by, table = []) {
  const [first] = byLikely(by.option)
  const heard = byLikely(by.action)[0]
  // What they took already is not taken again: then it is whatever else it sounded like.
  const meant = optionAt(table, first?.value)
  if (!first || meant?.isTaken || (first.value === 'none' && first.probability >= 0.5))
    return { option: null, isTaken: false }
  const isChosen = heard?.value === 'choose'
  const isTaken = isChosen || (TAKES.has(heard?.value) && first.probability >= 0.55)
  const isClear = isTaken && first.probability >= (isChosen ? 0.45 : 0.55)
  return { option: isClear ? (meant?.id ?? null) : null, isTaken }
}
/** One answer or several to choose from is looked for in the same way: heard as either, it is no talk, and several serve them as well. */
const FINDS = ['compare', 'look_up']
const NEAR = 0.2
export function finds(action) {
  const [several, single] = FINDS.map((one) => likely(action, one))
  if (!FINDS.includes(byLikely(action)[0]?.value) || several < 0.1 || several + single < 0.5) return action
  const value = several >= single - NEAR ? 'compare' : 'look_up'
  const rest = action.probabilities.filter((one) => !FINDS.includes(one.value))
  return { ...action, value, probabilities: [{ value, probability: several + single }, ...rest] }
}
/** What stands there goes into the calendar, or something about it is to be different: close to even, they want it in, and nothing is changed. */
export function enters(action) {
  const [is, other] = [likely(action, 'enter'), likely(action, 'replan')]
  if (byLikely(action)[0]?.value !== 'replan' || is < 0.25 || other >= 0.7) return action
  return { ...action, value: 'enter', probabilities: [{ value: 'enter', probability: is + other }] }
}
/* ── Two wishes in one breath ── */
const ALSO = {
  none: 'Only one thing, said once or in several ways, or none at all. Also when the second is a part of the first, is only a reason for it, or tells more about it, such as an hour, a place, a number or what they like.',
  look_up: 'to have something looked up or searched for that one answer settles',
  compare: 'to have some found to choose from: restaurants, places, events, products',
  weather: 'to know what the weather will be like',
  photos: 'to see photos of a place',
  route: 'to see the way on a map, or to have a place to stop on it found',
  show: 'to see something that lies on the table already',
  replan: 'to have something in the plan or in their week added, moved or taken out',
  enter: 'to have what was planned here, or found, put into their calendar',
  list: 'to have a list made or changed',
}
/** Asked by itself: whoever answers a question often wants something else in the same breath, and neither may be lost. */
export const alsoOf = (isAsked) =>
  choice(
    'also',
    isAsked
      ? 'Besides answering what she has asked, what else do they want done now, in these same latest words? Only a wish of its own, such as “I don’t know yet, but please look for a concert”.'
      : 'Do the latest words ask for two different things to be done? Which is the second of them, the one that is named later?',
    ALSO,
  )
/** What else they want, as far as it is anything: one answer or several are looked for in the same way. */
function besides(by) {
  const all = byLikely(by.also).filter(({ value }) => value !== 'none')
  const merged = all.flatMap((one) => {
    if (one.value === 'look_up' && all.some(({ value }) => value === 'compare')) return []
    if (one.value !== 'compare') return [one]
    return [{ value: 'compare', probability: likely(by.also, 'compare') + likely(by.also, 'look_up') }]
  })
  const [is] = merged.toSorted((a, b) => b.probability - a.probability)
  return { is, any: all.reduce((sum, { probability }) => sum + probability, 0) }
}
/** So sure one is that they want anything besides an answer, or besides the first thing; and which it is. */
const ANY = { answer: 0.5, wish: 0.6 }
const WHICH = 0.35
const [CLEARLY, WEAKLY] = [0.5, 0.25]
/** Which of her answers they give, by its place; said in one breath with something else, it sounds weaker, and is one all the same. */
export function answerOf(by, choices) {
  const isBreath = besides(by).any >= ANY.answer
  const [is] = byLikely(by.answer).filter(({ value }) => !isBreath || value !== 'none')
  const nth = Number(/^answer (\d+)$/u.exec(is?.value ?? '')?.[1] ?? 0)
  return nth > 0 && nth <= choices.length && is.probability >= (isBreath ? WEAKLY : CLEARLY) ? nth - 1 : null
}
/** What the first thing does already, or what it only sounds like. */
const SAME = {
  show: ['photos', 'beside', 'both', 'turn', 'close'],
  enter: ['export', 'to_google', 'google'],
  replan: ['choose', 'plan'],
}
/** The other thing they want done besides the first; where both questions heard the same, whichever comes next is the other. */
export function also(by, first, isAnswer) {
  const { is, any } = besides(by)
  if (!is || is.probability < WHICH || any < (isAnswer ? ANY.answer : ANY.wish)) return null
  if (isAnswer) return is.value
  const isSame = (value) =>
    value === first || (FINDS.includes(value) && FINDS.includes(first)) || SAME[value]?.includes(first) === true
  if (!isSame(is.value)) return first === 'talk' ? null : is.value
  // “In the calendar on my phone” sounds a little like something to be planned, and is one wish.
  const isOne = (value) => isSame(value) || value === 'none' || (first === 'export' && value === 'replan')
  const next = byLikely(by.action).find(({ value }) => !isOne(value) && value in ALSO)
  return next && next.probability >= 0.1 ? next.value : null
}
/** A card with a picture on it is one thing to who asks for it, and two to be done: asked by itself, so that nothing else is taken for it. */
export const picturedOf = () =>
  choice('pictured', 'If they want something written now, do they want a picture made for it as well?', {
    yes: 'they ask for a picture, a painting or a drawing on it or with it',
    no: 'they ask for no picture, or for nothing written; what somebody likes, or how a place is, is no wish for one',
  })
export const pictured = (by, first) => (first === 'write' && likely(by.pictured, 'yes') >= ANY.wish ? 'picture' : null)
const PLAINLY = /^\W*(?:yes|yeah|yep|sure|ok(?:ay)?|please do|go ahead|do it|of course)\b[^.?!]{0,24}[.!]?\s*$/iu
/** «Put it on the calendar» is the one that lies here: Google’s is meant only by who names it, or says a plain yes to it. */
export function hereFirst(is, latest, choices) {
  const label = is.answer === null ? '' : (choices[is.answer] ?? '')
  if (!/google/iu.test(label) || !/calendar|week/iu.test(latest)) return is
  return /google|connect/iu.test(latest) || PLAINLY.test(latest) ? is : { ...is, answer: null, action: 'enter' }
}
/** To look at something changes nothing: there it is enough that it is the likeliest, and that they don't only talk. */
const HARMLESS = new Set([...Object.keys(ACTIONS), 'turn', 'both'])
export const isEnough = ({ value, probability }, action) =>
  HARMLESS.has(value) &&
  probability >= 0.3 &&
  likely(action, 'talk') < 0.35 &&
  [...HARMLESS].reduce((sum, one) => sum + likely(action, one), 0) >= 0.5
/** What comes of it is something new on the table, and nothing that is there already is changed by it. */
const MAKES = new Set(['board', 'picture', 'list', 'compare', 'look_up', 'photos', 'route', 'weather'])
/** They clearly want something done, and it is only not clear which of some: the likeliest is done, for a talk about it is the one thing they don’t want. */
export const isAsked = ({ value, probability }, action) =>
  MAKES.has(value) && probability >= 0.35 && likely(action, 'talk') < 0.2
/** «Paint me a design for a page» is heard as a painting and as a page, each half: with a page in it, it is a page. */
const PAGE =
  /\b(?:pages?|screens?|apps?|web ?sites?|sites?|prototypes?|interfaces?|dashboards?|designs?|página|pantalla|diseño|sitio)\b/iu
export function painted(answers, latest) {
  return answers.map((one) => {
    const [board, picture] = [likely(one, 'board'), likely(one, 'picture')]
    if (one.name !== 'action' || Math.min(board, picture) < 0.1 || board + picture < 0.5) return one
    const [is, other] = PAGE.test(latest) ? ['board', 'picture'] : ['picture', 'board']
    const rest = one.probabilities.filter(({ value }) => value !== is && value !== other)
    return { ...one, value: is, probabilities: [{ value: is, probability: board + picture }, ...rest] }
  })
}
