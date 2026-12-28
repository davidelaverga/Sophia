// Something Sophia makes for the project (docs/plans/made-on-the-board.md), from what was asked to the thing itself: which step it
// is at, since when, and what the person can do. Only what the records say: there is no part of the way in them, so none is said;
// that nobody knows how it went isn't that it failed; and what it takes to try again is said before it is pressed. Pure.
import type { NativeTask, NativeTaskDetail } from '@sophia/contracts'

export type Kind = 'page' | 'report' | 'prototype'

/** The four steps all of them go through. */
export const STEPS = ['brief', 'design', 'check', 'ready'] as const
export type Step = (typeof STEPS)[number]
const STEP_WORDS: Readonly<Record<Step, string>> = {
  brief: 'Brief',
  design: 'Design',
  check: 'Check',
  ready: 'Ready',
}
/** A report isn't designed, it is written: the second step is called what it is. */
export const stepWord = ({ kind }: Pick<Making, 'kind'>, step: Step): string =>
  kind === 'report' && step === 'design' ? 'Write' : STEP_WORDS[step]

/** `unknown`: no answer came, and it may be under way or done. `replaced`: a newer one is made instead. */
export type Standing = 'asked' | 'waiting' | 'making' | 'ready' | 'failed' | 'unknown' | 'stopped' | 'replaced'

/** One thing that was asked of it, in the person's own words. */
export interface Line {
  id: string
  text: string
}
/** One side of it: a page has one, a report is leafed through, and a prototype is gone through from one screen to the next. */
export interface Leaf {
  id: string
  label: string
  /** What it looks like, as far as it has come; null where nobody has told. */
  picture: string | null
  /** What it says, for whoever can't see that; null where it is opened itself, and says so there. */
  text: string | null
  /** Where it is opened, isolated, once it is ready; null for what is only read. */
  opens: string | null
}
/** A part of it: on which leaf, and where on that: left, top, width and height, each 0…1 of the leaf. */
export interface Place {
  id: string
  leaf: string
  label: string
  x: number
  y: number
  w: number
  h: number
  /** The line it answers, where it answers one. */
  line: string | null
}
/** What is pressed on one screen to come to another. */
export interface Way {
  id: string
  from: string
  to: string
  label: string
  x: number
  y: number
  w: number
  h: number
}
/** Something she read for a report; and the page of it that cites that, once that is written. */
export interface Read {
  id: string
  name: string
  leaf: string | null
}
/** A version before the one that is there. */
export interface Past {
  version: number
  leaves: readonly Leaf[]
}
/** What someone said of it, at the place they said it of: that it should be otherwise, or only that. */
export interface Note {
  id: string
  kind: 'change' | 'comment'
  place: string
  text: string
  who: string
  /** The version it was asked of; and the one that has it, once one does. */
  on: number
  done: number | null
}
/** Someone who is at it now: what they point at, as their own page says. */
export interface Hand {
  actor: string
  name: string
  place: string
}

/** What trying again takes: nothing more, someone's yes (`who`, where it is known whose), or it can't be. */
export type Again = { is: 'free' } | { is: 'needs'; what: string; who?: string } | { is: 'no' }

export interface Making {
  id: string
  kind: Kind
  title: string
  /** Who wrote what is asked. */
  by: string
  lines: readonly Line[]
  standing: Standing
  /** Where it is, or was when it ended. */
  step: Step
  /** In milliseconds of the clock: when it began, when it ended, and when the project last heard of it. */
  began: number | null
  ended: number | null
  heard: number | null
  /** Why it failed, or who stopped it. */
  reason: string | null
  again: Again
  version: number | null
  /** How large a leaf of it is, in its own pixels; its leaves, and its parts; null where nobody has told. */
  size: { w: number; h: number }
  leaves: readonly Leaf[] | null
  places: readonly Place[] | null
  ways: readonly Way[]
  reads: readonly Read[]
  /** All of the versions before, the first one first. */
  past: readonly Past[]
  notes: readonly Note[]
  hands: readonly Hand[]
  /** It is a recorded or an invented run: that is said on it. */
  simulated: boolean
  /** How long the last one took, where there was one. */
  last: number | null
  /** The version that was approved, by whom; and whether this person may, or who does. */
  approved: { version: number; by: string } | null
  may: { approve: true } | { approve: false; who: string | null }
  /** The report of the project's Knowledge that the version there is is, once it was approved. */
  kept: string | null
  /** Why what was pressed last didn't go. */
  trouble?: string | null
}

