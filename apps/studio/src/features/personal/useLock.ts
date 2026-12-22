// The padlock for the signed-in person (lock.ts): one stored value per device, and every tab shows what it says. Only
// the person shuts it, and only they open it again, after confirming it's them. A call shuts nothing: a screen it shares
// hides the space while it lasts (useScreenShared, hide-while-sharing.md).
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { orLate } from '../../app/deadline.ts'
import { unlockAfterRedirect } from '../../app/reauth.ts'
import { lockKey, lockStore, storedLock, type Lock, type Sharing } from './lock.ts'
import { browserScreens, type ScreenTabs } from './screen-shared.ts'

/** The browser's storage, or null where even asking for it throws (the padlock then starts shut: lockStore). */
function deviceStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * `account`: whose padlock (accountOf). Also returns the padlock as stored this moment, for work that ends later (a
 * copy): a lock written anywhere counts at once, before this page draws it. Only the person's padlock is written.
 */
export function useLock(account: string): readonly [Lock, (next: Lock) => void, () => boolean] {
  const key = lockKey(account)
  const store = useMemo(() => lockStore(key, deviceStorage()), [key])
  // Read again on this tab's own writes, on another tab's (the storage event; a null key is storage cleared), and when
  // the tab comes back from the background or the back-forward cache, where an event may have been missed.
  const subscribe = useCallback(
    (onChange: () => void) => {
      const onStorage = (e: StorageEvent) => {
        if (e.key === key || e.key === null) onChange()
      }
      const off = store.subscribe(onChange)
      window.addEventListener('storage', onStorage)
      window.addEventListener('pageshow', onChange)
      document.addEventListener('visibilitychange', onChange)
      return () => {
        off()
        window.removeEventListener('storage', onStorage)
        window.removeEventListener('pageshow', onChange)
        document.removeEventListener('visibilitychange', onChange)
      }
    },
    [key, store],
  )
  const stored = useSyncExternalStore(subscribe, store.read)
  const set = useCallback((next: Lock) => store.write(next.locked ? 'you' : null), [store])
  const lockedNow = useCallback(() => storedLock(store.read()).locked, [store])
  return [storedLock(stored), set, lockedNow] as const
}

/**
 * Whether a screen is shared from a call in this browser (screen-shared.ts): this tab's (`own`, said to the others while
 * it lasts) or another tab's. This tab's own share counts from the render that has it.
 */
export function useScreenShared(own: boolean, screens: ScreenTabs = browserScreens): Sharing {
  useEffect(() => screens.share(own), [own, screens])
  useEffect(() => () => screens.share(false), [screens])
  const anyTab = useSyncExternalStore(screens.subscribe, screens.state)
  if (own || anyTab === 'shared') return true
  return anyTab === 'asking' ? 'asking' : false
}

/** How long the check of a provider's return may take before the person is told it couldn't be read. */
const RETURN_CHECK_MS = 20_000

/**
 * Back from the provider the padlock sent the person to (app/reauth.ts): a check that passed runs `passed` once (open the
 * side, go to it); one that couldn't be read in time, or at all, runs `unchecked` (the toast says so). A check that
 * didn't pass (Back, another account), or none, changes nothing.
 */
export function useUnlockOnReturn(on: { passed: () => void; unchecked: () => void }): void {
  const latest = useRef(on)
  useEffect(() => {
    latest.current = on
  })
  useEffect(() => {
    void orLate(unlockAfterRedirect(), RETURN_CHECK_MS).then(
      (outcome) => {
        if (outcome === 'passed') latest.current.passed()
        else if (outcome === 'late') latest.current.unchecked()
      },
      () => latest.current.unchecked(),
    )
  }, [])
}
