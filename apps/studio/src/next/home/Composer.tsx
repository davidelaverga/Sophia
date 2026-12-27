// The Home composer (02 section 5.1): a pill, "Message Sophia", private to the person. It renders; the words are in
// composer-view.ts, the send in composer-send.ts and the draft in use-composer.ts.
import { useEffect, useId, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useShortcuts } from '../../app/shortcuts.ts'
import { Icon } from '@sophia/ui'
import { Tick } from '../surface/components/Tick.tsx'
import {
  asksFor,
  canSend,
  IDLE,
  FIELD_NAME,
  keyAction,
  NOT_READY,
  NOT_READY_FAILED,
  OPEN_PERSONAL,
  offersPersonal,
  offersTryAgain,
  overBy,
  overWords,
  SCOPE_LINE,
  SEND_LABEL,
  statusWords,
  TRY_AGAIN,
} from './composer-view.ts'
import type { Phase } from './composer-view.ts'
import type { Goes } from './talk/use-home-talk.tsx'
import { useComposer } from './use-composer.ts'

interface Props {
  account: string
  name: string
  token: string
  epoch: number
  onOpenPersonal: () => void
  /** Told what the field holds, as that changes: the Room entrance says what entering does with it, and Home brings forward what it is about. */
  onWords?: (text: string) => void
  /** Beside the field: how to talk aloud. */
  beside?: ReactNode
  /** Told how what was sent goes, where that is said elsewhere (talk/HomeTalk.tsx); then it isn't said here too. */
  onGoes?: (goes: Goes) => void
  talks?: boolean
  /** Told of what was heard, where one can speak instead (talk/Mic.tsx). */
  mic?: (onHeard: (heard: string) => void) => ReactNode
  /** What is written may be done where it is, and not sent: whether it was (talk/does.ts). */
  takes?: (text: string) => boolean
  /** She can answer here: where she can't nothing is sent, and what is written stays. */
  can?: boolean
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

/** No keys of its own: the Studio's key listener is what carries a stray key to the field (`data-typing-sink`). */
const NO_KEYS = {}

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
      {words && (
        <p className="vc-said" data-phase={phase.kind}>
          {phase.kind === 'sent' && <Tick />}
          {words}
        </p>
      )}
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

interface PillProps {
  field: RefObject<HTMLTextAreaElement | null>
  ids: { scope: string; status: string }
  text: string
  phase: Phase
  ready: boolean
  beside: ReactNode
  /** What it says while it is empty. */
  asks: string
  onChange: (text: string) => void
  onSend: () => void
}

/** The pill itself: the field, named and described, and the send press, which turns while the words go. */
function Pill({ field, ids, text, phase, ready, beside, asks, onChange, onSend }: PillProps) {
  return (
    <div className="vn-composer vc-pill" data-phase={phase.kind}>
      {beside}
      <label className="sr-only" htmlFor={`${ids.scope}-field`}>
        {FIELD_NAME}
      </label>
      <textarea
        ref={field}
        id={`${ids.scope}-field`}
        className="vc-field"
        rows={1}
        placeholder={asks}
        value={text}
        aria-describedby={`${ids.scope} ${ids.status}`}
        // A key pressed with the caret nowhere lands here, as in the Studio's own composers (app/shortcuts.ts).
        data-typing-sink
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Esc leaves the field once it is empty, so the keys of the page are the page's again.
          if (e.key === 'Escape' && text === '') field.current?.blur()
          if (keyAction(e.key, e.shiftKey, e.nativeEvent.isComposing) !== 'send') return
          e.preventDefault()
          onSend()
        }}
      />
      <button
        type="submit"
        className="vc-send"
        aria-label={SEND_LABEL}
        disabled={!ready}
        data-busy={phase.kind === 'sending' || undefined}
      >
        <Icon name="send" />
      </button>
    </div>
  )
}

/** Over the field: who sees what is written; and what went out, while it goes and once it is received. */
const Head = ({ id, phase, out }: { id: string; phase: Phase; out: string | null }) => (
  <div className="vc-head">
    <p id={id} className="vc-scope">
      {SCOPE_LINE}
    </p>
    {out !== null && (
      <p className="vc-out" data-out={phase.kind}>
        <span className="vc-out-words">{out}</span>
        {phase.kind === 'sent' && <Tick />}
      </p>
    )}
  </div>
)

/** Where how it goes is said elsewhere, that is told as it changes. */
function useGoes(
  onGoes: Props['onGoes'],
  { phase, out, send }: Pick<ReturnType<typeof useComposer>, 'phase' | 'out' | 'send'>,
) {
  const latest = useRef(send)
  latest.current = send
  const going = phase.kind === 'sending' ? out : null
  useEffect(() => onGoes?.({ phase, going, send: () => void latest.current() }), [onGoes, phase, going])
  return onGoes ? { phase: IDLE, out: null } : { phase, out }
}

interface Ways extends Pick<ReturnType<typeof useComposer>, 'text' | 'change' | 'send'> {
  can: boolean
  takes: Props['takes']
  ready: boolean
  field: RefObject<HTMLTextAreaElement | null>
}
/** What is written is sent, and what is heard is in the field, but where it is done at once where it is asked. */
const goesBy = ({ text, change, send, ready, can, takes, field }: Ways) => ({
  onSend: () => {
    if (ready && takes?.(text.trim())) change('')
    else if (can) void send()
  },
  onHeard: (heard: string) => {
    if (!takes?.(heard)) change(text ? `${text} ${heard}` : heard)
    field.current?.focus()
  },
})

export function Composer({
  account,
  name,
  token,
  epoch,
  onOpenPersonal,
  onWords,
  beside,
  onGoes,
  talks = false,
  can = true,
  takes,
  mic,
}: Props) {
  const { text, phase, out, change, send } = useComposer({ account, name, token, epoch })
  useEffect(() => onWords?.(text), [text, onWords])
  const field = useRef<HTMLTextAreaElement>(null)
  const scope = useId()
  const status = useId()
  const ready = can && canSend({ epoch, text, phase })
  const { onSend, onHeard } = goesBy({ text, change, send, ready, can, takes, field })
  const seen = useGoes(onGoes, { phase, out, send })
  useShortcuts(NO_KEYS)
  return (
    <form
      className="vc"
      data-composer="ready"
      onSubmit={(e) => {
        e.preventDefault()
        onSend()
        field.current?.focus()
      }}
    >
      <Head id={scope} {...seen} />
      <Pill
        field={field}
        ids={{ scope, status }}
        text={text}
        phase={phase}
        ready={ready}
        beside={[beside, mic?.(onHeard)]}
        asks={asksFor(can, talks)}
        onChange={change}
        onSend={onSend}
      />
      <Status
        id={status}
        phase={seen.phase}
        over={overBy(text)}
        ready={ready}
        onSend={onSend}
        onOpenPersonal={onOpenPersonal}
      />
    </form>
  )
}
