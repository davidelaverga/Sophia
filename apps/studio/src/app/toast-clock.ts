// The toast's time, which waits while the toast is pointed at or holds the focus (docs/plans/toast-holds.md): a person
// reading it, or on their way to its press, isn't raced by its eight seconds. Held, it keeps what was left; released,
// it runs that out.

export interface ToastClock {
  hold: () => void
  release: () => void
  cancel: () => void
}

/** The timers and the clock it runs on: the browser's, or a test's. */
export interface Timers<T> {
  set: (fn: () => void, ms: number) => T
  clear: (id: T) => void
  now: () => number
}

const BROWSER: Timers<ReturnType<typeof setTimeout>> = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id),
  now: () => performance.now(),
}

/** `ms` from now `done` is called, once; the time it is held doesn't count. */
export function holdable<T>(ms: number, done: () => void, timers: Timers<T>): ToastClock {
  let left = ms
  let since = timers.now()
  let state: 'running' | 'held' | 'over' = 'running'
  const end = () => {
    state = 'over'
    done()
  }
  let id = timers.set(end, left)
  return {
    hold() {
      if (state !== 'running') return
      state = 'held'
      timers.clear(id)
      left = Math.max(0, left - (timers.now() - since))
    },
    release() {
      if (state !== 'held') return
      state = 'running'
      since = timers.now()
      id = timers.set(end, left)
    },
    cancel() {
      if (state === 'running') timers.clear(id)
      state = 'over'
    },
  }
}

/** On the browser's timers. */
export const toastClock = (ms: number, done: () => void): ToastClock => holdable(ms, done, BROWSER)
