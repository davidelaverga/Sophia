import { lazy, type ReactNode } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import { pilotExplore, useCreativeFlowPilot } from '../../app/creative-flow-pilot.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { BuildReviewAddress } from '../../app/route.ts'

const BuildReview = lazy(() => import('./BuildReview.tsx').then((m) => ({ default: m.BuildReview })))

interface Props {
  address: BuildReviewAddress
  identity: Identity
  onSignOut: () => Promise<boolean>
  unavailable: ReactNode
}

export function ScopedBuildReview({ address, identity, onSignOut, unavailable }: Props) {
  const pilot = useCreativeFlowPilot(identity, address.projectId, true)
  if (!pilotExplore(pilot.grant)) return unavailable

  const account = accountOf(identity)
  return (
    <BuildReview
      key={JSON.stringify([account, address])}
      scope={{ ...address, token: identity.token }}
      account={account}
      onSignOut={onSignOut}
    />
  )
}
