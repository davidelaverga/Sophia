// A part of the project that is a chunk of its own, and is drawn at once where that is here already (docs/plans/call-thread.md). Not a
// Suspense: React holds for 300 ms what one reveals, and a section that waits that long has nothing on its foot meanwhile, with a call on.
import { useEffect, useState, type ComponentType } from 'react'

export interface AtOnce<P> {
  Part: ComponentType<P>
  /** Has it here before it is asked for. Without it, it is asked for as it is drawn. */
  fetch: () => void
}

export function atOnce<P extends object>(load: () => Promise<ComponentType<P>>): AtOnce<P> {
  let here: ComponentType<P> | null = null
  const have = async () => (here ??= await load())
  function Part(props: P) {
    const [Is, setIs] = useState<ComponentType<P> | null>(() => here)
    // Said where every other chunk that can't be fetched is: by the view's own boundary.
    const [failed, setFailed] = useState<{ why: unknown } | null>(null)
    useEffect(() => {
      if (Is) return undefined
      let on = true
      have().then(
        (part) => on && setIs(() => part),
        (why: unknown) => on && setFailed({ why }),
      )
      return () => {
        on = false
      }
    }, [Is])
    if (failed) throw failed.why
    return Is && <Is {...props} />
  }
  return { Part, fetch: () => void have().catch(() => undefined) }
}
