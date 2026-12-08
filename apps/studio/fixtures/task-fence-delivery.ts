import type { QueryClient } from '@tanstack/react-query'

/** Pause delivery at the real observer subscription, before TanStack batches its React callback. */
function holdListenerCalls(observer: object, seen: WeakSet<Set<unknown>>, hold: (deliver: () => void) => boolean) {
  // QueryObserver exposes the observer via QueryCache, but its subscription set is protected.
  // Leave the actual listeners in the set so Strict Mode and unsubscribe keep their own identities.
  const subscriptions: unknown = Reflect.get(observer, 'listeners')
  if (!(subscriptions instanceof Set)) throw new Error('task observer subscription set unavailable')
  const listeners: Set<unknown> = subscriptions
  if (seen.has(listeners)) return
  seen.add(listeners)

  const forEach = listeners.forEach.bind(listeners)
  listeners.forEach = (notify, thisArg) => {
    forEach((listener) => {
      if (typeof listener !== 'function') throw new Error('task observer listener unavailable')
      const deliverOrHold = (...args: unknown[]) => {
        const deliver = () => {
          if (listeners.has(listener)) Reflect.apply(listener, undefined, args)
        }
        if (!hold(deliver)) deliver()
      }
      Reflect.apply(notify, thisArg, [deliverOrHold, deliverOrHold, listeners])
    })
  }
}

/** In this fixture, watch the real card observer's error as well as its selected data. */
export function taskFenceDelivery(client: QueryClient, key: readonly unknown[]) {
  // A member's task GET answers 403 with retry=never. The app's account cache honors this, while the
  // room fixture uses a default QueryClient. Only this fixture's exact design observer needs the override.
  client.setQueryDefaults(key, { notifyOnChangeProps: ['data', 'error'], retry: false })
  const held: (() => void)[] = []
  const seen = new WeakSet<Set<unknown>>()
  let holding = false
  const exact = (other: unknown) =>
    Array.isArray(other) && other.length === key.length && key.every((part, index) => other[index] === part)

  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'observerAdded') return
    if (!exact(event.query.queryKey)) return
    const observer = event.observer
    holdListenerCalls(observer, seen, (deliver) => {
      if (!holding || !observer.getCurrentResult().isError || !exact(observer.getCurrentQuery().queryKey)) return false
      held.push(deliver)
      return true
    })
  })

  return {
    hold() {
      holding = true
      return Math.round(performance.now())
    },
    held() {
      return held.length
    },
    release() {
      holding = false
      for (const deliver of held.splice(0)) deliver()
    },
  }
}
