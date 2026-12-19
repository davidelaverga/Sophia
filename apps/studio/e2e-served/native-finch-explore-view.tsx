// Served-test entry for the inner Explore host before the outer address owner wires navigation.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { keepTabDrafts, readTabDrafts } from '../src/app/held-in-tab.ts'
import { previewFeedbackAt } from '../src/app/preview-feedback-draft.ts'
import { ManagedExploreSession } from '../src/features/explore/ManagedExploreSession.tsx'

interface Address {
  projectId: string
  sessionId: string
  versionId: string
  actorId: string
  token: string
  contentOrigin: string
}

let root: Root | undefined
const client = new QueryClient()
const back = () => undefined

function AddressedExplore({ projectId, sessionId, versionId, actorId, token, contentOrigin }: Address) {
  const [address, select] = useState(versionId)
  return (
    <ManagedExploreSession
      scope={{ projectId, token }}
      account={actorId}
      actorId={actorId}
      mayKeepFeedback={() => true}
      sessionId={sessionId}
      addressedVersionId={address}
      onAddressedVersion={select}
      visible
      contentOrigin={contentOrigin}
      call={null}
      onBack={back}
      onRoom={back}
    />
  )
}

export function mountAddressedExplore(address: Address) {
  if (!root) {
    const node = document.createElement('div')
    node.style.cssText = 'position:fixed;inset:0;z-index:100'
    document.body.append(node)
    root = createRoot(node)
  }
  root.render(
    <QueryClientProvider client={client}>
      <AddressedExplore key={JSON.stringify([address.actorId, address.sessionId, address.versionId])} {...address} />
    </QueryClientProvider>,
  )
}

export function refreshAddressedExplore({ projectId, sessionId, actorId }: Address) {
  return client.refetchQueries({ queryKey: ['explore-session', actorId, projectId, actorId, sessionId], exact: true })
}

export function versionDraft({
  address,
  version,
  text,
}: {
  address: Address
  version: Parameters<typeof previewFeedbackAt>[1]
  text?: string
}) {
  const { projectId, sessionId, actorId } = address
  const key = previewFeedbackAt({ projectId, sessionId, actorId, account: actorId }, version)
  if (text !== undefined) keepTabDrafts(key, text)
  return readTabDrafts(key)
}
