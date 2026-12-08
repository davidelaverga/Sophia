// The viewer-local draft store is loaded before sign-in. Keep the draft and its recipient independent of the room UI.
export type RoomDraftTarget =
  | { recipient: 'room'; replyTo: string | null }
  | ({ recipient: 'sophia' } & ({ exchangeId: string; inputEpoch: number } | { exchangeId: null; inputEpoch: null }))

export interface RoomDraft {
  text: string
  target: RoomDraftTarget | null
}

export const SOPHIA_WITHOUT_EXCHANGE: RoomDraftTarget = { recipient: 'sophia', exchangeId: null, inputEpoch: null }

export const EMPTY_ROOM_DRAFT: RoomDraft = { text: '', target: null }

export function sameRoomTarget(left: RoomDraftTarget | null, right: RoomDraftTarget | null): boolean {
  if (left?.recipient === 'room') return right?.recipient === 'room' && left.replyTo === right.replyTo
  if (left?.recipient === 'sophia')
    return right?.recipient === 'sophia' && left.exchangeId === right.exchangeId && left.inputEpoch === right.inputEpoch
  return right === null
}
