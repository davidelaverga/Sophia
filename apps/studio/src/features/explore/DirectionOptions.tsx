import type { ManagedExploreDirection } from '@sophia/contracts'
import type { ReactNode } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'

function Workflow({ direction }: { direction: ManagedExploreDirection }) {
  const steps = new Map(direction.steps.map((step) => [step.id, step]))
  return (
    <div className="explore-workflow" aria-label={`${direction.label} workflow`}>
      <div className="explore-lane-labels" aria-hidden>
        <span>Shore</span>
        <span>Vessel</span>
      </div>
      <ol className="explore-workflow-steps">
        {direction.steps.map((step, index) => (
          <li key={step.id} className="explore-workflow-step" style={{ gridRow: index + 1 }} data-lane={step.lane}>
            <span className="sr-only">{step.lane}</span>
            <strong>{step.label}</strong>
          </li>
        ))}
      </ol>
      <ul className="explore-workflow-edges" aria-label="Workflow connections">
        {direction.edges.map((edge) => (
          <li key={JSON.stringify([edge.from, edge.to])}>
            {steps.get(edge.from)?.label} <span aria-label="leads to">→</span> {steps.get(edge.to)?.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

export interface DirectionPreviewNavigation {
  viewed: string | undefined
  onOpenVersion: (version: ExploreVersion) => void
}

interface Props extends DirectionPreviewNavigation {
  directions: readonly ManagedExploreDirection[]
  versions: readonly ExploreVersion[]
  selected: string | null
  selection?: { disabled: boolean; onSelect: (option: ManagedExploreDirection) => void } | undefined
  renderEvidence?: ((option: ManagedExploreDirection) => ReactNode) | undefined
}

function latestByDirection(versions: readonly ExploreVersion[]) {
  const latest = new Map<string, ExploreVersion>()
  for (const version of versions) {
    const current = latest.get(version.directionId)
    if (!current || version.number > current.number) latest.set(version.directionId, version)
  }
  return latest
}

export function DirectionOptions({
  directions,
  versions,
  selected,
  selection,
  viewed,
  onOpenVersion,
  renderEvidence,
}: Props) {
  const previews = latestByDirection(versions)
  const title = directions.length === 1 ? 'Saved design direction' : 'Design directions'
  return (
    <section className="explore-directions" aria-label={directions.length === 1 ? title : 'Compare design directions'}>
      <h3>{title}</h3>
      <div className="explore-direction-grid">
        {directions.map((direction) => (
          <DirectionCard
            key={direction.id}
            direction={direction}
            selected={selected === direction.id}
            preview={previews.get(direction.id)}
            evidence={renderEvidence?.(direction)}
            {...{ selection, viewed, onOpenVersion }}
          />
        ))}
      </div>
    </section>
  )
}

type CardProps = Pick<Props, 'selection' | 'viewed' | 'onOpenVersion'> & {
  direction: ManagedExploreDirection
  selected: boolean
  preview: ExploreVersion | undefined
  evidence: ReactNode
}

function DirectionCard({ direction, selected, selection, preview, viewed, onOpenVersion, evidence }: CardProps) {
  return (
    <article className="explore-direction" data-selected={selected || undefined}>
      <div className="explore-direction-head">
        <h4>{direction.label}</h4>
        {selected && <span className="explore-selected">Selected</span>}
      </div>
      <Workflow direction={direction} />
      <dl className="explore-direction-facts">
        <dt>First to act</dt>
        <dd>{direction.firstActor}</dd>
        <dt>Next step</dt>
        <dd>{direction.nextStep}</dd>
        <dt>Why</dt>
        <dd>{direction.rationale}</dd>
        <dt>Trade-off</dt>
        <dd>{direction.tradeoff}</dd>
      </dl>
      <DirectionActions {...{ direction, selected, selection, preview, viewed, onOpenVersion, evidence }} />
    </article>
  )
}

function DirectionActions({ direction, selected, selection, preview, viewed, onOpenVersion, evidence }: CardProps) {
  if (!selection && !preview && !evidence) return null
  return (
    <div className="explore-direction-actions">
      {selection && (
        <button
          className="pill"
          type="button"
          disabled={selection.disabled || selected}
          onClick={() => selection.onSelect(direction)}
          aria-label={`Select ${direction.label}`}
        >
          {selected ? 'Selected direction' : 'Select direction'}
        </button>
      )}
      {preview && (
        <button
          className="pill"
          type="button"
          aria-current={preview.id === viewed || undefined}
          aria-label={`Open ${direction.label} prototype v${preview.number}`}
          onClick={() => onOpenVersion(preview)}
        >
          Open prototype v{preview.number}
        </button>
      )}
      {evidence}
    </div>
  )
}