/** «8 s», «1 min 20 s», «6 min», «1 h 12 min»: what a person would say, and seconds only while they matter. */
export function lasting(ms: number): string {
  const all = Math.max(0, Math.floor(ms / 1000))
  const [h, min, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60]
  if (h > 0) return min > 0 ? `${String(h)} h ${String(min)} min` : `${String(h)} h`
  if (min === 0) return `${String(s)} s`
  return min < 5 && s > 0 ? `${String(min)} min ${String(s)} s` : `${String(min)} min`
}

/** Without a word for this long, how long ago the last one came is said. */
const SILENT = 90_000

const WHILE: Readonly<Record<Step, string>> = {
  brief: 'before it began',
  design: 'while designing it',
  check: 'while it was being checked',
  ready: 'at the end',
}
const whileAt = ({ kind, step }: Making): string =>
  kind === 'report' && step === 'design' ? 'while writing it' : WHILE[step]

/** Whether there is anything of it to look at yet. */
export const isSeen = ({ leaves }: Pick<Making, 'leaves'>): boolean => leaves?.some((l) => l.picture !== null) ?? false

/** What she is at: a report is read for, and written once it is known what goes on which page. */
export function atWhat({ kind, step, leaves }: Pick<Making, 'kind' | 'step' | 'leaves'>): string {
  if (step === 'check') return 'Being checked'
  if (kind !== 'report') return 'Sophia is designing it'
  return leaves === null ? 'Sophia is reading for it' : 'Sophia is writing it'
}
/** How much she has read, where that is told. */
const readSoFar = ({ reads, step }: Making): string | null =>
  reads.length === 0 || step !== 'design'
    ? null
    : reads.length === 1
      ? 'One thing read'
      : `${String(reads.length)} things read`

export type Tone = 'soft' | 'hers' | 'good' | 'warm'
export interface Says {
  /** How it stands, in one line. */
  is: string
  /** Under that, what else is true of it; null with nothing to add. */
  more: string | null
  tone: Tone
}

const since = (from: number | null, to: number): string | null => (from === null ? null : lasting(to - from))
const quietSince = (heard: number | null, now: number): string | null =>
  heard !== null && now - heard > SILENT ? `Last news ${lasting(now - heard)} ago` : null

/** Under way: at which step, for how long, and how long the last one took, or that there has been no news. */
function underWay(m: Making, now: number): Says {
  const { step, began, heard, last, version } = m
  const took = since(began, now)
  const is = atWhat(m)
  const before = version === null ? 'The last one' : 'The last version'
  const goesOn = step === 'check' ? 'You see it when that is done' : 'You can go elsewhere: it goes on without you'
  const lasted = last === null ? goesOn : `${before} took ${lasting(last)}`
  const more = [readSoFar(m), lasted].filter((one) => one !== null).join('. ')
  return { is: took ? `${is}, ${took}` : is, more: quietSince(heard, now) ?? more, tone: 'hers' }
}

const tookOf = ({ began, ended }: Making, now: number) => since(began, ended ?? now)
const keptOf = ({ version }: Making) => (version === null ? 'Your brief is kept' : `Version ${String(version)} is kept`)

