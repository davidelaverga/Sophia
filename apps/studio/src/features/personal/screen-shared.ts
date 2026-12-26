// Which tabs of this browser share a screen from a call (hide-while-sharing.md): while one does, the personal space is
// hidden in every tab, since that screen may show it. Each tab says on one BroadcastChannel when its call's screen share
// goes on or off, and off as the page goes away. A tab that opens asks who shares, and so does one that comes back into
// sight; the page asks as it starts (`start`), so the answer is in before anything personal shows. While it shares, a
// tab holds a Web Lock that the browser releases if the page goes away without a word, and the locks held are the
// browser's own answer: a tab that opens reads them at once, and a tab that holds one shares, heard of or not (a tab too
// busy to answer still captures its screen). Where the browser keeps no locks, a tab that opens counts as shared until
// its first question had ANSWER_MS to be answered, since the answers come later than its first read (Codex P1 on #631).
// A share heard of is let go only when its tab says it stopped or its lock is gone (Codex P1s on #631); where the
// browser can't tell, it is kept. A read of the locks shows them as they were when it was asked, so it never overrules
// what a tab said since its question: a share said meanwhile is kept, a stop said meanwhile stands (Codex P1 and P2 on
// #631). Without a BroadcastChannel only this tab's share is known.

const CHANNEL = 'sophia.screen.v1'

/** How long the tabs have to answer «who shares?» before the locks held are read (and a new tab's space may show). */
export const ANSWER_MS = 400

/** As much of a BroadcastChannel as this reads. A BroadcastChannel takes no target origin: it reaches this origin. */
export interface ScreenChannel {
  postMessage: (message: unknown) => void
  addEventListener: (type: 'message', listener: (e: { data: unknown }) => void) => void
}

export interface ScreenEnv {
  /** This tab's own name on the channel. */
  id: string
  open: () => ScreenChannel | null
  /** The page goes away. */
  onLeave: (fn: () => void) => void
  /** The page comes back into sight, or back from the back-forward cache. */
  onBack: (fn: () => void) => void
  later: (fn: () => void, ms: number) => void
  /** This tab holds its share's lock (`on`), or lets it go; the browser lets it go too if the page dies. */
  hold: (on: boolean) => void
  /** The tabs that hold a share's lock now, this one aside: null when the browser can't tell. */
  holders: (answer: (tabs: ReadonlySet<string> | null) => void) => void
}

interface Said {
  tab: string
  sharing: boolean
}

const isSaid = (data: unknown): data is Said =>
  typeof data === 'object' &&
  data !== null &&
  'tab' in data &&
  typeof data.tab === 'string' &&
  'sharing' in data &&
  typeof data.sharing === 'boolean'

const isAsked = (data: unknown): boolean =>
  typeof data === 'object' && data !== null && 'ask' in data && data.ask === true

/** A message to the other tabs; a BroadcastChannel takes no target origin. */
// oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel.postMessage has no origin
const post = (ch: ScreenChannel, message: Said | { ask: true }) => ch.postMessage(message)

/** What one tab knows: its own share, the other tabs that share, and when each of them last spoke. */
interface Known {
  others: Set<string>
  mine: boolean
  /** How many words from other tabs were heard so far. */
  heard: number
  /** When each tab last said whether it shares, by the count of words heard then. */
  spoke: Map<string, number>
  /** How many times this tab asked «who shares?»: a round that is no longer the latest leaves the locks to the later. */
  asks: number
  /** The first «who shares?» is still waiting for answers: a share may run that this tab hasn't heard of yet. */
  asking: boolean
  told: () => void
}

/** A word from another tab: a question this tab answers when it shares, or a tab's share on or off. */
function hear(known: Known, me: string, ch: ScreenChannel, data: unknown) {
  if (isAsked(data)) {
    if (known.mine) post(ch, { tab: me, sharing: true })
    return
  }
  if (!isSaid(data)) return
  known.heard += 1
  known.spoke.set(data.tab, known.heard)
  const had = known.others.has(data.tab)
  if (data.sharing) known.others.add(data.tab)
  else known.others.delete(data.tab)
  if (had !== data.sharing) known.told()
}

/**
 * The locks held say who shares, heard of or not; a silent tab is gone only once its lock is. A tab that spoke since
 * the question (`since`, the words heard as it was asked) is taken at its word: the read may be older than it. Until
 * the locks are read, a first question still counts as asking, so nothing shows in between.
 */
function settle(known: Known, since: number, holding: ReadonlySet<string> | null) {
  const spokeSince = (tab: string) => (known.spoke.get(tab) ?? 0) > since
  let changed = known.asking
  known.asking = false
  for (const tab of known.others) {
    if (spokeSince(tab) || !holding || holding.has(tab)) continue
    known.others.delete(tab)
    changed = true
  }
  for (const tab of holding ?? []) {
    if (known.others.has(tab) || spokeSince(tab)) continue
    known.others.add(tab)
    changed = true
  }
  if (changed) known.told()
}

