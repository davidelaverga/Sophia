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

function sameKey(first: readonly unknown[], second: unknown) {
  return Array.isArray(second) && second.length === first.length && first.every((part, index) => second[index] === part)
}

/** Hold the native task error and any Query observer of its fence, with only the former counting toward setup. */
export function taskFenceDelivery(client: QueryClient, taskKey: readonly unknown[], fenceKey: readonly unknown[]) {
  // A member's task GET answers 403 with retry=never. The app's account cache honors this, while the
  // room fixture uses a default QueryClient. Only this fixture's exact design observer needs the override.
  client.setQueryDefaults(taskKey, { notifyOnChangeProps: ['data', 'error'], retry: false })
  const held: { deliver: () => void; fromTask: boolean }[] = []
  const seen = new WeakSet<Set<unknown>>()
  let holding = false

  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'observerAdded') return
    const observedKey: unknown = event.query.queryKey
    if (!sameKey(taskKey, observedKey) && !sameKey(fenceKey, observedKey)) return
    const observer = event.observer
    holdListenerCalls(observer, seen, (deliver) => {
      if (!holding) return false
      const notificationKey: unknown = observer.getCurrentQuery().queryKey
      const fromTask = sameKey(taskKey, notificationKey)
      const holdDelivery = fromTask ? observer.getCurrentResult().isError : sameKey(fenceKey, notificationKey)
      if (!holdDelivery) return false
      held.push({ deliver, fromTask })
      return true
    })
  })

  return {
    hold() {
      holding = true
      return Math.round(performance.now())
    },
    held() {
      return held.filter(({ fromTask }) => fromTask).length
    },
    release() {
      holding = false
      for (const { deliver } of held.splice(0)) deliver()
    },
  }
}
