import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, type RefObject } from 'react'
import type { WorkspaceActionReadinessV1 } from '@sophia/contracts'
import { Icon } from '@sophia/ui'
import {
  startConversation,
  type ConversationAsk,
  type ConversationStarted,
  type ConversationSummary,
} from '../../api/conversations.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { usesAddressedInput } from '../../app/vision.ts'
import { artifactWords, useConversationArtifact, visibleArtifact } from './conversation-artifact.ts'
import { useOnline } from '../personal/online.ts'
import { WorkRecipient, workDestination } from './WorkRecipient.tsx'
import { finchReplyTeamOnly } from './finch-work-reply.ts'
import { writeFailure } from './ConversationComposer.tsx'
import { HeldConversationRetry } from './HeldConversationRetry.tsx'
import { useComposerMentions } from './composer-mentions.tsx'
import { firstWords } from './conversation-list.ts'
import { briefNow, contextQuery } from './decide.ts'
import { isAddressedWrite, useHeldWrite, type Held } from './held-write.ts'
import { askOf, QUESTION_LIMIT, sameQuestion, startable, startersOf } from './new-conversation.ts'
import { sameQuestionLine } from './same-question-view.ts'
import { START, useKept } from './talk-store.ts'

/** How long a conversation's question may be. */
export const QUESTION_MAX = QUESTION_LIMIT

interface Props {
  projectId: string
  identity: Identity
  me: string
  writer: boolean | undefined
  /** The form's words, kept by the view while the form is away. */
  fields: ConversationAsk
  artifactVersionId: string | null
  onClearArtifact: () => void
  cursor: string | undefined
  onFields: (next: ConversationAsk) => void
  held: Held<ConversationAsk> | null
  onHeld: (next: Held<ConversationAsk> | null) => void
  /** The refusal that answered the last Start, kept by the view. */
  refused: string | null
  onRefused: (words: string | null) => void
  onStarted: (started: ConversationStarted, ask: ConversationAsk) => void
  onCancel: () => void
  /** The saved-text notice, before the reader's first message in the project; null after it. */
  notice: string | null
  readiness: WorkspaceActionReadinessV1
  checking: boolean
  current: boolean
  onCheck: () => void
  /** The conversations here, for the one that already asks the question (docs/plans/same-question.md). */
  conversations: readonly ConversationSummary[]
  /** Opens one of them instead of starting another. */
  onOpenExisting: (conversationId: string) => void
}

type RetryProps = Pick<Props, 'projectId' | 'identity' | 'me' | 'onHeld' | 'onStarted' | 'refused' | 'onRefused'> & {
  held: Held<ConversationAsk>
}

export function HeldStartRetry({ projectId, identity, me, held, onHeld, onStarted, refused, onRefused }: RetryProps) {
  const slot = held.ask.artifactVersionId ?? null
  const mentions = useComposerMentions({ projectId, identity, me, conversationId: START, slot }, false, held)
  return (
    <HeldConversationRetry
      label="Start"
      held={held}
      onHeld={onHeld}
      refusal={{ words: refused, onWords: onRefused }}
      send={(key, ask) => startConversation(identity.token, projectId, key, ask)}
      onRecorded={(receipt, ask) => {
        mentions.clearIf(mentions.ids)
        onStarted(receipt, ask)
      }}
    />
  )
}

function useStartReceipt(props: Props, artifact: ReturnType<typeof useConversationArtifact>) {
  return useHeldWrite<ConversationAsk, ConversationStarted>(
    props.held,
    props.onHeld,
    (key, ask) =>
      startConversation(props.identity.token, props.projectId, key, ask).catch((error: unknown) => {
        if (ask.artifactVersionId) artifact.refresh()
        if (ask.askSophia) props.onCheck()
        throw error
      }),
    { words: props.refused, onWords: props.onRefused, say: writeFailure },
    isAddressedWrite(props.held),
  )
}

