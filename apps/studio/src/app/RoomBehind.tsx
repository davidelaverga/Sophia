// The room behind the app, for whoever is in it: signed in (SignedIn.tsx), or a guest let into one call (features/access/GuestRoom.tsx).
import { useEffect, useState, type ComponentType } from 'react'
import { NEXT } from './next.ts'

// The room behind every section (docs/plans/project-map.md, features/map/world): one drawing for the whole app,
// only where the build turns the map on. One that can't be fetched is no room: that is said, and each section keeps its
// own ground.
export const fetchWorld =
  import.meta.env.VITE_SOPHIA_NEXT === '1' && import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? async (): Promise<ComponentType | null> => {
        try {
          return (await import('../features/map/world/World.tsx')).default
        } catch {
          const world = await import('../features/map/world/world.ts').catch(() => null)
          world?.setWorld('none')
          return null
        }
      }
    : null

/** Drawn as soon as it is here. Not a Suspense: React holds what one reveals for 300 ms, and the words wait for this. */
export function RoomBehind() {
  const [World, setWorld] = useState<ComponentType | null>(null)
  useEffect(() => {
    let on = true
    void fetchWorld?.().then((found) => {
      if (on && found) setWorld(() => found)
    })
    return () => {
      on = false
    }
  }, [])
  return World && <World />
}
