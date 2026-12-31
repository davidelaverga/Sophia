// Who builds an approved version (VP-09, the owner's ask of 2026-12-19): the resource, its owner, what a subscription
// has left before it resets, and where the work runs. Pure, so the words and states are unit-tested. No served route
// names a Build's resource yet (BACKEND_REQUESTS.md, request 11): a fixture's answer is SIMULATED and tagged so. The
// one thing the real record does say is its transport, read here as it is written. Never a price: what is left is a
// share of the subscription's own window, as its tool reports it.
import { inTime } from '../../app/time-words.ts'

export type Place = 'cloud' | 'owner_computer' | 'vm'
/** `other`: a plan was named, and this page does not know it. */
export type Plan = 'subscription' | 'metered' | 'other'

export interface Builder {
  /** The tool as the catalog names it (`claude-code`, `codex`…) and as people say it. */
  tool: string
  name: string
  /** Null: not said. Only a subscription has a quota to show. */
  plan: Plan | null
  owner: { name: string | null; you: boolean }
  /** Percent of the window left, as reported, and when it resets; each null where the tool does not report it. */
  quota: { left: number | null; resetsAt: string | null } | null
  place: Place | null
  /** Where it runs in the source's own terms, where `place` cannot say it: the record's words, or a kind not known. */
  where: string | null
  source: 'live' | 'simulated'
}

/** `unserved`: nothing here says who builds. `unpicked`: the simulated route answers, and none is chosen yet. */
export type Who = Builder | 'unserved' | 'unpicked'

const NAMES: ReadonlyMap<string, string> = new Map([
  ['claude-code', 'Claude Code'],
  ['codex', 'Codex'],
])
const PLACES: readonly string[] = ['cloud', 'owner_computer', 'vm']
/** A whole timestamp with its zone; a bare date or a number is not a reset time. */
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u
export const UNKNOWN_PLACE = 'Somewhere this page does not know yet'

const get = (from: unknown, key: string): unknown =>
  typeof from === 'object' && from !== null && Object.hasOwn(from, key) ? Reflect.get(from, key) : undefined
const words = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 80) : null
const isPlace = (value: unknown): value is Place => typeof value === 'string' && PLACES.includes(value)

function readQuota(value: unknown): Builder['quota'] {
  if (typeof value !== 'object' || value === null) return null
  const left = get(value, 'percentLeft')
  const at = words(get(value, 'resetsAt'))
  return {
    // A share outside 0 to 100 is not a share: it is left unsaid, never pulled into range.
    left: typeof left === 'number' && left >= 0 && left <= 100 ? left : null,
    resetsAt: at !== null && STAMP.test(at) && Number.isFinite(Date.parse(at)) ? at : null,
  }
}

const readPlan = (plan: unknown): Plan | null =>
  plan === 'subscription' || plan === 'metered' ? plan : words(plan) === null ? null : 'other'

/**
 * The fixture route's answer, read leniently: anything not understood is left unsaid, never filled in. «Not picked
 * yet» is said only by an answer whose `resource` is null; any other body without a tool says nothing at all.
 */
export function readBuilder(value: unknown): Who {
  const resource = get(value, 'resource')
  if (resource === null) return 'unpicked'
  const tool = words(get(resource, 'tool'))
  if (tool === null) return 'unserved'
  const plan = readPlan(get(resource, 'plan'))
  const place = get(value, 'environment')
  return {
    tool,
    name: NAMES.get(tool) ?? words(get(resource, 'name')) ?? tool,
    plan,
    owner: { name: words(get(get(value, 'owner'), 'label')), you: get(get(value, 'owner'), 'isYou') === true },
    quota: plan === 'subscription' ? readQuota(get(value, 'quota')) : null,
    place: isPlace(place) ? place : null,
    where: isPlace(place) || words(place) === null ? null : UNKNOWN_PLACE,
    source: 'simulated',
  }
}

/**
 * What the real record says once a version is handed over: its one transport today is an owner's own Codex, by hand.
 * Which owner, on which machine, under which plan and with what quota are not in the record, and are not made up.
 */
