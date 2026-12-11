// The engineering resources a project can use (LFE-06): each owner's enrolled native tool, its sessions, its observed
// capacity and the actions only its owner can answer. Pure, so the words and rules are unit-tested. The resource and
// action shapes are the Studio's proposal for SCM-01/02; the capacity observation follows the continuation's
// `sophia.capacity.observation.v1` schema (docs/execution/2026-10-01-unified/contracts/coordination).
import { pace, type Pace } from './pace.ts'
import { ago as agoWords, inTime } from '../../app/time-words.ts'
import { foldForSearch } from '../../app/search-fold.ts'

/** The native coding tools a resource can enroll; each shows as itself (ToolLogo). */
export type Tool = 'claude-code' | 'codex' | 'grok' | 'gemini-cli' | 'github-copilot' | 'cursor'
export const TOOL: Record<Tool, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  grok: 'Grok',
  'gemini-cli': 'Gemini CLI',
  'github-copilot': 'GitHub Copilot',
  cursor: 'Cursor',
}
/** Who makes the tool: said beside its name, never as a claim about the account behind it. */
export const VENDOR: Record<Tool, string> = {
  'claude-code': 'Anthropic',
  codex: 'OpenAI',
  grok: 'xAI',
  'gemini-cli': 'Google',
  'github-copilot': 'GitHub',
  cursor: 'Anysphere',
}

export type ControlName = 'steer' | 'hold' | 'stop' | 'permissions'
/** As the control-support matrix says it: qualified for this route, not qualified yet, or not offered by it. */
export type Support = 'supported' | 'unqualified' | 'unsupported'

/** One thing a session's tool reported doing, in its own words, and when it was observed. */
export interface Report {
  said: string
  observedAt: string
}

export interface Session {
  id: string
  /** What this session does in the project: "worker", "reviewer"… */
  role: string
  /** The model and effort the native tool reported; null when it didn't. */
  model: string | null
  effort: string | null
  /**
   * A mode the tool reports beside its effort, when it has one: Claude Code's "ultracode". Not an effort level: a
   * session can be at max effort without it. The Studio's proposal for SCM-01.
   */
  mode?: string | null
  /**
   * The levels its tool says this session can be started with, lowest first, from its native catalog; a mode beyond
   * them last (Claude Code's ultracode). Absent when the tool doesn't say: then none is offered. The Studio's proposal
   * for SCM-01, as OMNIGENT's launch sets `reasoning_effort` from the native catalog.
   */
  efforts?: string[] | null
  /**
   * A change of its configuration underway, as its runtime reports it: its attempt stopping (its work kept for the
   * next), the next starting with the level asked, or a stop it couldn't confirm (OMNIGENT's "stopping, outcome
   * unknown"), where nothing restarts. Absent when none is. The Studio's proposal for SCM-01.
   */
  change?: { level: string; phase: 'stopping' | 'starting' | 'unconfirmed' } | null
  assignment: {
    workId: string
    title: string
    state: 'recorded' | 'queued' | 'running' | 'waiting'
    /** The assignment's id, as the plan names it (`assignee_id`): two sessions on one work are told apart by it. */
    id?: string
    /**
     * Which of its assignments this is: an act names it, so one meant for the work shown never reaches work that
     * replaced it. The Studio's proposal for SCM-01/02 (LFE-06: "current assignment IDs and epochs").
     */
    epoch?: number
    /**
     * Its control as its runtime reports it, apart from any command sent from here: held or stopped; absent or null
     * when neither is reported. The Studio's proposal for SCM-02 (INC01-DES-001 r3): no service supplies it yet.
     */
    runtimeControl?: 'held' | 'stopped' | null
  } | null
  /**
   * The last thing its tool reported doing, in its own words, and when it was observed ("ran the export tests"). Never
   * its reasoning (07_STUDIO_VOICE_AND_ARTIFACTS). The Studio's proposal for SCM-02.
   */
  activity?: Report | null
  /**
   * What it reported before that, newest first, a few at most: what it did in its last minutes, without opening its
   * tool. The Studio's proposal for SCM-02, beside `activity`.
   */
  recent?: Report[] | null
}

