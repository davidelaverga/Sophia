// The person's arrangement of Home's cards, held for the page and kept for the account (desk.ts).
import { useCallback, useMemo, useState } from 'react'
import { deskOrder, isArranged, keepDesk, readDesk, swapped } from './desk.ts'
import type { DeskStorage } from './desk.ts'

const NOWHERE: DeskStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }

/** The browser's own store; a browser that refuses it keeps the arrangement for this page only. */
function storage(): DeskStorage {
  try {
    return window.localStorage
  } catch {
    return NOWHERE
  }
}

export function useDesk<T extends { readonly id: string }>(account: string, front: readonly T[]) {
  const [kept, setKept] = useState<readonly string[]>(() => readDesk(storage(), account))
  const ordered = useMemo(() => deskOrder(front, kept), [front, kept])
  const keep = useCallback(
    (ids: readonly string[]) => {
      keepDesk(storage(), account, ids)
      setKept(ids)
    },
    [account],
  )
  const swap = useCallback(
    (a: string, b: string) => {
      keep(
        swapped(
          ordered.map((card) => card.id),
          a,
          b,
        ),
      )
    },
    [keep, ordered],
  )
  const reset = useCallback(() => {
    keep([])
  }, [keep])
  const arranged = useMemo(() => isArranged(front, kept), [front, kept])
  return { ordered, swap, reset, arranged }
}
