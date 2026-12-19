// The approval, brought forward beside the design (VP-09): it names one version, the first characters of its checksum
// and who will see the approval. It is in the page, not over it: the design stays in its frame, and the approval can
// be given only while the frame draws exactly the version named here.
import { useEffect, useRef, type ReactNode } from 'react'
import { AUDIENCE, APPROVE_SCOPE, heldFrom, type Named, type OnScreen } from './approval.ts'
import type { Who } from './builder.ts'
import { WhoBuilds } from './Who.tsx'
import './build.css'

/** A panel brought forward in the column beside the design: it takes the focus when it opens, and gives a way back. */
export function Focus(props: {
  name: string
  title: string
  tag?: string | null
  onClose: () => void
  children: ReactNode
}) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const view = panel.current
    view?.focus()
    view?.scrollIntoView({ block: 'nearest' })
    return () => {
      // Closed: the focus goes back to the card that opened it, unless the person has already put it elsewhere.
      const active = document.activeElement
      if (active === null || active === document.body || view?.contains(active)) {
        document.querySelector<HTMLElement>('[data-build-part]')?.focus()
      }
    }
  }, [])
  return (
    <section ref={panel} className="vt-card vb-focus" aria-label={props.name} tabIndex={-1} data-build-focus>
      <header className="vb-focus-head">
        <h2 className="vb-title">{props.title}</h2>
        {props.tag && <span className="vb-tag">{props.tag}</span>}
      </header>
      {props.children}
      <button type="button" className="vn-pill vb-back" onClick={props.onClose}>
        Back to the comments
      </button>
    </section>
  )
}

const APPROVE_SAYS = 'vb-approve-says'
const APPROVE_WARNS = 'vb-approve-warns'

interface Props {
  named: Named
  screen: OnScreen
  /** Who will build it once it is handed over, as far as anything says. */
  who: Who | null
  sending: boolean
  /** What the last press came to, in words: no reply, a refusal, a reply about another version. */
  result: string | null
  /** The open approval had no reply: the press sends that same one again. */
  again: boolean
  onApprove: () => void
  onClose: () => void
}

export function Approve({ named, screen, who, sending, result, again, onApprove, onClose }: Props) {
  const held = heldFrom(named, screen)
  return (
    <Focus name={`Approve ${named.label}`} title={`Approve ${named.label}`} onClose={onClose}>
      <dl className="vb-facts">
        <div>
          <dt>Version</dt>
          <dd>{named.label}</dd>
        </div>
        <div>
          <dt>Checksum</dt>
          <dd className="vb-sum" title={named.entrySha256} data-named-sum>
            {named.entrySha256.slice(0, 12)}
          </dd>
        </div>
        <div>
          <dt>Who sees it</dt>
          <dd>{AUDIENCE}</dd>
        </div>
      </dl>
      <WhoBuilds who={who} warn={APPROVE_WARNS} />
      <p className="vb-note">{APPROVE_SCOPE}</p>
      <div role="status" id={APPROVE_SAYS} className="vb-says">
        {held && (
          <p className="vb-held" data-approve-held>
            {held}
          </p>
        )}
        {result && (
          <p className="vb-held" data-approve-result>
            {result}
          </p>
        )}
      </div>
      <button
        type="button"
        className="vn-pill"
        data-kind="primary"
        disabled={held !== null || sending}
        aria-describedby={`${APPROVE_SAYS} ${APPROVE_WARNS}`}
        onClick={onApprove}
      >
        {sending ? 'Approving…' : again ? 'Try again' : `Approve ${named.label}`}
      </button>
    </Focus>
  )
}
