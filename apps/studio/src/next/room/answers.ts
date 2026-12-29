// What is asked of a project and its own records say (docs/plans/sophia-in-projects.md): what waits on the person, what is held up or under way, who has
// something, what can begin, how a goal goes, what is done or new, and where something is. Only where all that is written asks for that: anything else is
// for whoever answers today. She says it in a few words, and goes to each thing: what stands on it isn't said again. Pure.
import type { View } from '../../app/route.ts'
import type { InFront } from '../../features/map/hers.ts'
import { find, type Found } from '../../features/map/find.ts'
import { behindOf, nowOf, standsSaid, type GoalNow } from '../../features/map/held-up.ts'
import { doneOf, piecesOf, type Island, type Piece, type TaskPiece } from '../../features/map/map-model.ts'

export interface Answer {
  says: string
  /** Each thing she goes to, by its key; or a goal, by its id. */
  stops: readonly string[]
  /** The section that has them. */
  view: View
}
type Known = Pick<InFront, 'islands' | 'fresh' | 'whole'>

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[’']/gu, '')
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
/** Said round what is asked, and no part of it. */
const ROUND =
  /^(?:(?:hey|hi|ok|okay|so|and|then|now|well|great|perfect|thanks|thank you|please|sophia|can you|could you|would you|tell me|do you know|i want to know|remind me) )+/u
const AFTER = /(?: (?:please|now|right now|today|here|thanks|thank you|sophia|again|in this project|in the project))+$/u
const askedIn = (text: string): string => {
  const is = plain(text).replace(ROUND, '')
  // «What is new today» is what is new; «today» by itself is nothing round it.
  return is.replace(AFTER, '') || is
}

const some = (n: number, one: string, many: string): string => (n === 1 ? one : `${String(n)} ${many}`)
const tasksOf = (islands: readonly Island[]): readonly TaskPiece[] => islands.flatMap((i) => i.tasks)
const keysOf = (pieces: readonly { key: string }[]): readonly string[] => pieces.map(({ key }) => key)
/** More of them she doesn't go through one by one. */
const MOST = 6
const byName = (title: string): string => `“${title}”`

/* ── Of all of it ── */
/** What this person holds, the one that most waits for first; and what comes of leaving it. */
function yours({ islands }: Known): Answer {
  const all = tasksOf(islands).filter((t) => t.standing === 'yours')
  const holds = new Map(all.map((t) => [t.key, behindOf(t.id, tasksOf(islands)).length]))
  const by = all.toSorted((a, b) => (holds.get(b.key) ?? 0) - (holds.get(a.key) ?? 0))
  const [first] = by
  if (!first) return { says: 'Nothing waits on you.', stops: [], view: 'work' }
  const waits = holds.get(first.key) ?? 0
  const others = some(waits, 'another task', 'other tasks')
  const start = waits > 0 && all.length > 1 ? ` This one first: ${others} can’t begin without it.` : ''
  return {
    says: `${some(all.length, 'One thing waits', 'things wait')} on you.${start}`,
    stops: keysOf(by),
    view: 'work',
  }
}
/** What was begun and nobody goes on with until someone does something. */
function held({ islands }: Known): Answer {
  const all = tasksOf(islands).filter((t) => t.standing === 'waiting' || t.standing === 'yours')
  const own = all.filter((t) => t.standing === 'yours').length
  if (all.length === 0) return { says: 'Nothing is held up.', stops: [], view: 'work' }
  const is = some(all.length, 'One thing is held up', 'things are held up')
  const byThem =
    own === 0 ? '' : own === all.length ? (own === 1 ? ', by you' : ', all by you') : `, ${String(own)} of them by you`
  return { says: `${is}${byThem}.`, stops: keysOf(all), view: 'work' }
}
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
/** Who is at something, and how many things are gone on with. */
function moving({ islands }: Known): Answer {
  const all = [...tasksOf(islands), ...islands.flatMap((i) => i.results)].filter((p) => p.standing === 'moving')
  if (all.length === 0) return { says: 'Nothing is under way.', stops: [], view: 'work' }
  const who = [...new Set(all.flatMap((p) => (p.kind === 'task' ? (p.doer ?? []) : 'Sophia')))]
  const by =
    who.length > 0 && who.length <= 4 ? `, with ${listed(who.map((one) => (one === 'Sophia' ? 'me' : one)))}` : ''
  return { says: `${some(all.length, 'One thing is', 'things are')} under way${by}.`, stops: keysOf(all), view: 'work' }
}
/** What nobody began and nothing is before. */
function next({ islands }: Known): Answer {
  const all = islands.flatMap(({ tasks }) => {
    const left = new Set(tasks.filter((t) => t.standing !== 'done').map(({ id }) => id))
    return tasks.filter((t) => t.standing === 'planned' && !t.after?.some((one) => left.has(one)))
  })
  if (all.length === 0) return { says: 'Nothing else can begin yet.', stops: [], view: 'work' }
  return { says: `${some(all.length, 'One thing', 'things')} can begin now.`, stops: keysOf(all), view: 'work' }
}
function done({ islands }: Known): Answer {
  const all = tasksOf(islands).filter((t) => t.standing === 'done')
  if (all.length === 0) return { says: 'Nothing is done yet.', stops: [], view: 'work' }
  return { says: `${some(all.length, 'One task is', 'tasks are')} done.`, stops: keysOf(all), view: 'work' }
}
/** Only Updates knows it: until it does, she goes there. */
function fresh({ islands, fresh: is }: Known): Answer {
  const all = is && islands.flatMap(piecesOf).filter((p) => is.has(p.key))
  const says = !all
    ? ''
    : all.length === 0
      ? 'Nothing new since you last looked.'
      : `${some(all.length, 'One thing is', 'things are')} new since you last looked.`
  return { says, stops: keysOf(all ?? []), view: 'updates' }
}
/** All of the goals at once: how many are held by whom, and how many go on. */
function whole({ islands }: Known): Answer {
  const goals = islands.filter((i) => i.goal !== null).map(nowOf)
  const of = (pace: string) => goals.filter((g) => g.pace === pace)
  const [own, stuck, goes, later, reached] = [of('yours'), of('held'), of('moving'), of('next'), of('reached')]
  const [only] = goals
  if (!only) return { says: 'There are no goals yet.', stops: [], view: 'goals' }
  if (goals.length === 1) return goalSaid(only.island)
  const parts = [
    own.length > 0 && some(own.length, '1 waits on you', 'wait on you'),
    stuck.length > 0 && some(stuck.length, '1 is held up', 'are held up'),
    goes.length > 0 && some(goes.length, '1 is under way', 'are under way'),
    later.length > 0 && some(later.length, '1 hasn’t begun', 'haven’t begun'),
    reached.length > 0 && some(reached.length, '1 is done', 'are done'),
  ].filter((one) => one !== false)
  return {
    says: `Of ${String(goals.length)} goals, ${listed(parts)}.`,
    stops: [...own, ...stuck, ...goes].map((g) => g.island.id),
    view: 'goals',
  }
}

/* ── Of one ── */
const sectionOf = (piece: Piece): View => (piece.kind === 'report' ? 'knowledge' : 'work')
/** What says how a goal goes now, by its name; or that nothing does. */
function tipSaid(now: GoalNow): string {
  const { tip, pace } = now
  if (!tip) return standsSaid(now)
  if (pace === 'yours') return `${byName(tip.title)} waits on you`
  if (pace === 'held') return `${byName(tip.title)} is held up. ${standsSaid(now)}`
  return `${standsSaid(now)}: ${byName(tip.title)}`
}
function goalSaid(island: Island): Answer {
  const now = nowOf(island)
  const far = island.total > 0 ? `${doneOf(island)}. ` : ''
  return { says: `${far}${tipSaid(now)}.`, stops: [now.tip?.key ?? island.id], view: 'goals' }
}
/** Who has it, or how it stands where nobody does. */
function whoHas(piece: Piece): Answer {
  const at = { stops: [piece.key], view: sectionOf(piece) }
  if (piece.kind !== 'task') return { says: piece.kind === 'report' ? 'I wrote that one.' : 'I’m on it.', ...at }
  const { doer, standing, state } = piece
  if (standing === 'yours') return { says: 'That one waits on you.', ...at }
  if (!doer) return { says: 'Nobody has it yet.', ...at }
  const name = doer === 'Sophia' ? 'I' : doer
  if (standing === 'moving') return { says: name === 'I' ? 'I’m on it.' : `${name} is on it.`, ...at }
  return { says: `${name === 'I' ? 'It’s mine' : `It’s with ${name}`}. ${state}.`, ...at }
}
function howIs(piece: Piece): Answer {
  const at = { stops: [piece.key], view: sectionOf(piece) }
  if (piece.kind !== 'task') return { says: `Here it is: ${byName(piece.title)}.`, ...at }
  const { standing, state, doer, waits } = piece
  const by = doer ? (doer === 'Sophia' ? ', with me' : `, with ${doer}`) : ''
  if (standing === 'yours') return { says: 'It waits on you.', ...at }
  return { says: standing === 'waiting' && waits ? `${state}${by}. ${waits}.` : `${state}${by}.`, ...at }
}

/** What one of the people, or Sophia, has in hand. */
function handsOf(name: string, { islands }: Known): Answer | null {
  const all = tasksOf(islands).filter(({ doer }) => {
    const is = doer === null ? '' : plain(doer)
    return is === name || is.split(' ')[0] === name
  })
  const [first] = all
  if (!first) return null
  const own = plain(first.doer ?? '') === 'sophia'
  const [is, has] = own ? ['I’m', 'I have'] : [`${first.doer ?? ''} is`, `${first.doer ?? ''} has`]
  const now = all.filter((t) => t.standing === 'moving')
  const left = all.filter((t) => t.standing !== 'done' && t.standing !== 'moving')
  if (now.length === 0 && left.length === 0) return { says: `${has} nothing left to do.`, stops: [], view: 'work' }
  const later = left.length === 0 ? '' : `, and ${some(left.length, 'one more', 'more')} after`
  if (now.length === 0)
    return { says: `${has} ${some(left.length, 'one thing', 'things')} to begin.`, stops: keysOf(left), view: 'work' }
  return {
    says: `${is} on ${some(now.length, 'this one', 'things')}${later}.`,
    stops: keysOf([...now, ...left]),
    view: 'work',
  }
}

/* ── How it is asked ── */
const ALL: readonly (readonly [RegExp, (known: Known) => Answer])[] = [
  [
    /^(?:what|whats|is there anything|anything|which (?:tasks|things|ones?)|show me what|what is|what else|how much)(?: is| are)? (?:waits?|waiting|left|pending|open)?\s?(?:on|for|needs?|with) me(?: to do)?$|^what (?:do|should|must) i (?:have to |need to )?(?:do|answer|decide)(?: next| first)?$|^(?:what are |show me )?my tasks$|^what needs (?:me|my answer|my attention)$|^where (?:do|should) i (?:start|begin)$|^what do you need from me$/u,
    yours,
  ],
  [
    /^(?:whats?|what is|which(?: \w+)? (?:is|are)|is (?:anything|something)|anything|show me whats?)(?: is| are)? (?:late|stuck|blocked|held up|holding (?:us|it|this|things) up|on hold|behind|delayed|overdue|at risk|waiting)$|^what holds (?:us|it|this|everything) up$|^(?:is|are) (?:we|anything) (?:late|behind|stuck|blocked)$|^why are we (?:stuck|late|behind)$/u,
    held,
  ],
  [
    /^(?:whats?|what is|show me whats?|which(?: \w+)? (?:is|are))(?: is)? (?:under ?way|in progress|going on|moving|active|happening|being done)$|^what (?:are we|is everyone|is everybody|is the team) (?:doing|working on|up to)$|^who(?:s| is) (?:doing|working on|on) what$|^who is working$/u,
    moving,
  ],
  [
    /^(?:whats?|what is|what comes|what can (?:we|i) (?:begin|start)|what can (?:begin|start)|what should we (?:do|start|begin))(?: next| now| after(?: that| this)?)?$|^what (?:hasnt|has not) (?:begun|started)$/u,
    next,
  ],
  [
    /^(?:whats?|what is|anything|is anything|show me whats?|what has|what)(?: is)? (?:new|changed|happened)(?: since .+| while .+)?$|^what did i miss$/u,
    fresh,
  ],
  [
    /^(?:whats?|what is|what have we|what did we|show me whats?|what has the team)(?: is| been)? (?:done|finished?|completed?|got done)(?: so far| already)?$/u,
    done,
  ],
  [
    /^how (?:are we doing|is (?:it|everything|the project|this project) (?:going|doing)|is it all going|do we stand|are things(?: going)?|are the goals(?: going| doing)?)$|^where (?:are we|do we stand)$|^(?:whats|what is) the status$|^status$|^(?:give me )?(?:a |an )?(?:overview|summary)(?: of (?:it|the project|everything))?$/u,
    whole,
  ],
]
const WHO = /^(?:who(?:s| is| has)(?: got| on| doing| working on| in charge of| responsible for)?|whose is) (.+)$/u
const HANDS = /^what(?:s| is| are| does| has) (\p{L}+) (?:doing|working on|up to|on|have(?: to do)?|got)$/u
const HOW =
  /^(?:how(?:s| is| are)|whats? the (?:status|state) of|what(?:s| is) happening with|where are we (?:with|on)) (.+?)(?: going| doing| coming along| standing| looking)?$/u
const WHERE =
  /^(?:where(?:s| is| are| can i find)|show me|find|take me to|go to|bring up|point (?:me )?to|let me see) (.+)$/u

type Meant = { goal: Island } | { pieces: readonly Piece[] }
/** How much of what was said its name has. */
function nearOf(title: string, words: string): number {
  const has = plain(title).split(' ')
  return plain(words)
    .split(' ')
    .filter((word) => has.some((one) => one.startsWith(rootOf(word)))).length
}
/** What kind of thing it is, said with its name. */
const KIND = /\b(goals?|tasks?|reports?|project)\b/gu
/** «The pricing goal» is the one that is called «Price it…»: how a word ends isn't what it says. */
const rootOf = (word: string): string => (word.length > 5 ? word.replace(/(?:ing|ies|ed|es|s|e|y)$/u, '') : word)
const rooted = (words: string): string => plain(words).split(' ').map(rootOf).join(' ')
/** What is meant: a goal, or a thing; and where more than one is called so, all of them that are together. */
function meantBy(said: string, { islands }: Known): Meant | null {
  const kind = /\b(goal|task|report)s?\b/u.exec(said)?.[1]
  const words = said.replaceAll(KIND, ' ').trim() || said
  const isKind = ({ piece }: Found) => !kind || (piece?.kind ?? 'goal') === kind
  const named = (by: string) => find(by, islands).filter(isKind)
  const all = [words, rooted(words)].map(named).find((these) => these.length > 0) ?? []
  const found = all.map((one) => ({ ...one, by: nearOf(one.title, words) }))
  const most = Math.max(0, ...found.map(({ by }) => by))
  const [first, ...others] = found.filter(({ by }) => by === most)
  if (!first || most === 0) return null
  if (!first.piece) return { goal: first.island }
  const section = sectionOf(first.piece)
  const same = others.flatMap(({ piece }) => (piece && sectionOf(piece) === section ? [piece] : []))
  return { pieces: [first.piece, ...same] }
}

const SECTIONS: readonly (readonly [RegExp, View])[] = [
  [/^(?:the |our )?(?:map|room from above)$/u, 'map'],
  [/^(?:the |our |all (?:the |our )?)?goals$/u, 'goals'],
  [/^(?:the |our |all (?:the |our )?)?(?:tasks|board|work)$/u, 'work'],
  [/^(?:the |our |all (?:the |our )?)?(?:knowledge|reports|shelves|library|research)$/u, 'knowledge'],
  [/^(?:the |our )?updates$/u, 'updates'],
  [/^(?:the |our )?(?:studio|room|meeting room|table)$/u, 'studio'],
]

type Asked = 'who' | 'how' | 'where'
/** What is said of what was meant, by how it was asked. */
function saysOf(meant: Meant, asked: Asked): Answer | null {
  if ('goal' in meant) return goalSaid(meant.goal)
  const [piece, ...others] = meant.pieces
  if (!piece) return null
  const at = { stops: keysOf(meant.pieces), view: sectionOf(piece) }
  if (others.length > 0) return { says: `There are ${String(meant.pieces.length)} like that.`, ...at }
  if (asked === 'where') return { says: 'Here it is.', ...at }
  return asked === 'who' ? whoHas(piece) : howIs(piece)
}
const ONE: readonly (readonly [RegExp, Asked])[] = [
  [WHO, 'who'],
  [HOW, 'how'],
  [WHERE, 'where'],
]
function ofOne(is: string, known: Known): Answer | null {
  const place = WHERE.exec(is)?.[1] ?? ''
  const section = SECTIONS.find(([names]) => names.test(place))?.[1]
  if (section) return { says: '', stops: [], view: section }
  const hands = HANDS.exec(is)?.[1]
  if (hands) return handsOf(hands === 'you' ? 'sophia' : hands, known)
  for (const [asks, asked] of ONE) {
    const words = asks.exec(is)?.[1]
    const meant = words === undefined ? null : meantBy(words, known)
    if (meant) return saysOf(meant, asked)
  }
  return null
}

/** `whole`: until all of it was read nobody can say that there is none, nor how many. */
export function answerTo(question: string, known: Known): Answer | null {
  if (!known.whole) return null
  // What is said before it, as thanks for the last one, is no part of it.
  const last = question
    .split(/(?<=[.?!])\s+/u)
    .filter((one) => one.trim() !== '')
    .at(-1)
  const all = [question, last ?? '']
    .map(askedIn)
    .map((is) => ALL.find(([asks]) => asks.test(is))?.[1](known) ?? ofOne(is, known))
    .find((one) => one !== null)
  return all ? { ...all, stops: all.stops.slice(0, MOST) } : null
}
