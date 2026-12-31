// The pilot's Home in the place of today's (docs/plans/pilot-into-main.md, part 1). It is there only where the build makes it available and this person
// turned it on (app/next.ts): without the flags the bundler drops both imports and their chunks. Every other place is today's until its own part comes, so the
// pilot's look is worn on this Home and nowhere else.
import { lazy, Suspense, useState, type ReactNode } from 'react'
import type { Lock } from '../features/personal/lock.ts'
import type { Identity } from './dev-identity.ts'
import { EverywhereProvider, useEverywhereFrom } from './everywhere.ts'
import { MAP } from './map.ts'
import { isPilots } from './pilot-home.ts'
import type { useProjectRoute } from './useProjectRoute.ts'

const NextHomeMount =
  import.meta.env.VITE_SOPHIA_NEXT === '1' && import.meta.env.VITE_SOPHIA_MAP === '1'
    ? lazy(() => import('../next/home/NextHomeMount.tsx').then((m) => ({ default: m.NextHomeMount })))
    : null
// A look that can't be fetched is no look: Home opens all the same.
const RoomLook =
  import.meta.env.VITE_SOPHIA_NEXT === '1' && import.meta.env.VITE_SOPHIA_MAP === '1'
    ? lazy(() => import('../next/room-look/RoomLook.tsx').catch(() => ({ default: () => null })))
    : null

interface Props {
  identity: Identity
  routing: ReturnType<typeof useProjectRoute>
  openProject: (projectId: string, joins: boolean) => void
  call: object | null
  lock: Lock
  setLock: (lock: Lock) => void
  out: { signOut: () => void }
  /** `opening`: one of today's sheets was asked for from the account's menu. It is over today's Home. */
  sheets: { opening: unknown }
  /** Today's account menu. */
  menu: ReactNode
  /** Today's places. */
  children: ReactNode
}

export function HomeOrPlaces({
  identity,
  routing,
  openProject,
  call,
  lock,
  setLock,
  out,
  sheets,
  menu,
  children,
}: Props) {
  const { route, openAt, openLink, goTo } = routing
  // Whoever asked for one of those sheets stays on today's Home until they go somewhere: it would close under them otherwise.
  const [todays, setTodays] = useState(false)
  const stays = route.place === 'home' && (sheets.opening !== null || todays)
  if (stays !== todays) setTodays(stays)
  const everywhere = useEverywhereFrom({ identity, on: null, go: goTo, all: () => goTo('work'), open: openLink })
  const pilots = isPilots({ place: route.place, inCall: call !== null, lock, sheet: stays })
  if (!NextHomeMount || !RoomLook || !MAP || !pilots) return children
  return (
    <EverywhereProvider value={everywhere}>
      <Suspense fallback={null}>
        <RoomLook inside />
        <NextHomeMount
          {...{ identity, openAt, lock }}
          onOpenProject={openProject}
          onGo={goTo}
          onSignIn={out.signOut}
          call={null}
          account={menu}
          onLock={() => setLock({ locked: true, by: 'you' })}
        />
      </Suspense>
    </EverywhereProvider>
  )
}
