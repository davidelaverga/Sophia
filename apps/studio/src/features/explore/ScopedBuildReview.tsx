import { lazy, useRef, type ReactNode } from 'react'
import { pilotUuid } from '../../api/creative-flow-pilot.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import { pilotExplore, useCreativeFlowPilot } from '../../app/creative-flow-pilot.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { BuildReviewAddress } from '../../app/route.ts'

import type { VerificationDraft } from './build-verification-draft.ts'

const BuildReview = lazy(() => import('./BuildReview.tsx').then((m) => ({ default: m.BuildReview })))

interface Props {
  address: BuildReviewAddress
  identity: Identity
  onSignOut: () => Promise<boolean>
  unavailable: ReactNode
}

export function ScopedBuildReview({ address, identity, onSignOut, unavailable }: Props) {
  if (address.transferId && address.conversationId) {
    if (identity.role === 'guest' || !pilotUuid(tokenSubject(identity.token))) return unavailable
    return (
      <BuildReview scope={{ ...address, token: identity.token }} account={accountOf(identity)} onSignOut={onSignOut} />
    )
  }
  return <PilotBuildReview address={address} identity={identity} onSignOut={onSignOut} unavailable={unavailable} />
}

function PilotBuildReview({ address, identity, onSignOut, unavailable }: Props) {
  const pilot = useCreativeFlowPilot(identity, address.projectId, true)
  const draft = useRef<VerificationDraft | null>(null)
  const grant = pilot.grant
  if (!pilotExplore(grant)) return unavailable
  const conversation = grant?.kind === 'signed' ? grant.scope.conversationId : null
  const mayReview = conversation
    ? () => {
        const current = pilot.current()
        return current?.kind === 'signed' && current.scope.conversationId === conversation
      }
    : undefined

  const account = accountOf(identity)
  return (
    <BuildReview
      mayReview={mayReview}
      draftMemory={conversation && !address.transferId ? { conversation, draft } : undefined}
      scope={{ ...address, token: identity.token }}
      account={account}
      onSignOut={onSignOut}
    />
  )
}
