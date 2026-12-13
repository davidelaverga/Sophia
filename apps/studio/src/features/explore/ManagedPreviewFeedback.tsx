import { useEffect, useId, useState } from 'react'
import { type ExploreFeedbackScope } from '../../api/managed-explore.ts'
import { keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { PREVIEW_FEEDBACK_LIMIT } from '../../app/preview-feedback-draft.ts'
import { useMounted } from '../../app/useMounted.ts'
import type { DisplayedExploreView } from './PrototypePreview.tsx'
import {
  decodePreviewDraft,
  feedbackWordsAllowed,
  remainingPreviewDraft,
  SUBMITTED_FEEDBACK_LIMIT,
  type PreviewDraft,
} from './preview-feedback-tab.ts'
import { NativeInteractiveRevision, type NativeInteractiveRevisionContext } from './NativeInteractiveRevision.tsx'
import { SavedPreviewFeedback } from './SavedPreviewFeedback.tsx'
import { useManagedPreviewFeedback } from './useManagedPreviewFeedback.ts'

interface Props {
  at: HeldAt
  scope: ExploreFeedbackScope
  number: number
  proof: DisplayedExploreView | null
  offered: boolean
  readReady: boolean
  authorized: () => boolean
  mayKeep: () => boolean
  requestChange: ((words: string) => void) | undefined
  revisionDisabled: boolean
  onReopen: () => void
  revision?: NativeInteractiveRevisionContext | undefined
}

type Feedback = ReturnType<typeof useManagedPreviewFeedback>

function usePreviewDraft({ at, readReady, mayKeep }: Props, feedback: Feedback) {
  const [stored, setDraft] = useState<PreviewDraft | null>(() =>
    readReady ? decodePreviewDraft(readTabDrafts(at)) : null,
  )
  const draft = remainingPreviewDraft(stored, feedback.record)
  const mounted = useMounted()
  useEffect(() => {
    if (stored === null && readReady) setDraft(decodePreviewDraft(readTabDrafts(at)))
    else if (draft !== stored) setDraft(draft)
  }, [at, draft, readReady, stored])
  const keep = (current: PreviewDraft) => {
    setDraft(current)
    keepTabDrafts(at, current.words ? current : null)
  }
  return {
    words: draft?.words ?? '',
    ready: draft !== null,
    edit: (words: string) => {
      if (mounted.current && draft !== null && mayKeep() && feedback.mayEdit())
        keep({ words, editId: crypto.randomUUID() })
    },
    save: () => {
      if (!draft || !mounted.current || !mayKeep() || !feedback.maySend() || !feedbackWordsAllowed(draft.words)) return
      const submitted = { ...draft, editId: draft.editId ?? crypto.randomUUID() }
      if (!draft.editId) keep(submitted)
      void feedback.save(submitted)
    },
  }
}

const newFeedbackReady = (proof: Props['proof'], words: string) => !!proof?.viewId && feedbackWordsAllowed(words)
const canUseFeedback = ({ read, unavailable }: Feedback) => !unavailable && read.isSuccess && !read.isFetching

function SaveFeedbackButton({ feedback, proof, words }: Pick<Props, 'proof'> & { feedback: Feedback; words: string }) {
  const pending = feedback.record.kind === 'pending'
  const submitting = feedback.sending || feedback.checkingView
  const blocked =
    !canUseFeedback(feedback) ||
    submitting ||
    feedback.record.kind === 'blocked' ||
    !feedback.compatible ||
    feedback.needsReopen
  const ready = !blocked && (pending || newFeedbackReady(proof, words))
  const label = pending ? 'Check original feedback' : 'Save feedback'
  return (
    <button className="pill" type="submit" aria-disabled={!ready || undefined}>
      {submitting ? 'Saving feedback…' : label}
    </button>
  )
}

function FeedbackEditor(props: Props & { feedback: Feedback }) {
  const { number, requestChange, revisionDisabled, proof, offered, feedback } = props
  const { words, ready, edit, save } = usePreviewDraft(props, feedback)
  const id = useId()
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (feedback.record.kind === 'pending') feedback.retry()
        else save()
      }}
    >
      <label htmlFor={id}>Feedback on v{number}</label>
      <textarea
        id={id}
        rows={2}
        maxLength={PREVIEW_FEEDBACK_LIMIT}
        disabled={!ready}
        value={words}
        onChange={(event) => edit(event.target.value)}
      />
      {offered && (
        <p className="muted">
          Whole version · {Array.from(words).length.toLocaleString()} of {SUBMITTED_FEEDBACK_LIMIT.toLocaleString()}{' '}
          characters
        </p>
      )}
      {offered && <SaveFeedbackButton feedback={feedback} proof={proof} words={words} />}
      {requestChange && (
        <button
          className="pill"
          type="button"
          disabled={revisionDisabled || !words.trim()}
          onClick={() => requestChange(words)}
        >
          Request a change
        </button>
      )}
    </form>
  )
}

