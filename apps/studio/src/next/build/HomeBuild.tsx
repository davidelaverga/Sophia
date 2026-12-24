// The Build-stage card on Home (VP-09): where the Build this device last handed over stands, read from the project's
// Build record, with the way to its report. Home has no record of its own for a Build yet (BACKEND_REQUESTS.md,
// request 10), so the card knows only the handoff made from this browser; with none, there is no card.
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { stageLabel } from '../surface/components/stage-view.ts'
import { NO_STREAM, reportOf } from './report-view.ts'
import { StageSign } from './signs.tsx'
import { remembered } from './source.ts'
import { useRecord } from './use-build.ts'
import { HOME_IN_CALL, HOME_NAME, OPEN_REPORT, SOURCE_TAG } from './words.ts'
import './build.css'

interface Props {
  identity: Identity
  /** A call is live: opening the report loads the room's page, which would end it, so it is not offered. */
  inCall: boolean
}

const reportAt = (projectId: string, sessionId: string): string =>
  `/p/${encodeURIComponent(projectId)}/studio?lens=build&loop=${encodeURIComponent(sessionId)}&build=report`

export function HomeBuild({ identity, inCall }: Props) {
  const kept = remembered(accountOf(identity))
  const record = useRecord(kept ? { ...kept, token: identity.token } : null)
  if (!kept || !record.data?.export) return null
  const report = reportOf(record.data, NO_STREAM, kept.label, kept.source)
  const tag = SOURCE_TAG[kept.source]
  return (
    <section className="vb-home" aria-label={`${HOME_NAME}: ${kept.label}`} data-build-card data-stage={report.stage}>
      <StageSign stage={report.stage} />
      <div className="vb-home-words">
        <p className="vb-home-head">
          <span className="vb-home-kind">{HOME_NAME}</span>
          {tag && <span className="vb-tag">{tag}</span>}
          <span className="vb-dots" role="list" aria-label="Build stages">
            {report.stages.map((stage) => (
              <span key={stage.name} role="listitem" data-state={stage.state} aria-label={stageLabel(stage)}>
                <span className="vb-dot" aria-hidden />
              </span>
            ))}
          </span>
        </p>
        <p className="vb-home-line">{report.line}</p>
      </div>
      {inCall ? (
        <p className="vb-note">{HOME_IN_CALL}</p>
      ) : (
        <a className="vn-pill vb-home-open" href={reportAt(kept.projectId, kept.sessionId)}>
          {OPEN_REPORT}
        </a>
      )}
    </section>
  )
}
