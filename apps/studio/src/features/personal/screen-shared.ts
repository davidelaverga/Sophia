// Which tabs of this browser share a screen from a call (hide-while-sharing.md): while one does, the personal space is
// hidden in every tab, since that screen may show it. Each tab says on one BroadcastChannel when its call's screen share
// goes on or off, and off as the page goes away. A tab that opens asks who shares, and so does one that comes back into
// sight; a tab that doesn't answer within ANSWER_MS is dropped (it went away without a word). Until then it still counts,
// so the space never shows for a moment while a share runs. A tab that opens counts as shared until its first question
// had that time to be answered: the answers come later than its first read (Codex P1 on #631). Without a
// BroadcastChannel only this tab's share is known.

const CHANNEL = 'sophia.screen.v1'

/** How long the tabs have to answer «who shares?» before one that said it shares is taken to be gone. */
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

/** What one tab knows: its own share, the other tabs that share, and the answers to its latest «who shares?». */
interface Known {
  others: Set<string>
  mine: boolean
  /** The tabs that answered the latest «who shares?», while it waits for answers. */
  answered: Set<string> | null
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
  known.answered?.add(data.tab)
  const had = known.others.has(data.tab)
  if (data.sharing) known.others.add(data.tab)
  else known.others.delete(data.tab)
  if (had !== data.sharing) known.told()
}

/** Ask who shares (saying so first when this tab does); a sharing tab that doesn't answer in time is dropped. */
function ask(known: Known, env: ScreenEnv, ch: ScreenChannel) {
  const round = new Set<string>()
  known.answered = round
  if (known.mine) post(ch, { tab: env.id, sharing: true })
  post(ch, { ask: true })
  env.later(() => {
    if (known.answered !== round) return // a later ask waits for its own answers
    known.answered = null
    const asked = known.asking
    known.asking = false
    const gone = [...known.others].filter((tab) => !round.has(tab))
    for (const tab of gone) known.others.delete(tab)
    if (gone.length > 0 || asked) known.told()
  }, ANSWER_MS)
}

/** One tab's view: whether it shares a screen, and which other tabs of this browser do. */
export function screenTabs(env: ScreenEnv) {
  const listeners = new Set<() => void>()
  const known: Known = {
    others: new Set(),
    mine: false,
    answered: null,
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
      if (known.mine) post(ch, { tab: env.id, sharing: false })
    })
    env.onBack(() => ask(known, env, ch))
    known.asking = true
    ask(known, env, ch)
    return ch
  }
  return {
    /** This tab's call shares a screen (`on`), or stopped: said to the other tabs when it changes. */
    share: (on: boolean): void => {
      const ch = opened()
      if (known.mine === on) return
      known.mine = on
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

/** This browser's tabs: a BroadcastChannel where there is one. */
export const browserScreens = screenTabs({
  id: crypto.randomUUID(),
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
})
