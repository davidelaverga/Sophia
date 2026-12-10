// A confirmed retry refusal can outlive a page, while an older API keeps saying Personal is live. Keep only a row
// marker in this tab; its owner and epoch come from the same signed Personal state as the retry and availability read.
type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function replyRefusals(
  account: string,
  epoch: number | undefined,
  storage: () => TabStorage = () => window.sessionStorage,
) {
  const keyOf = (turnId: string) => `sophia.personal.reply-refusal.v1.${JSON.stringify([account, epoch, turnId])}`
  return {
    read: (turnId: string): string | null => {
      if (epoch === undefined) return null
      try {
        return storage().getItem(keyOf(turnId))
      } catch {
        return null
      }
    },
    remember: (turnId: string): void => {
      if (epoch === undefined) return
      try {
        storage().setItem(keyOf(turnId), crypto.randomUUID())
      } catch {
        // The mounted row still holds the refusal when tab storage is unavailable.
      }
    },
    /** A qualified positive read can clear only the marker it set out to check. */
    clear: (turnId: string, observed: string | null): boolean => {
      if (epoch === undefined) return true
      try {
        const kept = storage()
        const key = keyOf(turnId)
        if (kept.getItem(key) !== observed) return false
        if (observed !== null) kept.removeItem(key)
        return true
      } catch {
        return observed === null
      }
    },
  }
}

export function observeRestoredPage(onChange: () => void): () => void {
  window.addEventListener('pageshow', onChange)
  return () => window.removeEventListener('pageshow', onChange)
}
