import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { listConversations } from '../../api/conversations.ts'
import { useDocumentViewer } from '../artifacts/viewer-context.ts'
import type { SelectedWorkPassage } from '../artifacts/PassageBar.tsx'
import { useProjectGo } from '../studio/project-go.tsx'

interface Props {
  projectId: string
  identity: Identity
  passage: SelectedWorkPassage
  onClose: () => void
}

export function PassagePreview({ passage }: { passage: SelectedWorkPassage }) {
  return (
    <figure className="work-passage-preview">
      <figcaption>
        {passage.title} · v{passage.versionNumber}
      </figcaption>
      <blockquote>{passage.quote}</blockquote>
    </figure>
  )
}

/** Choose a named destination before a question can be written or sent. */
export function WorkPassageDestination({ projectId, identity, passage, onClose }: Props) {
  const go = useProjectGo()
  const viewer = useDocumentViewer()
  const [chosen, setChosen] = useState('')
  const list = useQuery({
    queryKey: ['work-passage-destinations', projectId, accountOf(identity)],
    queryFn: ({ signal }) => listConversations(identity.token, projectId, signal),
    refetchOnMount: 'always',
    retry: false,
  })
  const allowed = list.isFetchedAfterMount && list.isSuccess && list.data.capability.write
  const rows = allowed ? list.data.conversations : []
  const open = () => {
    if (!go || !rows.some((row) => row.id === chosen)) return
    viewer?.leave(false)
    onClose()
    go({ view: 'conversations', conversationId: chosen, passage })
  }
  return createPortal(
    <Sheet title="Ask in Work" id="work-passage-destination" onClose={onClose}>
      <PassagePreview passage={passage} />
      {list.isFetching && !allowed && <p role="status">Reading Work conversations…</p>}
      {list.isError && <p role="alert">Work conversations couldn’t be read. Close and try again.</p>}
      {list.isFetchedAfterMount && list.isSuccess && rows.length === 0 && (
        <p role="status">
          {allowed ? 'No existing Work conversation is available.' : 'You can’t send to Work in this project.'}
        </p>
      )}
      {rows.length > 0 && (
        <label className="work-passage-field">
          Existing Work conversation
          <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
            <option value="">Choose a conversation</option>
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" className="pill primary" disabled={!rows.some((row) => row.id === chosen)} onClick={open}>
        Continue to Work
      </button>
    </Sheet>,
    document.body,
  )
}