/** A session's work as its tool reports it, said and toned as the Studio says it, in the sheet and in the plan. */
export const WORK_STATE = {
  recorded: ['muted', 'Recorded'],
  queued: ['muted', 'Queued'],
  running: ['teal', 'Working'],
  waiting: ['amber', 'Waiting'],
} as const

/**
 * A native resource as A51's member-safe catalog records it (INC01-DES-002): read only, judged at its page's observation
 * time. Its host, connection and recorded qualification are its owner's alone (`mine`, null for everyone else), and
 * none of them is online, signed in, ready or a supported control: the server's words at that time, kept as given.
 */
export interface CatalogFacts {
  state: 'active' | 'revoked' | 'needs_connection'
  /** Its page's observation (A51 `observedAt`): every state and age here was judged then, never on this clock. */
  observedAt: string
  mine: CatalogMine | null
}

/** The owner's own recorded facts (A51 `mine`): states and booleans only, as recorded. */
export interface CatalogMine {
  connection: {
    state: 'pending' | 'linked' | 'expired' | 'denied' | 'revoked' | 'rotation_unknown'
    expired: boolean
  } | null
  /** The connection's one bound or active host, as recorded; null when none is. */
  host: {
    state: 'bound' | 'active'
    helloOk: boolean
    helloConflict: boolean
    /** Null when it has no representable time. */
    lastSeenAt: string | null
    /** Seconds from its last sighting to the page's observation; null when unknown or not before it. */
    secondsSinceSeen: number | null
  } | null
  /** The operator's recorded qualification, its state the server's at the page's time: evidence, never support. */
  qualification: {
    state: 'none' | 'current' | 'expired' | 'revoked' | 'stale' | 'not_applicable'
    operations: readonly ('create' | 'input' | 'stop')[]
    qualifiedAt: string | null
    expiresAt: string | null
  }
}

export interface Resource {
  /** The enrollment: `davide-codex`, `davide-claude`, `luis-claude`. */
  id: string
  /**
   * The owner, with their account's picture when the provider gives one. `named` false: no name is known (the catalog's
   * null label), so `name` is the words for that and the avatar is neutral; `former`: no longer a member.
   */
  owner: { id: string; name: string; avatarUrl?: string | null; named?: boolean; former?: boolean }
  tool: Tool
  /** The owner's account behind it: sessions on one account share one allowance. Null where it isn't reported. */
  entitlementId: string | null
  host: { state: 'online' | 'offline' | 'unknown'; observedAt: string | null }
  /** Null where sessions aren't reported (the catalog): never an empty list, which would say there are none. */
  sessions: Session[] | null
  /** Null where its route's controls aren't reported (the catalog): none is offered, none is said unsupported. */
  controls: Record<ControlName, Support> | null
  /** What the owner keeps back from the project, in percent of a window; null when they set none. */
  reservePercent: number | null
  /**
   * What its tool's readiness is observed to be, beyond its host: absent where nothing reports it, which is everywhere
   * today. The Studio's proposal for SCM-01 (INC01-DES-001 r3, C01-R05); no service supplies it yet.
   */
  readiness?: Readiness | null
  /** Where it was read from A51's catalog: its recorded facts (INC01-DES-002); absent for every other source. */
  catalog?: CatalogFacts
}

/** One operation a connection may be used for, as its profile qualifies it (C01-R06). */
export interface OperationReadiness {
  id: string
  /** As people say it: "Repository analysis", "Code changes". */
  name: string
  state: 'qualified' | 'unqualified' | 'unsupported' | 'unknown'
}

/** A tool's readiness as observed: its sign-in and its operations, when, until when, and from where. */
export interface Readiness {
  signIn: 'signed_in' | 'signed_out' | 'expired' | 'unknown'
  operations: OperationReadiness[]
  observedAt: string
  /** Until when it holds; past it, it is said as last observed, never as current. Null: no stated limit. */
  validUntil: string | null
  /** Where it came from, in words: a collector, or "simulated fixture". */
  source: string
}

export interface QuotaWindow {
  window_id: string
  /** One continuous window: a reset starts a new epoch, even with the same id (and maybe the same or no reset time). */
  window_epoch?: string
  unit: 'percent_used' | 'credits_remaining' | 'tokens_remaining' | 'spend_percent_used'
  value: number | null
  resets_at: string | null
  scope: 'account' | 'model' | 'spend' | 'unknown'
  applicability: 'known' | 'partial' | 'unknown'
  state: 'observed' | 'unknown' | 'refresh_pending'
}

