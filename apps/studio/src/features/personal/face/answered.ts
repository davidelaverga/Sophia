// How her answers stand for whoever isn't looking (docs/plans/personal-face-to-face.md, «What can happen»): which was the last one seen on this
// browser, and what of the talk is to be said from elsewhere: on Home, in the tab's name, beyond the page. Pure, but for the one number
// it keeps, by account.
import type { SpaceRead } from '../../../api/personal.ts'

type Spaces = Pick<SpaceRead, 'turns' | 'epoch'>
type Store = Pick<Storage, 'getItem' | 'setItem'>
const key = (account: string) => `sophia.personal.seen.${account}`

export type Stands =
  /** Asked, and not answered yet. */
  | { is: 'thinking' }
  /** Answered, and not seen: her words, for where only that person sees them. */
  | { is: 'answered'; at: string; text: string }
  | { is: 'failed' }
  | null

const lastHers = ({ turns }: Spaces) => turns.findLast((turn) => turn.author === 'sophia')

/** When, as one says it of what was missed: by its hour that day, and by its day after that. */
export function whenOf(iso: string, now: Date): string {
  const at = new Date(iso)
  if (at.toDateString() === now.toDateString())
    return `at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  return `on ${at.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`
}

/** The last of hers that was seen here; null where nothing is known, and then nothing is said to be new. */
export function seenOf(store: Store | null, account: string, epoch: number): number | null {
  try {
    const [at, seq] = (store?.getItem(key(account)) ?? '').split(':').map(Number)
    return at === epoch && seq !== undefined && Number.isFinite(seq) ? seq : null
  } catch {
    return null
  }
}
/** All there is of hers was seen, now. */
export function sees(store: Store | null, account: string, space: Spaces): void {
  const seq = lastHers(space)?.seq ?? 0
  if (seenOf(store, account, space.epoch) === seq) return
  try {
    store?.setItem(key(account), `${String(space.epoch)}:${String(seq)}`)
  } catch {
    // Nothing is kept here: nothing is said to be new.
  }
}

/** What there is to say of the talk to whoever isn't in it. */
export function standsOf(space: Spaces | undefined, seen: number | null): Stands {
  if (!space) return null
  const last = space.turns.findLast((turn) => turn.author === 'person')
  if (last?.reply === 'pending') return { is: 'thinking' }
  if (last?.reply === 'failed') return { is: 'failed' }
  const hers = lastHers(space)
  // What she says to whoever comes back answers nothing: it is there to be found, and not to be told.
  if (!hers || hers.replyTo === null || seen === null || hers.seq <= seen) return null
  return { is: 'answered', at: hers.createdAt, text: hers.text }
}

export function browserStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
