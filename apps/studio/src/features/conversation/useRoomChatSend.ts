import { useLayoutEffect, useRef, useState } from 'react'
import type { Snapshot, SophiaPresence } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import type { ProjectRoom } from '../voice/useProjectRoom.ts'
import { DELIVERY_NOT_CONFIRMED } from './chat-view.ts'
import { EMPTY_ROOM_DRAFT, sameRoomTarget, type RoomDraft, type RoomDraftTarget } from './discussion-view.ts'
import { useTypedDelivery } from './useTypedDelivery.ts'

interface Props {
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  room: ProjectRoom
  draft: RoomDraft
  onDraft: (draft: RoomDraft, expected?: RoomDraft) => void
  member: boolean
}

function liveTarget(presence: SophiaPresence | undefined) {
  if (!presence?.exchangeId || presence.inputEpoch === null) return null
  return { recipient: 'sophia', exchangeId: presence.exchangeId, inputEpoch: presence.inputEpoch } as const
}

function liveAdmission({ room, snapshot, member }: Props) {
  const presence = snapshot?.room.sophia
  const me = room.participants.find((p) => p.local)?.identity
  const mine = me !== undefined && presence?.inputActorId === me
  return {
    presence,
    mine,
    currentTarget: liveTarget(presence),
    ready: member && room.status === 'live' && presence?.exchange === 'open' && presence.voice === 'ready' && mine,
  }
}

interface LiveDraft {
  active: boolean
  ready: boolean
  room: ProjectRoom
  draft: RoomDraft
  currentTarget: RoomDraftTarget | null
}

function revalidated(original: LiveDraft, latest: LiveDraft) {
  return (
    latest.ready &&
    latest.room.call === original.room.call &&
    latest.draft === original.draft &&
    sameRoomTarget(latest.currentTarget, original.draft.target) &&
    navigator.onLine
  )
}

async function sendLiveDraft(
  original: LiveDraft,
  current: () => LiveDraft,
  delivery: ReturnType<typeof useTypedDelivery>,
  onDraft: Props['onDraft'],
) {
  const { room, draft } = original
  const target = draft.target
  if (target?.recipient !== 'sophia' || target.exchangeId === null) return null
  let attempted: string | null = null
  try {
    await room.setTextMode(true)
    if (!revalidated(original, current())) return 'Your draft is held for its original exchange.'
    attempted = crypto.randomUUID()
    delivery.keep({ id: attempted, exchangeId: target.exchangeId })
    onDraft(EMPTY_ROOM_DRAFT, draft)
    await current().room.sendChat({
      kind: 'input',
      id: attempted,
      exchangeId: target.exchangeId,
      inputEpoch: target.inputEpoch,
      text: draft.text.trim(),
    })
    return null
  } catch (e: unknown) {
    const text = e instanceof Error ? e.message : DELIVERY_NOT_CONFIRMED
    if (attempted && text !== DELIVERY_NOT_CONFIRMED && current().active) {
      delivery.forget(attempted)
      onDraft(draft, EMPTY_ROOM_DRAFT)
    }
    return text
  }
}

export function useRoomChatSend(props: Props, replySelected: boolean) {
  const { room, draft, onDraft } = props
  const observed = liveAdmission(props)
  const admission = { ...observed, ready: observed.ready && !replySelected }
  const delivery = useTypedDelivery(props.projectId, props.identity, room.chat)
  const [sending, setSending] = useState(false)
  const pressing = useRef(false)
  const [error, setError] = useState<{ text: string; call: number } | null>(null)
  const busy = sending || room.chat.some((t) => t.state === 'sending' || t.state === 'responding')
  const original = { ...admission, room, draft, active: true }
  const now = useRef(original)
  useLayoutEffect(() => {
    now.current = original
    return () => {
      now.current = { ...original, active: false, ready: false }
    }
  })
  const send = async () => {
    if (busy || pressing.current || !draft.text.trim() || !revalidated(original, now.current)) return
    pressing.current = true
    setSending(true)
    setError(null)
    try {
      const text = await sendLiveDraft(original, () => now.current, delivery, onDraft)
      if (text) setError({ text, call: room.call })
    } finally {
      pressing.current = false
      setSending(false)
    }
  }
  return { ...admission, busy, error: error?.call === room.call ? error.text : null, send, delivery }
}
