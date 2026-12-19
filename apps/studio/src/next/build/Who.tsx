// «Who builds it» (VP-09): the resource, its owner, what its subscription has left before it resets, and where the
// work runs, said before the approval and the handoff and kept on the card and in the report. A fixture's answer is
// tagged Simulated; where nothing answers, only what the real record says is shown.
// The tools' own marks come from @lobehub/icons-static-svg (MIT), as the Studio's Resources use them; each stays its
// owner's trademark, shown only to name the tool.
import claudeCode from '@lobehub/icons-static-svg/icons/claudecode-color.svg'
import codex from '@lobehub/icons-static-svg/icons/codex-color.svg'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { LoopScope } from '../studio/source.ts'
import {
  fromTransport,
  ownerWords,
  placeWords,
  quotaView,
  resourceWords,
  UNPICKED,
  UNSERVED,
  WHO_NAME,
  type Builder,
  type Place,
  type Who,
} from './builder.ts'
import { readWho } from './source.ts'
import { SOURCE_TAG } from './words.ts'

const WHO_PACE_MS = 60_000

/** Who builds, as the fixture route says it; where nothing answers, what the record's own transport says. */
export function useWho(scope: LoopScope, transport: string | undefined): Who | null {
  const { projectId, sessionId, token } = scope
  const asked = useQuery({
    queryKey: ['next-build-who', projectId, sessionId],
    queryFn: ({ signal }) => readWho({ projectId, sessionId, token }, signal),
    retry: false,
    refetchInterval: WHO_PACE_MS,
  })
  if (asked.isPending) return null
  return asked.data === undefined || asked.data === 'unserved' ? fromTransport(transport) : asked.data
}

const GLYPH = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const

const PLACE: Record<Place, ReactNode> = {
  cloud: <path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5 4.25 4.25 0 0 1 17.5 18z" />,
  owner_computer: <path d="M5 5h14v10H5zM2.5 19h19" />,
  vm: <path d="M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01" />,
}

const LOGO: Readonly<Record<string, string>> = { 'claude-code': claudeCode, codex }

function Mark({ tool }: { tool: string }) {
  const logo = LOGO[tool]
  return (
    <span className="vw-mark" data-tool={tool}>
      {logo ? (
        <img src={logo} alt="" draggable={false} />
      ) : (
        <svg {...GLYPH}>
          <path d="m5 8 4 4-4 4M12 16h7" />
        </svg>
      )}
    </span>
  )
}

function Facts({ builder, now }: { builder: Builder; now: number }) {
  const quota = quotaView(builder, now)
  return (
    <dl className="vb-facts">
      <div>
        <dt>Resource</dt>
        <dd className="vw-with" data-who-resource>
          <Mark tool={builder.tool} />
          {resourceWords(builder)}
        </dd>
      </div>
      <div>
        <dt>Owner</dt>
        <dd data-who-owner>{ownerWords(builder)}</dd>
      </div>
      {quota && (
        <div>
          <dt>Quota</dt>
          <dd data-who-quota={quota.level}>
            {quota.percent !== null && (
              <span className="vw-meter" aria-hidden>
                <span style={{ inlineSize: `${String(quota.percent)}%` }} />
              </span>
            )}
            {quota.says}
          </dd>
        </div>
      )}
      <div>
        <dt>Runs on</dt>
        <dd className="vw-with" data-who-place={builder.place ?? 'unsaid'}>
          {builder.place && (
            <span className="vw-mark">
              <svg {...GLYPH}>{PLACE[builder.place]}</svg>
            </span>
          )}
          {placeWords(builder)}
        </dd>
      </div>
    </dl>
  )
}

interface Props {
  who: Who | null
  /** Before a handoff: a low or spent quota is said as a warning. It never holds the press. */
  warn?: boolean
}

export function WhoBuilds({ who, warn = false }: Props) {
  if (who === null) return null
  if (typeof who === 'string') {
    return (
      <section className="vb-part vw-who" aria-label={WHO_NAME} data-who={who}>
        <h3 className="vb-part-head">{WHO_NAME}</h3>
        <p className="vb-note">{who === 'unpicked' ? UNPICKED : UNSERVED}</p>
      </section>
    )
  }
  const now = Date.now()
  const tag = SOURCE_TAG[who.source]
  const warning = warn ? quotaView(who, now)?.warning : null
  return (
    <section className="vb-part vw-who" aria-label={WHO_NAME} data-who="known">
      <h3 className="vb-part-head">
        {WHO_NAME}
        {tag && <span className="vb-tag">{tag}</span>}
      </h3>
      <Facts builder={who} now={now} />
      {warning && (
        <p className="vb-held" role="status" data-who-warning>
          {warning}
        </p>
      )}
    </section>
  )
}
