// Acknowledgement and project authorization are checked separately from the work's progress.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import type { MissionFrame } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import {
  readDesignTerms,
  readNativeDesign,
  startNativeDesign,
  type NativeDesignScope,
} from '../../api/native-static-design.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import {
  changeDesignTab,
  newDesign,
  readDesignTab,
  receiptOf,
  sameBrief,
  type PendingDesign,
} from './native-design-tab.ts'

export const TERMS_CHANGED = 'native_design_terms_changed'

function answerOf(error: unknown, replay: boolean) {
  if (error instanceof ApiError && error.code === TERMS_CHANGED) return 'terms-changed'
  if (!replay && error instanceof ApiError && error.retry !== 'same_admission_key' && error.status < 500)
    return 'refused'
  return 'unknown'
}

/** The receipt route uses this response when the acknowledged request can no longer be read. */
const receiptGone = (error: unknown) => error instanceof ApiError && error.status === 422 && error.code === 'not_found'

type Notice = ReturnType<typeof answerOf> | null

interface Props {
  at: HeldAt
  scope: NativeDesignScope
  brief: MissionFrame | null
  active: boolean
}

function useDesignReads({ at, scope, brief, active }: Props, id: string | null, empty: boolean) {
  const base = ['native-static-design', at.account, at.project]
  const receiptKey = [...base, 'receipt', id]
  const client = useQueryClient()
  const terms = useQuery({
    queryKey: [...base, 'terms', brief?.decisionId, brief?.revision, brief?.sha256],
    queryFn: ({ signal }) => readDesignTerms(scope, signal),
    enabled: active && empty && brief !== null,
    gcTime: 0,
    retry: false,
  })
  const receipt = useQuery({
    queryKey: receiptKey,
    queryFn: ({ signal }) => (id ? readNativeDesign(scope, id, signal) : Promise.reject(new Error('No request'))),
    enabled: active && id !== null,
    gcTime: 0,
    retry: false,
  })

  const withdrawn = !receipt.isFetching && receipt.isError && receiptGone(receipt.error)
  const stillWithdrawn = () => {
    const latest = client.getQueryState(receiptKey)
    return latest?.fetchStatus === 'idle' && latest.status === 'error' && receiptGone(latest.error)
  }
  return { terms, receipt, withdrawn, stillWithdrawn }
}

export function useNativeDesign({ at, scope, brief, active }: Props) {
  const [record, setRecord] = useState(() => readDesignTab(at))
  const [notice, setNotice] = useState<Notice>(null)
  const [sending, setSending] = useState(false)
  const locked = useRef(false)
  const id = record.kind === 'receipt' ? record.id : null
  const { terms, receipt, withdrawn, stillWithdrawn } = useDesignReads(
    { at, scope, brief, active },
    id,
    record.kind === 'empty',
  )

  const reconcile = async (intent: PendingDesign, replay: boolean) => {
    if (!active || locked.current) return
    if (!changeDesignTab(at, record, intent)) {
      setRecord({ kind: 'blocked' })
      return
    }
    locked.current = true
    setSending(true)
    setRecord(intent)
    setNotice(null)
    try {
      const accepted = await startNativeDesign(scope, intent.key, intent.body)
      if (!receiptOf(intent, accepted)) throw new Error('Unmatched native design receipt')
      const next = { kind: 'receipt', id: accepted.id } as const
      if (changeDesignTab(at, intent, next)) setRecord(next)
    } catch (error: unknown) {
      const answer = answerOf(error, replay)
      setNotice(answer)
      if (answer !== 'unknown' && changeDesignTab(at, intent, null)) setRecord({ kind: 'empty' })
    } finally {
      locked.current = false
      setSending(false)
    }
  }
  const start = (confirmed: string) => {
    const ready = terms.data
    if (
      !brief ||
      record.kind !== 'empty' ||
      terms.isFetching ||
      !terms.isSuccess ||
      ready?.state !== 'ready' ||
      !sameBrief(brief, ready.brief)
    )
      return
    if (confirmed === ready.termsId) void reconcile(newDesign(brief, ready.resource.grantId, ready.termsId), false)
  }
  const retry = () => {
    if (record.kind === 'pending') void reconcile(record, true)
  }
  const forget = () => {
    if (record.kind !== 'receipt' || !changeDesignTab(at, record, null)) return false
    setRecord({ kind: 'empty' })
    return true
  }
  const dismissWithdrawn = () => active && stillWithdrawn() && forget()
  const confirmed = receipt.isSuccess && !receipt.isFetching && receipt.data.id === id ? receipt.data : null
  return { record, notice, sending, terms, receipt, confirmed, start, retry, forget, withdrawn, dismissWithdrawn }
}
