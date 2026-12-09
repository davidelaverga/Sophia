import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type {
  MissionFrame,
  NativeStaticDesignFeedback,
  NativeStaticDesignRevisionPreflight,
  NativeStaticDesignRevisionReceipt,
} from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import {
  quoteNativeDesignRevision,
  readNativeDesignRevision,
  startNativeDesignRevision,
  type NativeDesignRevisionScope,
} from '../../api/native-static-design-revision.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { changeNativeTab, sameBrief } from './native-design-tab.ts'
import { freshRefusal, revisionTab, sameTarget, type PendingRevision } from './native-design-followup-tab.ts'
import { useNativeFollowUpTab } from './useNativeFollowUpTab.ts'

type Ready = Extract<NativeStaticDesignRevisionPreflight, { state: 'ready' }>

interface Props {
  at: HeldAt
  scope: NativeDesignRevisionScope
  feedback: NativeStaticDesignFeedback | undefined
  brief: MissionFrame | null
  visible: boolean
}

export const TERMS_CHANGED = 'native_design_terms_changed'

export function followUpAt(at: HeldAt, requestId: string, operation: 'feedback' | 'revision'): HeldAt {
  return { ...at, project: JSON.stringify([at.project, requestId, operation]) }
}

const holds = (a: Ready['target'], b: Ready['target']) => sameTarget(a, b) && a.sectionSha256 === b.sectionSha256

function sameQuote(ready: Ready, brief: MissionFrame, feedback: NativeStaticDesignFeedback) {
  return ready.feedbackId === feedback.id && sameBrief(brief, ready.brief) && holds(ready.target, feedback.target)
}

function acceptedAs(intent: PendingRevision, accepted: NativeStaticDesignRevisionReceipt, requestId: string) {
  return (
    accepted.baseRequestId === requestId &&
    accepted.feedbackId === intent.body.feedbackId &&
    accepted.termsId === intent.body.termsId &&
    accepted.resource.grantId === intent.body.grantId &&
    holds(accepted.target, intent.target) &&
    accepted.brief.revision === intent.brief.revision &&
    accepted.brief.decisionId === intent.brief.decisionId &&
    accepted.brief.sourceId === intent.brief.sourceId &&
    accepted.brief.sha256 === intent.brief.sha256
  )
}

function revisionIntent(quote: Ready): PendingRevision {
  return {
    kind: 'pending',
    key: crypto.randomUUID(),
    target: quote.target,
    brief: quote.brief,
    body: {
      feedbackId: quote.feedbackId,
      briefRevision: quote.brief.revision,
      decisionId: quote.brief.decisionId,
      grantId: quote.resource.grantId,
      termsId: quote.termsId,
    },
  }
}

function currentQuote(
  value: NativeStaticDesignRevisionPreflight | null,
  brief: MissionFrame | null,
  feedback: NativeStaticDesignFeedback | undefined,
) {
  return value?.state === 'ready' && brief && feedback && sameQuote(value, brief, feedback) ? value : null
}

function useRevisionTerms({ at, scope, feedback, brief, visible }: Props, requested: boolean) {
  const quote = useQuery({
    queryKey: [
      'native-design-revision-quote',
      at.account,
      at.project,
      feedback?.id,
      brief?.decisionId,
      brief?.revision,
      brief?.sha256,
    ],
    queryFn: ({ signal }) => {
      if (!feedback || !brief) throw new Error('No current revision context')
      return quoteNativeDesignRevision(
        scope,
        { feedbackId: feedback.id, briefRevision: brief.revision, decisionId: brief.decisionId },
        signal,
      )
    },
    enabled: visible && requested && !!feedback && !!brief,
    retry: false,
    gcTime: 0,
  })
  const value = quote.isSuccess && !quote.isFetching ? quote.data : null
  const ready = currentQuote(value, brief, feedback)
  return { quote, ready }
}

function useRevisionReceipt({ at, scope, visible }: Props, id: string | null) {
  const client = useQueryClient()
  const key = ['native-design-revision-receipt', at.account, at.project, id]
  const read = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => {
      if (!id) throw new Error('No revision receipt')
      return readNativeDesignRevision(scope, id, signal)
    },
    enabled: visible && id !== null,
    retry: false,
    gcTime: 0,
  })
  const receipt =
    read.isSuccess && !read.isFetching && read.data.id === id && read.data.baseRequestId === scope.requestId
      ? read.data
      : null
  const currentReceipt = (shown: NativeStaticDesignRevisionReceipt) => {
    const current = client.getQueryState(key)
    return (
      visible &&
      shown === receipt &&
      current?.status === 'success' &&
      current.fetchStatus === 'idle' &&
      current.data === shown
    )
  }
  return { read, receipt, currentReceipt }
}

function useRevisionWrite({ at, scope, visible }: Props) {
  const { record, setRecord, sending, begin } = useNativeFollowUpTab(at, visible, revisionTab)
  const [notice, setNotice] = useState<'changed' | 'refused' | null>(null)
  const execute = async (intent: PendingRevision, replay: boolean) => {
    const finish = begin(intent)
    if (!finish) return
    setNotice(null)
    try {
      const accepted = await startNativeDesignRevision(scope, intent.key, intent.body)
      if (!acceptedAs(intent, accepted, scope.requestId)) throw new Error('Unmatched revision receipt')
      const next = { kind: 'receipt', id: accepted.id } as const
      if (changeNativeTab(at, intent, next, revisionTab)) setRecord(next)
    } catch (error: unknown) {
      const changed = error instanceof ApiError && error.code === TERMS_CHANGED
      const refused = freshRefusal(error, replay)
      if ((changed || refused) && changeNativeTab(at, intent, null, revisionTab)) {
        setNotice(changed ? 'changed' : 'refused')
        setRecord({ kind: 'empty' })
      }
    } finally {
      finish()
    }
  }
  const forget = (id: string) => {
    if (record.kind !== 'receipt' || record.id !== id || !changeNativeTab(at, record, null, revisionTab)) return false
    setRecord({ kind: 'empty' })
    return true
  }
  return { record, sending, notice, execute, forget }
}

export function useNativeDesignRevision(props: Props) {
  const [requested, request] = useState(false)
  const write = useRevisionWrite(props)
  const terms = useRevisionTerms(props, requested && write.record.kind === 'empty')
  const result = useRevisionReceipt(props, write.record.kind === 'receipt' ? write.record.id : null)
  const check = () => {
    if (requested) void terms.quote.refetch()
    else request(true)
  }
  const start = (confirmed: string) => {
    if (!requested || write.record.kind !== 'empty' || !terms.ready || confirmed !== terms.ready.termsId) return
    request(false)
    void write.execute(revisionIntent(terms.ready), false)
  }
  const retry = () => {
    if (write.record.kind === 'pending') void write.execute(write.record, true)
  }
  const forget = (shown: NativeStaticDesignRevisionReceipt) => {
    if (result.currentReceipt(shown) && write.forget(shown.id)) request(false)
  }
  return { ...write, ...terms, ...result, requested, check, start, retry, forget }
}