export interface QuotaObservation {
  observation_id: string
  owner_id: string
  entitlement_id: string
  resource_ids: string[]
  provider: string
  source_channel: string
  observed_at: string
  valid_until: string | null
  coverage: 'complete_for_route' | 'partial' | 'unavailable'
  windows: QuotaWindow[]
  missing_capabilities: string[]
}

export interface RequiredAction {
  id: string
  workId: string
  resourceId: string
  sessionId: string
  ownerId: string
  /** The native request, in its own words. */
  operation: string
  deadline: string | null
  state: 'open' | 'resolved' | 'denied' | 'expired' | 'superseded' | 'unknown'
  /** A safe link into the native tool, when there is one; never made up. */
  openTarget: string | null
}

/**
 * How long ago (app/time-words.ts): "just now", "4 min ago", "3 h ago", "2 days ago"; never observed when there is no
 * time. A time that isn't an instant gives nothing to say, never an age made up from it, nor "never observed" for what
 * was (r3 repair 6, UI85C4-F09): a line of facts leaves the empty fragment out.
 */
export function ago(at: string | null, now: Date): string {
  if (at === null) return 'never observed'
  return Number.isFinite(Date.parse(at)) ? agoWords(at, now.getTime()) : ''
}

/** How long ago a session's activity was observed, to the second while it is fresh: "40 s ago", then "3 min ago". */
export const observedAgo = (observed: string, now: Date): string => agoWords(observed, now.getTime(), { seconds: true })

/** How long a session's report stays live, in seconds: its ring empties over this span. */
export const LIVE_S = 120

/** How fresh an observation still is, from 1 when just made to 0 at `span` seconds old. */
export const freshness = (observed: string, now: Date, span = LIVE_S) =>
  Math.min(1, Math.max(0, 1 - (now.getTime() - Date.parse(observed)) / 1000 / span))

/** How long until, in the same words: "in 40 min", "in 2 h", "in 4 days". */
const until = (at: string, now: Date): string => inTime(at, now.getTime())

const WINDOW_NAME: Record<string, string> = {
  daily_requests: 'Daily requests',
  five_hour: '5-hour',
  seven_day: '7-day',
  seven_day_opus: '7-day, one model',
  spend_limit: 'Spend limit',
}
/** A window's name: its known one, or its id in words, its first letter upper as the known names' are. */
export const windowName = (id: string) => {
  const words = id.replaceAll('_', ' ')
  return WINDOW_NAME[id] ?? words.charAt(0).toUpperCase() + words.slice(1)
}

export interface WindowView {
  /** The window's id, as the observation gave it. */
  id: string
  name: string
  /** `expired`: the whole reading is past its `valid_until`, whatever this window said. */
  state: QuotaWindow['state'] | 'expired'
  /** The value in words: never a number the observation didn't give. */
  value: string
  reset: string | null
  percent: number | null
  /** Whether the collector could tell this window applies to this resource: only a known one can limit it. */
  applies: QuotaWindow['applicability']
}

/** Whether a reading is past the time its collector said it holds until. */
export const expired = (obs: QuotaObservation, now: Date) =>
  obs.valid_until !== null && Date.parse(obs.valid_until) <= now.getTime()

const APPLIES: Record<QuotaWindow['applicability'], string> = {
  known: '',
  partial: ' · applies in part',
  unknown: ' · may not apply here',
}

type ViewState = WindowView['state']
const NOT_A_VALUE: Partial<Record<ViewState, string>> = {
  expired: 'Expired',
  unknown: 'Unknown',
  refresh_pending: 'Refresh pending',
}

/** Expired over everything; then unknown; then a reset already due; else what the window said. */
function stateOf(w: QuotaWindow, due: boolean, stale: boolean): ViewState {
  if (stale) return 'expired'
  if (w.state === 'unknown' || w.value === null) return 'unknown'
  return due ? 'refresh_pending' : w.state
}

function valueOf(w: QuotaWindow, v: number): string {
  return {
    percent_used: `${v}% used`,
    spend_percent_used: `${v}% of the spend limit used`,
    credits_remaining: `${v} credits left`,
    tokens_remaining: `${v} tokens left`,
  }[w.unit]
}