function FeedbackStatus({ feedback, onReopen }: { feedback: Feedback; onReopen: () => void }) {
  const { read, record, sending } = feedback
  if (feedback.denied)
    return (
      <p role="status">
        Feedback is unavailable.{' '}
        <button className="text-button" type="button" onClick={() => void read.refetch()}>
          Check access
        </button>
      </p>
    )
  if (feedback.unavailable || read.isError)
    return (
      <p role="status">
        Feedback couldn’t be read.{' '}
        <button className="text-button" type="button" onClick={() => void read.refetch()}>
          Try again
        </button>
      </p>
    )
  if (record.kind === 'blocked' || !feedback.compatible)
    return <p role="status">This tab couldn’t keep or read the request. Feedback is on hold.</p>
  if (record.kind === 'pending' && !sending) return <p role="status">Not confirmed.</p>
  if (feedback.needsReopen)
    return (
      <p role="status">
        Feedback wasn’t saved.{' '}
        <button className="text-button" type="button" onClick={onReopen}>
          Reopen this version
        </button>
      </p>
    )
  return null
}

function savedFeedbackItems({ read, record, acknowledged }: Feedback) {
  const fromHistory = read.isSuccess ? read.data : []
  return acknowledged &&
    record.kind === 'receipt' &&
    acknowledged.id === record.id &&
    !fromHistory.some(({ id }) => id === acknowledged.id)
    ? [acknowledged, ...fromHistory]
    : fromHistory
}

export function ManagedPreviewFeedback(props: Props) {
  const feedback = useManagedPreviewFeedback(props)
  const onReopen = () => {
    feedback.reset()
    props.onReopen()
  }
  const { record, acknowledged } = feedback
  const denied = feedback.denied
  const canShowSaved = !denied && !feedback.unavailable && props.authorized()
  const saved = canShowSaved ? savedFeedbackItems(feedback) : []
  const recent = saved.find(({ id }) => record.kind === 'receipt' && id === record.id) ?? saved[0]
  return (
    <>
      {!denied && <FeedbackEditor {...props} feedback={feedback} />}
      <FeedbackStatus feedback={feedback} onReopen={onReopen} />
      {canShowSaved && acknowledged && (
        <p role="status" className="sr-only">
          Feedback saved on version {props.number}.
        </p>
      )}
      {canShowSaved &&
        (props.revision ? (
          <NativeInteractiveRevision
            {...props.revision}
            saved={saved}
            recent={recent}
            hasSavedReceipt={(item) => {
              const current = feedback.current()
              return (
                current?.status === 'success' &&
                current.data?.some(
                  ({ id, text, target }) =>
                    id === item.id && text === item.text && target.viewId === item.target.viewId,
                ) === true
              )
            }}
          />
        ) : (
          <SavedPreviewFeedback number={props.number} items={saved} recent={recent} />
        ))}
    </>
  )
}