const SAYS: Readonly<Record<Standing, (m: Making, now: number) => Says>> = {
  asked: (m) => ({ is: `What ${m.by} asked for`, more: 'Press a line to change it', tone: 'soft' }),
  waiting: (m, now) => ({ is: 'Waiting its turn', more: quietSince(m.heard, now), tone: 'hers' }),
  making: underWay,
  ready: (m, now) => {
    const took = tookOf(m, now)
    return { is: took ? `Ready. It took ${took}` : 'Ready', more: whereOf(m), tone: 'good' }
  },
  failed: (m) => ({
    is: `It stopped ${whileAt(m)}`,
    more: `${ended(m.reason ?? 'No reason was given')} ${keptOf(m)}`,
    tone: 'warm',
  }),
  unknown: ({ began }, now) => ({
    is: ['No answer yet', since(began, now)].filter(Boolean).join(', '),
    more: 'It may still be under way. A second try could be paid for twice, so it waits',
    tone: 'soft',
  }),
  stopped: (m) => ({ is: m.reason ?? 'It was stopped', more: keptOf(m), tone: 'soft' }),
  replaced: () => ({ is: 'A newer one is being made instead', more: null, tone: 'soft' }),
}
/** What is said of it at this moment. */
export const saysOf = (m: Making, now: number): Says => SAYS[m.standing](m, now)

