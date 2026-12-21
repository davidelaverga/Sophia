// What is held before it is kept, without React so a node test holds it: "Let it go" stands for a while with its way
// back, then folds away for a moment (the row closes and the list takes up the room), then is kept. Leaving is not an Undo: `flush` keeps everything still held, at once, and the page calls it as it
// goes away (a reload or a closed tab runs no React cleanup, so the hook listens for the page's own leaving).

export interface HeldDeps<Timer> {
  /** Keeps one for good. Called once per id that is not taken back. */
  keep: (id: string) => void
  /** Told whenever the held ids, or those folding away, change. */
  onChange: (held: readonly string[], going: readonly string[]) => void
  holdMs: number
  /** How long one folds away once its hold is over, before it is kept: the way back is gone by then. */
  foldMs: number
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
  const folding = new Map<string, Timer>()
  const told = () => deps.onChange([...timers.keys()], [...folding.keys()])
  const keepNow = (id: string) => {
    const timer = folding.get(id)
    if (timer === undefined) return
    deps.cancel(timer)
    folding.delete(id)
    deps.keep(id)
    told()
  }
  /** The hold is over, by its time or by leaving: with `fold` the row folds away first, without it it is kept now. */
  const settle = (id: string, kept: boolean, fold: boolean) => {
    const timer = timers.get(id)
    if (timer === undefined) return
    deps.cancel(timer)
    timers.delete(id)
    if (!kept) return told()
    folding.set(
      id,
      deps.later(() => keepNow(id), fold ? deps.foldMs : 0),
    )
    if (fold) told()
    else keepNow(id)
  }
  return {
    hold: (id) => {
      if (timers.has(id) || folding.has(id)) return
      timers.set(
        id,
        deps.later(() => settle(id, true, true), deps.holdMs),
      )
      told()
    },
    undo: (id) => settle(id, false, false),
    flush: () => {
      // Taking one out while walking the map is safe: a Map's walk follows what is in it.
      for (const id of timers.keys()) settle(id, true, false)
      for (const id of folding.keys()) keepNow(id)
    },
  }
}
