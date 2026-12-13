import type { HeldFeedback } from './native-design-followup-tab.ts'

type Observer = (submitted: HeldFeedback) => void
const observers = new Map<string, Set<Observer>>()

/** Only live readers of the exact scoped draft hear its acknowledgment in this tab. */
export function observeDraftAcknowledgment(key: string, receive: Observer): () => void {
  const readers = observers.get(key) ?? new Set<Observer>()
  readers.add(receive)
  observers.set(key, readers)
  return () => {
    readers.delete(receive)
    if (readers.size === 0) observers.delete(key)
  }
}

export function acknowledgeDraft(key: string, submitted: HeldFeedback): void {
  for (const receive of observers.get(key) ?? []) receive(submitted)
}