function startAsk(props: Props, addressed: boolean): ConversationAsk {
  const { held, fields } = props
  if (held) return held.ask
  const written = fields.title.trim() !== '' || fields.text.trim() !== ''
  return { ...fields, askSophia: fields.askSophia && (!addressed || written) }
}

function startAdmission(options: {
  props: Props
  online: boolean
  targetReady: boolean
  asked: ConversationAsk
  addressed: boolean
  retry: boolean
}) {
  const { props, online, targetReady, asked, addressed, retry } = options
  const admitted = props.writer === true && props.current && online && targetReady
  const destinationReady = !asked.askSophia || (!addressed && props.readiness.state === 'available')
  return admitted && destinationReady && (retry || startable(props.fields))
}

function startOutcome(
  write: ReturnType<typeof useStartReceipt>,
  artifact: ReturnType<typeof useConversationArtifact>,
  ready: boolean,
): string | null {
  if (!write.unknown) return write.refused
  if (artifact.versionId && !artifact.version) return 'Not confirmed. Retry when the original version is available.'
  return ready
    ? `Not confirmed: “${firstWords(write.unknown.title)}”. Retry uses the original request.`
    : 'Not confirmed. Retry when the original destination is available.'
}

function useStartWrite(props: Props, addressed: boolean, artifact: ReturnType<typeof useConversationArtifact>) {
  const { projectId, identity } = props
  const mentions = useComposerMentions(
    { projectId, conversationId: START, slot: artifact.versionId, me: props.me, identity },
    addressed && props.writer === true && artifact.ready,
    props.held,
  )
  const write = useStartReceipt(props, artifact)
  const online = useOnline()
  const shown = startAsk(props, addressed)
  const asked = askOf(shown)
  const retry = write.unknown !== null
  const ready = startAdmission({
    props,
    online,
    targetReady: artifact.ready && mentions.ready,
    asked,
    addressed,
    retry,
  })
  const go = async () => {
    if (write.busy || !ready) return
    const ask = write.unknown ?? asked
    const started = await write.run(
      addressed
        ? {
            ...asked,
            askSophia: false,
            addressingVersion: 1,
            mentions: mentions.ids,
            ...(artifact.versionId ? { artifactVersionId: artifact.versionId } : {}),
          }
        : asked,
    )
    if (started) {
      if (addressed) mentions.clearIf(mentions.ids)
      props.onStarted(started, ask)
    }
  }
  return {
    busy: write.busy,
    retry,
    online,
    fixed: write.busy || retry,
    shown,
    ready,
    go,
    words: startOutcome(write, artifact, ready),
    mentions: mentions.controls,
  }
}

/**
 * The proposals waiting to start from: the brief's pending, the same read as the context beside the conversations, and
 * only as it may show now (`briefNow`): none from a read set out before the latest refusal (PR #199 r4239851727).
 */
function useStarters(props: Props): string[] {
  const { projectId, identity } = props
  const brief = useQuery(contextQuery(projectId, identity))
  const { kept } = useKept(projectId, accountOf(identity))
  return startersOf(briefNow(brief.data, kept)?.pending, props.fields.title, QUESTION_MAX)
}

function useStartArtifact(props: Props, addressed: boolean) {
  const versionId = props.held?.ask.artifactVersionId ?? props.artifactVersionId
  return useConversationArtifact(props, versionId, addressed && props.writer === true)
}