const ended = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`)
/** Which one it is from the second on, and whether somebody approved it: that is what the project keeps. */
function whereOf({ version, approved, may }: Making): string {
  if (approved && approved.version === version) return `Approved by ${approved.by}. It is in Knowledge`
  if (approved) return `Version ${String(approved.version)} is the approved one, and is in Knowledge`
  const it = version !== null && version > 1 ? `Version ${String(version)}` : 'It'
  const how = may.approve ? 'Approve it to keep it in Knowledge' : `${may.who ?? 'Its owner'} can approve it`
  return `${it} is only on this board. ${how}`
}

/** How each step stands: behind it, where it is, still to come, or where it stopped. */
export type StepIs = 'done' | 'now' | 'next' | 'broke' | 'left'
const HERE: Partial<Record<Standing, StepIs>> = {
  ready: 'done',
  failed: 'broke',
  stopped: 'left',
  replaced: 'left',
  unknown: 'left',
}
export function stepsOf({ standing, step }: Making): readonly { step: Step; is: StepIs }[] {
  const at = STEPS.indexOf(step)
  return STEPS.map((one, i) => ({ step: one, is: i < at ? 'done' : i === at ? (HERE[standing] ?? 'now') : 'next' }))
}

/** What can be pressed, by its name; `why`: what it takes, said beside it before it is pressed. */
export type Act = 'make' | 'stop' | 'again' | 'open' | 'change' | 'compare' | 'approve' | 'tell'
export interface Press {
  act: Act
  label: string
  first: boolean
}
const STOP: readonly Press[] = [{ act: 'stop', label: 'Stop', first: false }]
/** Where it takes somebody's yes, that is asked of them in the room: it isn't a wall. */
const again = ({ again: takes }: Making): readonly Press[] => {
  if (takes.is === 'free') return [{ act: 'again', label: 'Try again', first: true }]
  if (takes.is === 'no') return []
  return [{ act: 'tell', label: takes.who ? `Ask ${takes.who} in the chat` : 'Ask in the chat', first: true }]
}
const called = (who: string | null | undefined) => (who ? `${who}, ` : '')
/** What is put in the chat's field for that: they read it, and send it or not. */
export function askFor({ title, standing, may, again: takes }: Making): string | null {
  if (standing === 'ready')
    return may.approve ? null : `${called(may.who)}“${title}” is ready on the board. Can you approve it?`
  return takes.is === 'needs'
    ? `${called(takes.who)}“${title}” stopped, and trying again needs ${takes.what}. Can you help?`
    : null
}
/** Whoever may approves the version there is; who may not asks whoever does. */
function approves({ approved, version, may }: Making): readonly Press[] {
  if (approved?.version === version) return []
  if (may.approve) return [{ act: 'approve', label: 'Approve it', first: false }]
  return may.who ? [{ act: 'tell', label: `Ask ${may.who} to approve it`, first: false }] : []
}
/** There is more of it than its picture. */
const isUsed = ({ leaves }: Making): boolean => leaves?.some((l) => l.opens !== null || l.text !== null) ?? false
/** Each is used as what it is. */
const OPENS: Readonly<Record<Kind, string>> = { page: 'Open it', report: 'Read it', prototype: 'Try it' }
const PRESSES: Partial<Record<Standing, (m: Making) => readonly Press[]>> = {
  asked: () => [{ act: 'make', label: 'Have Sophia make it', first: true }],
  waiting: () => STOP,
  making: () => STOP,
  ready: (m) => [
    { act: 'open', label: isUsed(m) ? OPENS[m.kind] : 'Zoom in', first: true },
    ...(m.places ? [{ act: 'change', label: 'Comment or change', first: false } as const] : []),
    ...approves(m),
    ...(m.past.length > 0 ? [{ act: 'compare', label: 'See what changed', first: false } as const] : []),
  ],
  failed: again,
  stopped: again,
}
/** Where nobody knows how it went there is nothing to press: it could be made, and paid for, twice. */
export const pressesOf = (m: Making): readonly Press[] => PRESSES[m.standing]?.(m) ?? []
/** What trying again takes, said before it is pressed. */
function needs({ standing, again: takes }: Making): string | null {
  if (standing !== 'failed' && standing !== 'stopped') return null
  if (takes.is === 'needs') return `Trying again needs ${takes.what}${takes.who ? ` from ${takes.who}` : ''}`
  return takes.is === 'free' ? 'Trying again needs no new approval' : 'It can’t be tried again'
}
/** What else is said of it: why what was pressed didn't go, or how it is; and what trying again takes, with why it stopped. */
export function moreOf(m: Making, now: number): string | null {
  const [more, takes] = [m.trouble ?? saysOf(m, now).more, needs(m)]
  return takes === null || more === null ? (more ?? takes) : `${ended(more)} ${takes}`
}

/** A version before this one, looked at: which it is, and what was asked of it then. */
export function pastSays({ notes }: Making, version: number): Says {
  const [asked] = notes.filter((n) => n.on === version)
  return {
    is: `Version ${String(version)}, as it was`,
    more: asked ? `Then ${asked.who} asked: “${asked.text}”` : null,
    tone: 'soft',
  }
}

/** Whether anything about it goes on by itself, so that its time is said anew. */
export const isUnderWay = ({ standing }: Pick<Making, 'standing'>): boolean =>
  standing === 'waiting' || standing === 'making' || standing === 'unknown'

// ── From the records as they are served today ───────────────────────────────────────────────────────────────────────

type Design = NonNullable<NativeTaskDetail['design']>
const CHECKED: ReadonlySet<string> = new Set([
  'reviewing',
  'reviewed',
  'review_unresolved',
  'self_review_only',
  'published',
])

const AGAIN: Readonly<Record<NonNullable<Design['retry']>['approval'], Again>> = {
  fresh: { is: 'free' },
  stale: { is: 'needs', what: 'a new spend approval from the project’s owner' },
  closed: { is: 'needs', what: 'the project’s owner to switch research on' },
}

const DESIGNS: Readonly<Record<Design['state'], Standing>> = {
  designing: 'making',
  reviewing: 'making',
  published: 'ready',
  failed: 'failed',
  cancelled: 'stopped',
  superseded: 'replaced',
}

/** How a design the project's records tell of stands (`NativeTaskDetail`): everything said of one above is in them. */
export function fromDesign(
  task: Pick<NativeTask, 'phase' | 'createdAt'>,
  design: Design,
): Pick<Making, 'standing' | 'step' | 'began' | 'reason' | 'again'> {
  const checked = design.state === 'reviewing' || design.candidates.some((c) => CHECKED.has(c.state))
  const is = task.phase === 'outcome_unknown' ? 'unknown' : DESIGNS[design.state]
  const waits = is === 'making' && (task.phase === 'queued' || task.phase === 'dispatched')
  return {
    standing: waits ? 'waiting' : is,
    step: is === 'ready' ? 'ready' : checked ? 'check' : 'design',
    began: Date.parse(task.createdAt) || null,
    reason: is === 'failed' ? (design.reason ?? null) : null,
    again: design.retry ? AGAIN[design.retry.approval] : { is: 'no' },
  }
}
