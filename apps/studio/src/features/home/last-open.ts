// When this person last had each project open, on this device (docs/plans/what-sophia-knows.md): what came since is what changed.
// Kept while they are in it and as they leave, so whatever they saw come isn't told to them again.
const KEY = 'sophia.project.last.v1.'
/** The projects kept for an account: the last ones they were in. */
const MOST = 60

type Store = Pick<Storage, 'getItem' | 'setItem'>
const store = (): Store | null => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

/** By project, in ms; one they never had open here isn't in it. */
export function lastOpen(account: string, on = store()): Readonly<Record<string, number>> {
  try {
    const read: unknown = JSON.parse(on?.getItem(KEY + account) ?? '{}')
    if (typeof read !== 'object' || read === null) return {}
    return Object.fromEntries(Object.entries(read).filter((e): e is [string, number] => typeof e[1] === 'number'))
  } catch {
    return {}
  }
}

export function openNow(account: string, projectId: string, now: number, on = store()): void {
  const all = Object.entries({ ...lastOpen(account, on), [projectId]: now })
  const last = all.toSorted(([, a], [, b]) => b - a).slice(0, MOST)
  try {
    on?.setItem(KEY + account, JSON.stringify(Object.fromEntries(last)))
  } catch {
    // Nothing is told of what changed.
  }
}