/**
 * A window's reset as an instant, or null when it reports none or what it reports isn't one: an unknown reset, never a
 * made-up time (r3 repair 4, UI85C4-F09). The reported `resets_at` itself is kept as given.
 */
export function resetAt(w: QuotaWindow): number | null {
  if (w.resets_at === null) return null
  const at = Date.parse(w.resets_at)
  return Number.isFinite(at) ? at : null
}

/**
 * A window as it stands now: a reset already due is refresh pending, never fresh capacity; unknown stays unknown; a
 * reading past its `valid_until` is expired; a value whose applicability isn't known says so. A reset that isn't an
 * instant is said as none is: not due, and no time.
 */
export function windowView(w: QuotaWindow, now: Date, stale = false): WindowView {
  const at = resetAt(w)
  const due = at !== null && at <= now.getTime()
  const applies = w.applicability
  const state = stateOf(w, due, stale)
  const when = at === null ? null : new Date(at).toISOString()
  const reset = when === null ? null : due ? `reset was due ${ago(when, now)}` : `resets ${until(when, now)}`
  const name = windowName(w.window_id)
  const withheld = NOT_A_VALUE[state]
  if (withheld) return { id: w.window_id, name, state, value: withheld, reset, percent: null, applies }
  const v = w.value ?? 0
  const percent = w.unit === 'percent_used' || w.unit === 'spend_percent_used' ? v : null
  return { id: w.window_id, name, state, value: `${valueOf(w, v)}${APPLIES[applies]}`, reset, percent, applies }
}

const headline = (v: WindowView) => `${v.name} window: ${v.value}${v.reset ? `, ${v.reset}` : ''}`
/** A balance is a count, not a window filling up: its name and what is left. */
const balanceLine = (v: WindowView) => `${v.name}: ${v.value}${v.reset ? `, ${v.reset}` : ''}`

export interface Capacity {
  /** The capacity in one line, in words. */
  line: string
  /** The percentage window the line comes from, for a meter; null when the line isn't a percentage. */
  limiting: WindowView | null
  /** Whether the line reports something observed (a percentage or a balance), not an unknown or pending capacity. */
  known: boolean
  /** The limiting window's pace (pace.ts), when its length is known. */
  pace: Pace | null
  /** The window the line comes from (the limiting one, or a balance): the sheet doesn't list it again. */
  windowId: string | null
  /** The balance the line reports, when it is one. */
  balance?: WindowView
}

const unresolved = (line: string) => ({ line, limiting: null, known: false, windowId: null })

/**
 * What the windows known to apply say together: the most used percentage; else that a reset is pending, or that the
 * capacity is unknown, while any window is unresolved; else an observed balance, as it was reported (no percentage is
 * made of it). Windows that may not apply never shape it, not even as pending.
 */
function fromKnown(known: WindowView[]): Omit<Capacity, 'pace'> | null {
  const limiting = known
    .filter((v) => v.percent !== null)
    .reduce<WindowView | null>((most, v) => (most && (most.percent ?? 0) >= (v.percent ?? 0) ? most : v), null)
  if (limiting) return { line: headline(limiting), limiting, known: true, windowId: limiting.id }
  // A balance can't be weighed against a window that isn't resolved: the unresolved one says so first.
  if (known.some((v) => v.state === 'refresh_pending')) return unresolved('Refresh pending')
  if (known.some((v) => v.state === 'unknown')) return unresolved('Capacity unknown')
  const balance = known.find((v) => v.state === 'observed')
  return balance ? { line: balanceLine(balance), limiting: null, known: true, windowId: balance.id, balance } : null
}

/**
 * The account's capacity, from the windows known to apply. No observation, one that can't see the account, or one
 * past its `valid_until` is "Capacity unknown": never full, never empty, and an expired one says how long ago it
 * stopped holding. "No window observed" is kept for a reading with no windows at all.
 */
const none = (line: string): Capacity => ({ line, limiting: null, known: false, pace: null, windowId: null })

/** The window known to apply that runs out first at its pace, with that pace; null when none runs out. */
function firstOut(obs: QuotaObservation, views: WindowView[], now: Date): { view: WindowView; pace: Pace } | null {
  let first: { view: WindowView; pace: Pace; outIn: number } | null = null
  for (const [i, w] of obs.windows.entries()) {
    const p = pace(w, obs, now)
    const view = views[i]
    const outIn = p?.outIn ?? Infinity
    if (p && view && outIn < (first?.outIn ?? Infinity)) first = { view, pace: p, outIn }
  }
  return first
}

