import { useQuery } from '@tanstack/react-query'
import type { SourcedExplorePair } from '@sophia/contracts'
import type { ExploreReviewAction, ExploreScope, ExploreSession } from '../../api/managed-explore.ts'
import { readSourcedPair } from '../../api/sourced-explore.ts'
import { useDocumentViewer } from '../artifacts/viewer-context.ts'
import { useOnline } from '../personal/online.ts'
import { DirectionOptions, type DirectionPreviewNavigation } from './DirectionOptions.tsx'
import { matchesSourcedSession, sourcedSelection, sourcedVersions } from './sourced-selection.ts'

interface Props extends DirectionPreviewNavigation {
  scope: ExploreScope
  account: string
  actorId: string
  session: ExploreSession
  visible: boolean
  canSend: boolean
  refreshSession: () => void
  onAction: (action: ExploreReviewAction) => void
}

export function SourcedDirectionActions(props: Props) {
  const { scope, account, actorId, session, visible } = props
  const online = useOnline()
  const read = useQuery({
    queryKey: ['sourced-explore-pair', account, scope.projectId, actorId, session.id, session.revision],
    queryFn: ({ signal }) => readSourcedPair(scope, session.id, signal),
    enabled: visible && online,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) => (state.status === 'error' ? false : 15_000),
  })
  if (!visible) return null
  if (!online) return <p role="status">Reconnect to read sourced directions.</p>
  const pair = read.isSuccess && matchesSourcedSession(read.data, session) ? read.data : null
  if (pair) return <SourcedOptions {...props} pair={pair} checking={read.isFetching} />
  if (read.isFetching || read.isPending) return <p role="status">Reading sourced directions…</p>
  return (
    <div className="explore-read-note" role="status">
      The sourced directions couldn’t be confirmed.{' '}
      <button
        type="button"
        className="text-button"
        onClick={() => {
          props.refreshSession()
          void read.refetch()
        }}
      >
        Check sourced directions again
      </button>
    </div>
  )
}

function SourcedOptions({
  pair,
  checking,
  session,
  canSend,
  viewed,
  onOpenVersion,
  onAction,
}: Props & {
  pair: SourcedExplorePair
  checking: boolean
}) {
  const viewer = useDocumentViewer()
  return (
    <DirectionOptions
      directions={pair.directions}
      versions={sourcedVersions(pair, session.versions)}
      selected={pair.selectedDirectionId}
      viewed={viewed}
      onOpenVersion={onOpenVersion}
      selection={{
        disabled: !canSend || checking,
        onSelect: ({ id }) => {
          const action = sourcedSelection(pair, id)
          if (action && canSend && !checking) onAction(action)
        },
      }}
      renderEvidence={({ id, label }) => {
        const research = pair.directions.find((direction) => direction.id === id)?.research
        if (!research || !viewer) return null
        return (
          <button
            type="button"
            className="pill"
            aria-label={`Read saved research and citations for ${label}`}
            disabled={checking}
            onClick={(event) =>
              viewer.open(
                { artifactId: research.artifactId, versionId: research.versionId, tab: 'sources' },
                event.currentTarget,
              )
            }
          >
            Saved research and citations
          </button>
        )
      }}
    />
  )
}
