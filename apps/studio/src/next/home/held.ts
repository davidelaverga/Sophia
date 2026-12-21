// What is held before it is kept, without React so a node test holds it: "Let it go" stands for a while with its way
// back, then is kept. Leaving is not an Undo: `flush` keeps everything still held, at once, and the page calls it as it
// goes away (a reload or a closed tab runs no React cleanup, so the hook listens for the page's own leaving).

export interface HeldDeps<Timer> {
  /** Keeps one for good. Called once per id that is not taken back. */
  keep: (id: string) => void
  /** Told whenever the held ids change. */
  onChange: (held: readonly string[]) => void
  holdMs: number
  later: (fn: () => void, ms: number) => Timer
  cancel: (timer: Timer) => void
}

export interface Held {
  hold: (id: string) => void
  undo: (id: string) => void
  /** Keeps everything still held, now. */
  flush: () => void
}

export function heldFor<Timer>(deps: HeldDeps<Timer>): Held {
  const timers = new Map<string, Timer>()
  const told = () => deps.onChange([...timers.keys()])
  const settle = (id: string, kept: boolean) => {
    const timer = timers.get(id)
    if (timer === undefined) return
    deps.cancel(timer)
    timers.delete(id)
    if (kept) deps.keep(id)
    told()
  }
  return {
    hold: (id) => {
      if (timers.has(id)) return
      timers.set(
        id,
        deps.later(() => settle(id, true), deps.holdMs),
      )
      told()
    },
    undo: (id) => settle(id, false),
    flush: () => {
      // Taking one out while walking the map is safe: a Map's walk follows what is in it.
      for (const id of timers.keys()) settle(id, true)
    },
  }
}
