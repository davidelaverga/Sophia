// The padlock on the personal space (direction C): a privacy screen on this device, the same in every tab of it, kept
// for the account (never its address, which can change). While it is shut nothing personal is fetched or shown, and
// opening it asks the person to confirm it's them (app/reauth.ts). Only the person shuts it and opens it again; a call
// shuts nothing. A screen shared from a call hides the space as the padlock does, only while the share lasts
// (hide-while-sharing.md): `shownLock` is the two, as the places read them. One stored value is the padlock (useLock).
import type { LockedBy } from './places-view.ts'

/**
 * `asking`: this tab has just opened and the other tabs haven't had time to say whether one shares a screen
 * (screen-shared.ts). The space stays shut, but the places say nothing of why: most often no screen is shared.
 */
export type Lock = { locked: false } | { locked: true; by: LockedBy | 'asking' }

export const OPEN: Lock = { locked: false }

/** Close the side. A lock already set keeps who set it. */
export const shut = (lock: Lock, by: LockedBy): Lock => (lock.locked ? lock : { locked: true, by })

/** Who hid the space, as the places say it: nothing while the tabs are still asked (`asking`). */
export const lockedBy = (lock: Lock): LockedBy | null => (lock.locked && lock.by !== 'asking' ? lock.by : null)

/** Whether the space is shut only while the tabs are asked whether one shares a screen. */
export const asking = (lock: Lock): boolean => lock.locked && lock.by === 'asking'

export const lockKey = (account: string) => `sophia.personal.lock.v1.${account}`

/**
 * The stored value as the padlock: absent is open; "room", shut by a call before a call stopped shutting it
 * (hide-while-sharing.md), is open too, as it was never the person's; anything else ("you", and "locked" as it was
 * written before the reason was kept), shut by the person.
 */
export function storedLock(value: string | null): Lock {
  if (value === null || value === 'room') return OPEN
  return { locked: true, by: 'you' }
}

/** Whether a screen is shared from a call in this browser, or may be: the tabs are still asked (useScreenShared). */
export type Sharing = boolean | 'asking'

/** What the places show: the person's padlock, or else a screen shared from a call while it lasts (or may). */
export const shownLock = (padlock: Lock, sharing: Sharing): Lock =>
  padlock.locked || sharing === false ? padlock : { locked: true, by: sharing === 'asking' ? 'asking' : 'screen' }

type Kept = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface LockStore {
  /** The stored value now, as the raw string (the same between changes), or null for open. */
  read: () => string | null
  write: (value: string | null) => void
  /** Told after every write of this tab; the storage event tells the others. */
  subscribe: (onChange: () => void) => () => void
}

/**
 * One person's stored padlock on this device. Where the browser keeps nothing (storage that can't be read), it starts
 * shut: a personal space never shows unasked. Once a write fails, this page keeps what it last wrote.
 */
export function lockStore(key: string, storage: Kept | null): LockStore {
  let memory: string | null = 'you'
  let ownWrite = storage === null
  const listeners = new Set<() => void>()
  return {
    read: () => {
      if (ownWrite || !storage) return memory
      try {
        return storage.getItem(key)
      } catch {
        ownWrite = true
        return memory
      }
    },
    write: (value) => {
      memory = value
      try {
        if (!storage) throw new Error('No storage on this page')
        if (value === null) storage.removeItem(key)
        else storage.setItem(key, value)
        ownWrite = false
      } catch {
        ownWrite = true
      }
      for (const told of listeners) told()
    },
    subscribe: (onChange) => {
      listeners.add(onChange)
      return () => {
        listeners.delete(onChange)
      }
    },
  }
}
