// The Home composer (02 section 5.1): a pill, "Message Sophia", private to the person. It renders; the words are in
// composer-view.ts, the send in composer-send.ts and the draft in use-composer.ts.
import { useEffect, useId, useRef } from 'react'
import { Icon } from '@sophia/ui'
import {
  canSend,
  FIELD_NAME,
  keyAction,
  NOT_READY,
  NOT_READY_FAILED,
  OPEN_PERSONAL,
  offersPersonal,
  offersTryAgain,
  overBy,
  overWords,
  PLACEHOLDER,
  SCOPE_LINE,
  SEND_LABEL,
  statusWords,
  TRY_AGAIN,
} from './composer-view.ts'
import type { Phase } from './composer-view.ts'
import { useComposer } from './use-composer.ts'

interface Props {
  account: string
  name: string
  token: string
  epoch: number
  onOpenPersonal: () => void
  /** Told whether the field holds words, as that changes: the Room entrance says what entering does with them. */
  onWords?: (has: boolean) => void
}

/** The pill before the space's epoch is known: nothing is typed or sent yet, and it says so. */
export function ComposerHeld({ failed = false, onRetry }: { failed?: boolean; onRetry?: () => void }) {
  return (
    <div className="vc" data-composer={failed ? 'held-failed' : 'held'}>
      <p className="vc-scope">{SCOPE_LINE}</p>
      <div className="vn-composer vc-pill">
        <span className="vc-held">{failed ? NOT_READY_FAILED : NOT_READY}</span>
      </div>
      {failed && onRetry && (
        <div className="vc-status" role="status">
          <button type="button" className="vn-pill vc-action" onClick={onRetry}>
            {TRY_AGAIN}
          </button>
        </div>
      )}
    </div>
  )
}

interface StatusProps {
  id: string
  phase: Phase
  over: number
  ready: boolean
  onSend: () => void
  onOpenPersonal: () => void
}

/** Under the pill: how the last send went, what is over, and the press that follows (Try again, or her answer). */
function Status({ id, phase, over, ready, onSend, onOpenPersonal }: StatusProps) {
  const words = statusWords(phase)
  return (
    <div id={id} className="vc-status" role="status" aria-live="polite">
      {words && <p data-phase={phase.kind}>{words}</p>}
      {over > 0 && <p>{overWords(over)}</p>}
      {offersTryAgain(phase) && (
        <button type="button" className="vn-pill vc-action" onClick={onSend} disabled={!ready}>
          {TRY_AGAIN}
        </button>
      )}
      {offersPersonal(phase) && (
        <button type="button" className="vn-pill vc-action" onClick={onOpenPersonal}>
          {OPEN_PERSONAL}
        </button>
      )}
    </div>
  )
}

export function Composer({ account, name, token, epoch, onOpenPersonal, onWords }: Props) {
  const { text, phase, change, send } = useComposer({ account, name, token, epoch })
  const has = text.trim() !== ''
  useEffect(() => onWords?.(has), [has, onWords])
  const field = useRef<HTMLTextAreaElement>(null)
  const scope = useId()
  const status = useId()
  const over = overBy(text)
  const ready = canSend({ epoch, text, phase })
  return (
    <form
      className="vc"
      data-composer="ready"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
        field.current?.focus()
      }}
    >
      <p id={scope} className="vc-scope">
        {SCOPE_LINE}
      </p>
      <div className="vn-composer vc-pill">
        <label className="sr-only" htmlFor={`${scope}-field`}>
          {FIELD_NAME}
        </label>
        <textarea
          ref={field}
          id={`${scope}-field`}
          className="vc-field"
          rows={1}
          placeholder={PLACEHOLDER}
          value={text}
          aria-describedby={`${scope} ${status}`}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            const action = keyAction(e.key, e.shiftKey, e.nativeEvent.isComposing)
            if (action === 'send') {
              e.preventDefault()
              void send()
            }
          }}
        />
        <button type="submit" className="vc-send" aria-label={SEND_LABEL} disabled={!ready}>
          <Icon name="send" />
        </button>
      </div>
      <Status
        id={status}
        phase={phase}
        over={over}
        ready={ready}
        onSend={() => void send()}
        onOpenPersonal={onOpenPersonal}
      />
    </form>
  )
}