/**
 * Ask who shares (saying so first when this tab does). A first question reads the locks at once, where the browser keeps
 * them: each tab that shares holds its own, so the answer needn't wait for words. Once the time to answer is up, the
 * locks held are read again.
 */
function ask(known: Known, env: ScreenEnv, ch: ScreenChannel) {
  known.asks += 1
  const round = known.asks
  const since = known.heard
  if (known.mine) post(ch, { tab: env.id, sharing: true })
  post(ch, { ask: true })
  if (known.asking) {
    env.holders((holding) => {
      if (holding && known.asking) settle(known, since, holding)
    })
  }
  env.later(() => {
    if (known.asks !== round) return // a later ask waits for its own answers
    env.holders((holding) => settle(known, since, holding))
  }, ANSWER_MS)
}

/** One tab's view: whether it shares a screen, and which other tabs of this browser do. */
export function screenTabs(env: ScreenEnv) {
  const listeners = new Set<() => void>()
  const known: Known = {
    others: new Set(),
    mine: false,
    heard: 0,
    spoke: new Map(),
    asks: 0,
    asking: false,
    told: () => listeners.forEach((fn) => fn()),
  }
  let channel: ScreenChannel | null | undefined
  const state = (): 'shared' | 'asking' | 'none' => {
    opened()
    if (known.mine || known.others.size > 0) return 'shared'
    return known.asking ? 'asking' : 'none'
  }
  const opened = (): ScreenChannel | null => {
    if (channel !== undefined) return channel
    const ch = env.open()
    channel = ch
    if (!ch) return null
    ch.addEventListener('message', (e) => hear(known, env.id, ch, e.data))
    env.onLeave(() => {
      if (!known.mine) return
      post(ch, { tab: env.id, sharing: false })
      env.hold(false)
    })
    env.onBack(() => {
      if (known.mine) env.hold(true)
      ask(known, env, ch)
    })
    known.asking = true
    ask(known, env, ch)
    return ch
  }
  return {
    /** Asks now, ahead of the first read: the page calls it as it starts, so the answer is in before Home shows. */
    start: (): void => {
      opened()
    },
    /** This tab's call shares a screen (`on`), or stopped: said to the other tabs when it changes. */
    share: (on: boolean): void => {
      const ch = opened()
      if (known.mine === on) return
      known.mine = on
      env.hold(on)
      if (ch) post(ch, { tab: env.id, sharing: on })
      known.told()
    },
    /** Whether a tab of this browser, this one included, shares a screen, or may: the first answers aren't in yet. */
    shared: (): boolean => state() !== 'none',
    /** The same, with «may» apart: `asking` while the first answers aren't in and no share is heard of. */
    state,
    subscribe: (fn: () => void): (() => void) => {
      opened()
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
  }
}

export type ScreenTabs = ReturnType<typeof screenTabs>

/** A tab's share lock, by the tab's name on the channel. */
const LOCK = `${CHANNEL}.`
const lockOf = (tab: string) => `${LOCK}${tab}`

/** The Web Locks of this browser, where the page may use them (a secure context), as draft.ts reads them. */
const webLocks = (): LockManager | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks)

/** Holds the Web Lock `name` while asked to: a request in flight that is no longer wanted lets it go as it comes. */
function lockWhile(name: string): (on: boolean) => void {
  let wanted = false
  let running = false
  let release: (() => void) | null = null
  const take = (locks: LockManager) => {
    running = true
    const held = () =>
      wanted
        ? new Promise<void>((done) => {
            release = done
          })
        : undefined
    void locks.request(name, held).finally(() => {
      running = false
      release = null
      if (wanted) take(locks)
    })
  }
  return (on) => {
    wanted = on
    if (!on) release?.()
    const locks = webLocks()
    if (on && !running && locks) take(locks)
  }
}

const TAB = crypto.randomUUID()

/** This browser's tabs: a BroadcastChannel where there is one, and Web Locks to know a silent tab is gone. */
export const browserScreens = screenTabs({
  id: TAB,
  open: () => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)),
  onLeave: (fn) => window.addEventListener('pagehide', fn),
  onBack: (fn) => {
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) fn()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') fn()
    })
  },
  later: (fn, ms) => {
    setTimeout(fn, ms)
  },
  hold: lockWhile(lockOf(TAB)),
  holders: (answer) => {
    const locks = webLocks()
    if (!locks) return answer(null)
    const tabs = (names: (string | undefined)[]) =>
      new Set(names.flatMap((name) => (name?.startsWith(LOCK) ? [name.slice(LOCK.length)] : [])))
    locks.query().then(
      ({ held = [] }) => answer(new Set([...tabs(held.map((lock) => lock.name))].filter((tab) => tab !== TAB))),
      () => answer(null),
    )
  },
})
