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
import { changeNativeTab, readNativeTab, type NativeTab } from './native-design-tab.ts'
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

function pendingForTarget(record: NativeTab<HeldFeedback>, target: Scope['target']): HeldFeedback | null {
  return record.kind === 'pending' &&
    sameTarget(record.body.target, { ...target, sectionId: record.body.target.sectionId })
    ? record
    : null
}

function settleFeedback(at: HeldAt, intent: HeldFeedback): HeldFeedback | null {
  const active = readNativeTab(at, feedbackTab)
  // The pending choice may change after the write starts. All submitted fields must still match.
  if (
    active.kind !== 'pending' ||
    active.key !== intent.key ||
    !sameTarget(active.body.target, intent.body.target) ||
    active.body.text !== intent.body.text ||
    active.draft?.words !== intent.draft?.words ||
    active.draft?.editId !== intent.draft?.editId
  )
    return null
  return changeNativeTab(at, active, null, feedbackTab) ? active : null
}

interface FeedbackChoice {
  id: string
  pendingKey?: string
}

function useFeedbackChoice(
  { at, target, visible }: Scope,
  list: ReturnType<typeof useFeedbackList>,
  record: NativeTab<HeldFeedback>,
) {
  const client = useQueryClient()
  const [unkeptChoice, setUnkeptChoice] = useState(false)
  const pending = pendingForTarget(record, target)
  const restored: FeedbackChoice | undefined = pending?.pickedFeedbackId
    ? { id: pending.pickedFeedbackId, pendingKey: pending.key }
    : undefined
  const choose = (id: string): FeedbackChoice | null => {
    const current = client.getQueryState(list.listKey)
    if (
      !visible ||
      fencedNow({ client, artifactId: target.artifactId }) ||
      current?.status !== 'success' ||
      current.fetchStatus !== 'idle' ||
      current.data !== list.list.data ||
      !list.items.some((item) => item.id === id)
    )
      return null
    const active = pendingForTarget(readNativeTab(at, feedbackTab), target)
    if (!active) {
      setUnkeptChoice(false)
      return { id }
    }
    const kept = changeNativeTab(at, active, { ...active, pickedFeedbackId: id }, feedbackTab)
    setUnkeptChoice(!kept)
    return kept ? { id, pendingKey: active.key } : null
  }
  return { restored, choose, unkeptChoice }
}

export type FeedbackSaved = (submitted: HeldFeedback, received: NativeStaticDesignFeedback) => void

export function useNativeDesignFeedback(props: Scope) {
  const { at, scope, target, visible } = props
  const list = useFeedbackList(props)
  const query = useQueryClient()
  const owner = { client: query, artifactId: target.artifactId }
  const { record, setRecord, sending, begin } = useNativeFollowUpTab(at, visible, feedbackTab)
  const [denied, setDenied] = useState(false)
  const choice = useFeedbackChoice(props, list, record)
  const write = async (intent: HeldFeedback, replay: boolean, saved: FeedbackSaved) => {
    if (fencedNow(owner)) return
    if (!pendingForTarget(intent, target)) return
    const finish = begin(intent)
    if (!finish) return
    setDenied(false)
    try {
      const received = await keepNativeDesignFeedback(scope, intent.key, intent.body)
      if (!matchesFeedback(received, scope, intent)) throw new Error('Unmatched feedback')
      const acknowledged = fencedNow(owner) ? null : settleFeedback(at, intent)
      if (acknowledged) {
        setRecord({ kind: 'empty' })
        saved(acknowledged, received)
        void query.invalidateQueries({ queryKey: list.listKey, exact: true })
      }
    } catch (error: unknown) {
      const refused = freshRefusal(error, replay)
      if (refused && settleFeedback(at, intent)) {
        setRecord({ kind: 'empty' })
        setDenied(true)
      }
    } finally {
      finish()
    }
  }
  const save = (body: NativeStaticDesignFeedbackStart, draft: FeedbackDraftWords, saved: FeedbackSaved) => {
    if (record.kind !== 'empty' || !canSendFeedback(body.text)) return
    void write({ kind: 'pending', key: crypto.randomUUID(), body, draft }, false, saved)
  }
  const retry = (saved: FeedbackSaved) => {
    if (record.kind === 'pending') void write(record, true, saved)
  }
  return { ...list, ...choice, record, sending, denied, save, retry }
}
