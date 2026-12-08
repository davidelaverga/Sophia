import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type {
  NativeStaticDesignFeedback,
  NativeStaticDesignFeedbackAddress,
  NativeStaticDesignFeedbackStart,
} from '@sophia/contracts'
import {
  listNativeDesignFeedback,
  keepNativeDesignFeedback,
  type NativeDesignRevisionScope,
} from '../../api/native-static-design-revision.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { useReportFence, fencedNow } from '../artifacts/report-read.ts'
import { changeNativeTab } from './native-design-tab.ts'
import {
  feedbackTab,
  canSendFeedback,
  canonicalFeedbackBody,
  freshRefusal,
  sameTarget,
  type HeldFeedback,
  type FeedbackDraftWords,
} from './native-design-followup-tab.ts'
import { useNativeFollowUpTab } from './useNativeFollowUpTab.ts'

interface Scope {
  at: HeldAt
  scope: NativeDesignRevisionScope
  target: Omit<NativeStaticDesignFeedbackAddress, 'sectionId'>
  visible: boolean
}

function useFeedbackList(props: Scope) {
  const { at, target, visible, scope } = props
  const listKey = ['native-design-feedback', at.account, at.project, target.versionId, target.renditionSha256]
  const refused = useReportFence(target.artifactId)
  const list = useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) => listNativeDesignFeedback(scope, signal),
    enabled: visible && !refused,
    retry: false,
    gcTime: 0,
  })
  const sources =
    list.isSuccess && !list.isFetching && !refused
      ? list.data.filter(
          (item) =>
            item.baseRequestId === scope.requestId &&
            sameTarget(item.target, { ...target, sectionId: item.target.sectionId }),
        )
      : []
  return { refused, listKey, list, items: sources }
}

const matchesFeedback = (
  received: NativeStaticDesignFeedback,
  scope: NativeDesignRevisionScope,
  intent: HeldFeedback,
) =>
  received.baseRequestId === scope.requestId &&
  sameTarget(received.target, intent.body.target) &&
  received.text === canonicalFeedbackBody(intent.body.text)

export function useNativeDesignFeedback(props: Scope) {
  const { at, scope, target, visible } = props
  const list = useFeedbackList(props)
  const query = useQueryClient()
  const owner = { client: query, artifactId: target.artifactId }
  const { record, setRecord, sending, begin } = useNativeFollowUpTab(at, visible, feedbackTab)
  const [denied, setDenied] = useState(false)
  const write = async (intent: HeldFeedback, replay: boolean, saved: (submitted: HeldFeedback) => void) => {
    if (fencedNow(owner)) return
    if (!sameTarget(intent.body.target, { ...target, sectionId: intent.body.target.sectionId })) return
    const finish = begin(intent)
    if (!finish) return
    setDenied(false)
    try {
      const received = await keepNativeDesignFeedback(scope, intent.key, intent.body)
      if (!matchesFeedback(received, scope, intent)) throw new Error('Unmatched feedback')
      if (!fencedNow(owner) && changeNativeTab(at, intent, null, feedbackTab)) {
        setRecord({ kind: 'empty' })
        saved(intent)
        void query.invalidateQueries({ queryKey: list.listKey, exact: true })
      }
    } catch (error: unknown) {
      const refused = freshRefusal(error, replay)
      if (refused && changeNativeTab(at, intent, null, feedbackTab)) {
        setRecord({ kind: 'empty' })
        setDenied(true)
      }
    } finally {
      finish()
    }
  }
  const save = (
    body: NativeStaticDesignFeedbackStart,
    draft: FeedbackDraftWords,
    saved: (submitted: HeldFeedback) => void,
  ) => {
    if (record.kind !== 'empty' || !canSendFeedback(body.text)) return
    void write({ kind: 'pending', key: crypto.randomUUID(), body, draft }, false, saved)
  }
  const retry = (saved: (submitted: HeldFeedback) => void) => {
    if (record.kind === 'pending') void write(record, true, saved)
  }
  return { ...list, record, sending, denied, save, retry }
}