export const fromTransport = (transport: string | undefined): Who =>
  transport === 'manual_owner_codex'
    ? {
        tool: 'codex',
        name: 'Codex',
        plan: null,
        owner: { name: null, you: false },
        quota: null,
        place: null,
        where: 'In an owner’s own checkout, by hand',
        source: 'live',
      }
    : 'unserved'

/**
 * The record wins over a simulated answer for what it says. A simulated answer naming the same tool adds what the
 * record leaves out, still tagged; one naming another tool contradicts the record and is not shown beside it.
 */
export function settleWho(asked: Who | undefined, transport: string | undefined): Who {
  const live = fromTransport(transport)
  if (asked === undefined || asked === 'unserved') return live
  if (typeof live === 'string') return asked
  return typeof asked !== 'string' && asked.tool === live.tool ? asked : live
}

export const UNPICKED = 'Build has not picked a resource yet.'
export const UNSERVED = 'Nothing here says yet which resource will build it.'
export const WHO_NAME = 'Who builds it'
const PLAN: Readonly<Record<Plan, string>> = {
  subscription: 'subscription',
  metered: 'pay as you go',
  other: 'a plan this page does not know yet',
}

export const resourceWords = (b: Builder): string => (b.plan ? `${b.name} · ${PLAN[b.plan]}` : b.name)
export const ownerWords = (b: Builder): string => (b.owner.you ? 'You' : (b.owner.name ?? 'An owner of this project'))

export function placeWords(b: Builder): string {
  if (b.place === 'cloud') return 'In the cloud'
  if (b.place === 'vm') return 'A virtual machine'
  if (b.place === null) return b.where ?? 'Not said'
  if (b.owner.you) return 'Your computer'
  return b.owner.name ? `${b.owner.name}’s computer` : 'An owner’s computer'
}

/** At or under this share of the window the handoff carries a warning. It never blocks: the choice is the person's. */
export const LOW_PERCENT = 20
export type QuotaLevel = 'ok' | 'low' | 'out' | 'unknown'

export interface QuotaView {
  level: QuotaLevel
  /** 0 to 100 for the meter; null where nothing current is reported, and no meter is drawn. */
  percent: number | null
  says: string
  /** What to know before handing over, when the quota is low or gone. */
  warning: string | null
}

/** «None» only at exactly nothing; a sliver is «under 1%», and a share is never rounded up. */
const share = (left: number): string => (left === 0 ? 'None' : left < 1 ? 'Under 1%' : `${String(Math.floor(left))}%`)

/** A window that has not reset yet: what is left of it now, and the warning a low or spent one carries. */
function current(name: string, left: number, tail: string): QuotaView {
  if (left === 0) {
    return {
      level: 'out',
      percent: 0,
      says: `None left, ${tail}`,
      warning: `${name} has nothing left in this window. A Build handed over now may wait or stop until it resets.`,
    }
  }
  const low = left <= LOW_PERCENT
  const has = `${share(left)} left`
  return {
    level: low ? 'low' : 'ok',
    percent: Math.max(1, Math.floor(left)),
    says: low ? `Low: ${has}, ${tail}` : `${has}, ${tail}`,
    warning: low ? `${name} is low: ${has.toLowerCase()}. The Build may stop partway and go on after the reset.` : null,
  }
}

const UNKNOWN = { level: 'unknown', percent: null, warning: null } as const

/** A subscription's quota in plain words: «62% left, resets in 3 h». Null for a resource that has none to show. */
export function quotaView(b: Builder, now: number): QuotaView | null {
  if (b.plan !== 'subscription') return null
  const left = b.quota?.left ?? null
  const at = b.quota?.resetsAt ?? null
  const due = at !== null && Date.parse(at) <= now
  const resets = at === null ? null : due ? 'its reset is due' : `resets ${inTime(at, now)}`
  if (left === null) return { ...UNKNOWN, says: ['Not reported', resets].filter(Boolean).join(', ') }
  // Past its reset the figure is the old window's: it is said as that, and warns of nothing.
  if (due) return { ...UNKNOWN, says: `${share(left)} was left before its reset, now due` }
  return current(b.name, left, resets ?? 'reset time not reported')
}