export function NewConversation(props: Props) {
  const addressed = usesAddressedInput(props.held)
  const artifact = useStartArtifact(props, addressed)
  const write = useStartWrite(props, addressed, artifact)
  const slow = useSlow(write.busy)
  const said = write.words ?? (slow ? SLOW_NOTE : null)
  return (
    <form
      className="conv-new"
      aria-label="New conversation"
      onSubmit={(e) => {
        e.preventDefault()
        void write.go()
      }}
    >
      <h3>New conversation</h3>
      {props.notice && <p className="conv-note conv-notice">{props.notice}</p>}
      <WorkRecipient
        destination={workDestination(write.shown.askSophia)}
        readiness={props.readiness}
        teamOnly={addressed || finchReplyTeamOnly(props.readiness)}
        fixed={write.fixed}
        online={write.online}
        checking={props.checking}
        onChoose={(askSophia) => props.onFields({ ...props.fields, askSophia })}
        onCheck={props.onCheck}
      />
      <StartArtifact artifact={artifact} fixed={write.fixed} onClear={props.onClearArtifact} />
      {visibleArtifact(artifact) && (
        <>
          <StartFields {...props} shown={write.shown} fixed={write.fixed} />
          {write.mentions}
        </>
      )}
      <div className="conv-compose-acts">
        <button type="submit" className="pill" aria-disabled={!write.ready || write.busy || undefined}>
          {write.busy ? 'Starting…' : write.retry ? 'Start again with original request' : 'Start'}
        </button>
        <button
          type="button"
          className="text-button"
          aria-disabled={write.busy || undefined}
          onClick={() => !write.busy && props.onCancel()}
        >
          Cancel
        </button>
      </div>
      {said && (
        <p className="conv-note" role="alert">
          {said}
        </p>
      )}
    </form>
  )
}

function StartArtifact({
  artifact,
  fixed,
  onClear,
}: {
  artifact: ReturnType<typeof useConversationArtifact>
  fixed: boolean
  onClear: () => void
}) {
  if (!artifact.versionId) return null
  const words = artifactWords(artifact)
  return (
    <div className="conv-artifact">
      <p className="conv-note" role="status">
        {words}
      </p>
      {!fixed && (
        <button className="text-button" type="button" onClick={onClear}>
          Clear version
        </button>
      )}
    </div>
  )
}

function StartFields(props: Props & { shown: ConversationAsk; fixed: boolean }) {
  const { shown, fixed, onFields } = props
  const question = useRef<HTMLInputElement>(null)
  const starters = useStarters(props)
  useEffect(() => question.current?.focus(), [])
  const same = fixed || props.artifactVersionId ? null : sameQuestion(shown.title, props.conversations)
  return (
    <Fields
      {...{ question, shown, fixed }}
      starters={fixed ? [] : starters}
      onChange={(change) => onFields({ ...shown, ...change })}
      same={same && { title: same.title, open: () => props.onOpenExisting(same.id) }}
    />
  )
}

/**
 * The question (with the proposals waiting to start from under it), context if it helps, and «Ask Sophia»: as sent, and
 * not to be changed, while they are held.
 */
function Fields(props: {
  question: RefObject<HTMLInputElement | null>
  shown: ConversationAsk
  fixed: boolean
  starters: readonly string[]
  onChange: (change: Partial<ConversationAsk>) => void
  /** A conversation here that already asks it, and the press that opens it. */
  same: { title: string; open: () => void } | null
}) {
  const { question, shown, fixed, onChange } = props
  return (
    <>
      <label className="conv-field conv-question">
        <span className="field-label">Question</span>
        <input
          ref={question}
          maxLength={QUESTION_MAX}
          placeholder="What do you want to figure out?"
          value={shown.title}
          readOnly={fixed}
          onChange={(e) => onChange({ title: e.target.value })}
        />
      </label>
      {props.same && (
        <p className="conv-same" role="status">
          {sameQuestionLine(props.same.title).lead}{' '}
          <button type="button" className="text-button" onClick={props.same.open}>
            {sameQuestionLine(props.same.title).press}
            <Icon name="forward" size={12} />
          </button>
        </p>
      )}
      {props.starters.length > 0 && (
        <div className="conv-starters" role="group" aria-label="Start from what’s still open">
          {props.starters.map((s) => (
            <button key={s} type="button" onClick={() => onChange({ title: s })}>
              {s}
            </button>
          ))}
        </div>
      )}
      <label className="conv-field">
        <span className="field-label">Context, if it helps</span>
        <textarea rows={3} value={shown.text} readOnly={fixed} onChange={(e) => onChange({ text: e.target.value })} />
      </label>
    </>
  )
}