export function capacity(obs: QuotaObservation | undefined, now: Date): Capacity {
  if (!obs || obs.coverage === 'unavailable') return none('Capacity unknown')
  if (expired(obs, now)) return none(`Capacity unknown: the last reading expired ${ago(obs.valid_until, now)}`)
  if (obs.windows.length === 0) return none('No window observed')
  const views = obs.windows.map((w) => windowView(w, now))
  // A window that runs out first at its pace limits sooner than the fullest one: it heads the line.
  const out = firstOut(obs, views, now)
  if (out) return { line: headline(out.view), limiting: out.view, known: true, pace: out.pace, windowId: out.view.id }
  const known = fromKnown(views.filter((v) => v.applies === 'known'))
  if (!known) return none('Capacity unknown: no window is known to apply here')
  const limiting = obs.windows.find((w) => w.window_id === known.limiting?.id)
  return { ...known, pace: limiting ? pace(limiting, obs, now) : null }
}

export const capacityLine = (obs: QuotaObservation | undefined, now: Date) => capacity(obs, now).line

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/**
 * Beside the view's count: how many hosts are online, and that nothing waits. Never a capacity total. What does wait is
 * said once, by the line under the head (ResourcePanel's `Attention`: each resource, how many, on whom), so the count
 * is left out here; it stays only for a request on a resource this list doesn't hold, which that line can't say.
 */
export function summary(resources: Resource[], actions: RequiredAction[]): string {
  const online = resources.filter((r) => r.host.state === 'online').length
  const hosts = `${online} ${online === 1 ? 'host' : 'hosts'} online`
  const open = actions.filter((a) => a.state === 'open')
  if (open.length === 0) return `${hosts} · nothing waiting`
  const said = open.every((a) => resources.some((r) => r.id === a.resourceId))
  return said ? hosts : `${hosts} · ${plural(open.length, 'request')} waiting`
}

/**
 * Under the view's head, for the catalog (INC01-DES-002, UX01): what it is, and what it doesn't report, at every width.
 * It stands for the summary, so the catalog never totals hosts online or requests waiting, which it can't know.
 */
export const CATALOG_SCOPE = 'Saved coding-resource records. Live activity, usage and controls aren’t reported here.'

/** The requests' heading in a sheet: what waits on whom; one whose outcome isn't known yet; else earlier ones. */
export function requestsHeading(own: readonly RequiredAction[], owner: Resource['owner'], viewerId: string): string {
  if (own.some((a) => a.state === 'open')) return `Waiting on ${owner.id === viewerId ? 'you' : owner.name}`
  if (own.some((a) => a.state === 'unknown')) return 'Not settled yet'
  return 'Earlier requests'
}

const ACTION_STATE: Record<RequiredAction['state'], string> = {
  open: 'Waiting',
  resolved: 'Answered',
  denied: 'Denied',
  expired: 'Expired',
  superseded: 'Superseded',
  unknown: 'Outcome unknown',
}
export const actionState = (a: RequiredAction) => ACTION_STATE[a.state]

/** When a request stops waiting: "expires in 40 min", or "expired 5 min ago". */
export function expiry(deadline: string, now: Date): string {
  return Date.parse(deadline) > now.getTime() ? `expires ${until(deadline, now)}` : `expired ${ago(deadline, now)}`
}

/**
 * Who answers a required action, and where: only its owner, in the native tool. Seeing it answers nothing, and no one
 * else is told how to answer it.
 */
export function actionLine(a: RequiredAction, viewerId: string, r: Resource): string {
  const tool = TOOL[r.tool]
  if (a.state !== 'open') return a.state === 'unknown' ? `Checked in ${tool} before anything else is asked.` : ''
  if (viewerId !== a.ownerId) return `Only ${r.owner.name} can answer this, in ${tool}.`
  return `Answer it in ${tool}, session ${a.sessionId}.`
}

/** How full a window is, as its meter's colour: amber from 75 % used, red from 90 %. */
export type UsageTone = 'ok' | 'warn' | 'full'
export const WARN_AT = 75
export const FULL_AT = 90

