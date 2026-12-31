// The person's arrangement of Home's cards, held for the page and kept for the account (desk.ts).
import { useCallback, useMemo, useState } from 'react'
import { deskOrder, isArranged, keepDesk, keepSpots, readDesk, readSpots, swapped } from './desk.ts'
import type { DeskStorage, Spots } from './desk.ts'
import type { Spot } from './scatter.ts'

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
  const [spots, setSpots] = useState<Spots>(() => readSpots(storage(), account))
  const ordered = useMemo(() => deskOrder(front, kept), [front, kept])
  const leave = useCallback(
    (id: string, at: Spot) => {
      const all = front.map((card) => card.id)
      setSpots((was) => keepSpots(storage(), account, { ...was, [id]: at }, all))
    },
    [account, front],
  )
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
    setSpots(keepSpots(storage(), account, {}, []))
  }, [keep, account])
  const arranged = useMemo(
    () => isArranged(front, kept) || front.some((card) => spots[card.id] !== undefined),
    [front, kept, spots],
  )
  return { ordered, swap, spots, leave, reset, arranged }
}
