import { useQuery } from '@tanstack/react-query'
import { useId, useRef } from 'react'
import type { MissionEntry } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import { getExplorePreflight, type ExploreScope } from '../../api/managed-explore.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { ExploreFundingDetails } from './ExploreFundingDetails.tsx'
import './managed-explore.css'

interface Props {
  entry: MissionEntry
  scope: ExploreScope
  account: string
  open: boolean
  onConfirm: () => void
  onCancel: () => void
  onSession: (id: string) => void
}

export function ExploreNote({ open, onConfirm, ...props }: Props) {
  const opener = useRef<HTMLButtonElement>(null)
  const id = useId()
  return (
    <div className="explore-note">
      <button
        ref={opener}
        type="button"
        className="text-button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={open ? props.onCancel : onConfirm}
      >
        Explore with Codex
      </button>
      {open && (
        <ExplorePreflight
          {...props}
          id={id}
          onCancel={() => {
            props.onCancel()
            opener.current?.focus()
          }}
        />
      )}
    </div>
  )
}

type ConfirmationProps = Omit<Props, 'open' | 'onConfirm'> & { id: string }

function usePreflight({ account, scope, entry }: ConfirmationProps) {
  return useQuery({
    queryKey: ['explore-preflight', account, scope.projectId, entry.id, entry.ledgerRevision],
    queryFn: ({ signal }) => getExplorePreflight(scope, entry.id, entry.ledgerRevision, signal),
    retry: false,
    gcTime: 0,
  })
}

type Preflight = Awaited<ReturnType<typeof getExplorePreflight>>

const exactSeed = ({ seed }: Preflight, entry: MissionEntry) =>
  seed.entryId === entry.id &&
  seed.revision === entry.ledgerRevision &&
  seed.text === entry.text &&
  (!entry.sha256 || seed.sha256 === entry.sha256)

function PreflightUnavailable({ error, onBack, onCheck }: { error: unknown; onBack: () => void; onCheck: () => void }) {
  // The typed unavailable response is deliberately opaque, including when its generic API retry class is safe_read.
  const canCheck = error instanceof ApiError && error.retry === 'safe_read' && error.code !== 'unavailable'
  return (
    <>
      <p role="status">Explore is unavailable for this note.</p>
      <div className="control-row">
        {canCheck && (
          <button type="button" className="text-button" onClick={onCheck}>
            Check again
          </button>
        )}
        <button type="button" className="text-button" onClick={onBack}>
          Back to Brief
        </button>
      </div>
    </>
  )
}

function ExplorePreflight(props: ConfirmationProps) {
  const preflight = usePreflight(props)
  const slow = useSlow(preflight.isPending)
  return (
    <section id={props.id} className="explore-confirm" aria-label="Confirm the saved brief">
      <dl>
        <div>
          <dt>Sophia allocation</dt>
          <dd>Funding is unavailable for this Explore.</dd>
        </div>
        <div>
          <dt>Owner API grant</dt>
          <dd>
            New Explore work requires a verified hard spending boundary. The provider session budget is best effort.
          </dd>
        </div>
        <div>
          <dt>Owner-native Codex subscription</dt>
          <dd>Manual Build after approval, in your signed-in Codex checkout.</dd>
        </div>
      </dl>
      {preflight.isPending && <p role="status">{slow ? SLOW_NOTE : 'Checking Explore availability…'}</p>}
      {preflight.isError && (
        <PreflightUnavailable
          error={preflight.error}
          onBack={props.onCancel}
          onCheck={() => void preflight.refetch()}
        />
      )}
      {preflight.isSuccess &&
        (exactSeed(preflight.data, props.entry) ? (
          <ConfirmedNote view={preflight.data} onSession={props.onSession} onCancel={props.onCancel} />
        ) : (
          <p role="status">The saved brief changed. Reopen it to review the current note.</p>
        ))}
    </section>
  )
}

function ConfirmedNote({
  view,
  onSession,
  onCancel,
}: Pick<ConfirmationProps, 'onSession' | 'onCancel'> & { view: Preflight }) {
  const { sessionId } = view
  return (
    <>
      <div className="explore-confirm-detail">
        <strong>{view.funding.label}</strong>
        <span className="muted">Saved note · revision {view.seed.revision}</span>
      </div>
      <blockquote>{view.seed.text}</blockquote>
      <ExploreFundingDetails funding={view.funding} />
      <div className="control-row">
        {sessionId && (
          <button
            type="button"
            className="pill primary"
            onClick={() => {
              onSession(sessionId)
              onCancel()
            }}
          >
            Resume Explore
          </button>
        )}
        <button type="button" className="text-button" onClick={onCancel}>
          Back to Brief
        </button>
      </div>
    </>
  )
}