export function usageTone(percent: number): UsageTone {
  if (percent >= FULL_AT) return 'full'
  return percent >= WARN_AT ? 'warn' : 'ok'
}

/** The resource list's filters: everything, what has a request waiting, what is online, what is the viewer's own. */
export type Filter = 'all' | 'waiting' | 'online' | 'mine'
export const FILTERS: Filter[] = ['all', 'waiting', 'online', 'mine']
export const FILTER_LABEL: Record<Filter, string> = { all: 'All', waiting: 'Waiting', online: 'Online', mine: 'Mine' }

const waitingOn = (r: Resource, actions: RequiredAction[]) =>
  actions.some((a) => a.resourceId === r.id && a.state === 'open')

export function inFilter(filter: Filter, r: Resource, actions: RequiredAction[], viewerId: string): boolean {
  if (filter === 'waiting') return waitingOn(r, actions)
  if (filter === 'online') return r.host.state === 'online'
  if (filter === 'mine') return r.owner.id === viewerId
  return true
}

/** Text to compare in a search: no case, no accents ("Mérida" finds "merida"), as every search folds (search-fold.ts). */
const fold = foldForSearch

/**
 * Whether a resource answers a search: every word must be found in its tool, maker, owner, sessions' roles and models,
 * or what they work on. Case and accents don't matter; an empty search finds everything.
 */
export function matches(r: Resource, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = fold(
    [
      TOOL[r.tool],
      VENDOR[r.tool],
      r.owner.name,
      ...(r.sessions ?? []).flatMap((s) => [s.role, s.model ?? '', s.assignment?.title ?? '']),
    ].join(' '),
  )
  return words.every((w) => haystack.includes(w))
}

/**
 * What a resource is doing, in a tile's one line: its first assignment, and how many sessions share the account. Where
 * sessions aren't reported, that: never "No assignment", which would say none is.
 */
export function activity(r: Resource): string {
  if (r.sessions === null) return 'Sessions not reported'
  const n = r.sessions.length
  const first = r.sessions.find((s) => s.assignment)?.assignment
  if (!first) return n > 1 ? `${n} sessions, none assigned` : 'No assignment'
  return n > 1 ? `${first.title} · ${n} sessions` : first.title
}

/** A resource's latest observation: its account's, which every resource on that account shares. */
export const observationOf = (observations: readonly QuotaObservation[], r: Resource) =>
  r.entitlementId === null ? undefined : observations.find((o) => o.entitlement_id === r.entitlementId)

/** The session a tile speaks for: the first one at work with a report; null when none. */
export const liveSession = (r: Resource): Session | null => r.sessions?.find((s) => s.assignment && s.activity) ?? null

/**
 * Whether a session's report is live now: its host online and the report younger than `LIVE_S`. An older one is still
 * said, still, without its ring.
 */
export const reportsLive = (r: Resource, s: Session | null, now: Date): boolean =>
  r.host.state === 'online' && Boolean(s?.activity) && freshness(s?.activity?.observedAt ?? '', now) > 0

/** Whether any of a resource's sessions reports live now. */
export const anyLive = (r: Resource, now: Date): boolean => (r.sessions ?? []).some((s) => reportsLive(r, s, now))

/** A tile's capacity, short enough for its width: the window and how full on one end, what comes on the other. */
export interface TileCapacityLine {
  /** "5-hour · 63%". */
  head: string
  /** "resets in 55 min", or "out in ~35 min" when it runs out first at its pace; null when nothing comes. */
  next: string | null
  /** Whether it runs out before it resets. */
  out: boolean
}

/**
 * The tile's short capacity, from a percentage window or a balance ("820 credits left · resets in 9 h"); null for any
 * other line, which the tile says as it is.
 */
export function tileCapacity({ limiting, pace: p, balance }: Capacity): TileCapacityLine | null {
  if (balance) return { head: balance.value, next: balance.reset, out: false }
  if (!limiting || limiting.percent === null) return null
  const head = `${limiting.name} · ${String(limiting.percent)}%`
  if (p?.runsOut) return { head, next: p.runsOut === 'now' ? 'out now' : `out in ${p.runsOut}`, out: true }
  return { head, next: limiting.reset, out: false }
}
