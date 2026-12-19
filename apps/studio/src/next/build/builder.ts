// Who builds an approved version (VP-09, the owner's ask of 2026-12-19): the resource, its owner, what a subscription
// has left before it resets, and where the work runs. Pure, so the words and states are unit-tested. No served route
// names a Build's resource yet (BACKEND_REQUESTS.md, request 11): a fixture's answer is SIMULATED and tagged so. The
// one thing the real record does say is its transport, read here as it is written. Never a price: what is left is a
// share of the subscription's own window, as its tool reports it.
import { inTime } from '../../app/time-words.ts'

export type Place = 'cloud' | 'owner_computer' | 'vm'
export type Plan = 'subscription' | 'metered'

export interface Builder {
  /** The tool as the catalog names it (`claude-code`, `codex`…) and as people say it. */
  tool: string
  name: string
  /** Null: not said. Only a subscription has a quota to show. */
  plan: Plan | null
  owner: { name: string | null; you: boolean }
  /** Percent of the window left and when it resets; each null where the tool does not report it. */
  quota: { left: number | null; resetsAt: string | null } | null
  place: Place | null
  source: 'live' | 'simulated'
}

/** `unserved`: nothing here says who builds. `unpicked`: Build answers, and has not chosen yet. */
export type Who = Builder | 'unserved' | 'unpicked'

const NAMES: Readonly<Record<string, string>> = { 'claude-code': 'Claude Code', codex: 'Codex' }
const PLACES: readonly string[] = ['cloud', 'owner_computer', 'vm']

const get = (from: unknown, key: string): unknown =>
  typeof from === 'object' && from !== null ? Reflect.get(from, key) : undefined
const words = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 80) : null
const isPlace = (value: unknown): value is Place => typeof value === 'string' && PLACES.includes(value)

function readQuota(value: unknown): Builder['quota'] {
  if (typeof value !== 'object' || value === null) return null
  const left = get(value, 'percentLeft')
  const at = words(get(value, 'resetsAt'))
  return {
    left: typeof left === 'number' && Number.isFinite(left) ? Math.min(100, Math.max(0, Math.round(left))) : null,
    resetsAt: at !== null && Number.isFinite(Date.parse(at)) ? at : null,
  }
}

/** The fixture route's answer, read leniently: anything not understood is left unsaid, never filled in. */
export function readBuilder(value: unknown): Who {
  const resource = get(value, 'resource')
  const tool = words(get(resource, 'tool'))
  if (tool === null) return 'unpicked'
  const plan = get(resource, 'plan')
  const place = get(value, 'environment')
  const subscription = plan === 'subscription'
  return {
    tool,
    name: NAMES[tool] ?? words(get(resource, 'name')) ?? tool,
    plan: subscription || plan === 'metered' ? plan : null,
    owner: { name: words(get(get(value, 'owner'), 'label')), you: get(get(value, 'owner'), 'isYou') === true },
    quota: subscription ? readQuota(get(value, 'quota')) : null,
    place: isPlace(place) ? place : null,
    source: 'simulated',
  }
}

/**
 * What the real record says once a version is handed over: its one transport today is an owner's own Codex, by hand,
 * in their signed-in checkout. Its owner's name, plan and quota are not in the record, and are not made up.
 */
export const fromTransport = (transport: string | undefined): Who =>
  transport === 'manual_owner_codex'
    ? {
        tool: 'codex',
        name: 'Codex',
        plan: null,
        owner: { name: null, you: false },
        quota: null,
        place: 'owner_computer',
        source: 'live',
      }
    : 'unserved'

export const UNPICKED = 'Build has not picked a resource yet.'
export const UNSERVED = 'Nothing here says yet which resource will build it.'
export const WHO_NAME = 'Who builds it'
const PLAN: Readonly<Record<Plan, string>> = { subscription: 'subscription', metered: 'pay as you go' }

export const resourceWords = (b: Builder): string => (b.plan ? `${b.name} · ${PLAN[b.plan]}` : b.name)
export const ownerWords = (b: Builder): string => (b.owner.you ? 'You' : (b.owner.name ?? 'An owner of this project'))

export function placeWords(b: Builder): string {
  if (b.place === 'cloud') return 'In the cloud'
  if (b.place === 'vm') return 'A virtual machine'
  if (b.place === null) return 'Not said'
  if (b.owner.you) return 'Your computer'
  return b.owner.name ? `${b.owner.name}’s computer` : 'An owner’s computer'
}

/** At or under this share of the window the handoff carries a warning. It never blocks: the choice is the person's. */
export const LOW_PERCENT = 20
export type QuotaLevel = 'ok' | 'low' | 'out' | 'unknown'

export interface QuotaView {
  level: QuotaLevel
  /** 0 to 100 for the meter; null where nothing is reported, and no meter is drawn. */
  percent: number | null
  says: string
  /** What to know before handing over, when the quota is low or gone. */
  warning: string | null
}

const reset = (at: string | null, now: number): string | null =>
  at === null ? null : Date.parse(at) <= now ? 'its reset is due' : `resets ${inTime(at, now)}`

/** A subscription's quota in plain words: «62% left, resets in 3 h». Null for a resource that has none to show. */
export function quotaView(b: Builder, now: number): QuotaView | null {
  if (b.plan !== 'subscription') return null
  const left = b.quota?.left ?? null
  const due = reset(b.quota?.resetsAt ?? null, now)
  if (left === null) {
    const says = due ? `Not reported, ${due}` : 'Not reported'
    return { level: 'unknown', percent: null, says, warning: null }
  }
  const tail = due ?? 'reset time not reported'
  if (left === 0) {
    return {
      level: 'out',
      percent: 0,
      says: `None left, ${tail}`,
      warning: `${b.name} has nothing left in this window. A Build handed over now may wait or stop until it resets.`,
    }
  }
  const low = left <= LOW_PERCENT
  return {
    level: low ? 'low' : 'ok',
    percent: left,
    says: `${String(left)}% left, ${tail}`,
    warning: low
      ? `${b.name} is low: ${String(left)}% left. The Build may stop partway and go on after the reset.`
      : null,
  }
}
