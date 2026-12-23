// The figures at the table (docs/plans/table-figures.md): they look at who speaks, or at Sophia's light while she does.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { lookBeside, type Attends } from '../figure/alive.ts'
import { heardAt, sitting, type Lives } from '../figure/sitting.ts'
import type { Seated } from './people-view.ts'

export interface Table {
  seats: readonly Seated[]
  /** How loud someone in the call is now, 0…1. */
  level: (identity: string) => number
  /** Sophia is heard. */
  sophia: boolean
}

/** Up at her light, from the foot of the window. */
const UP = -0.2
const TO_HER = { least: 0.2, most: 0.56 }

function attends({ seats, level, sophia }: Table, id: string | undefined): Attends | null {
  const i = seats.findIndex((s) => s.figure === id)
  const seat = seats[i]
  if (!seat) return null
  const loud = seat.speaking && seat.voice !== null ? heardAt(level(seat.voice)) : null
  const speaks = seats.findIndex((s) => s.speaking)
  const { hand } = seat
  // Her light is at the left of the head of the window: who sits farther to the right turns more.
  const part = i / Math.max(1, seats.length - 1)
  if (sophia) return { yaw: -(TO_HER.least + (TO_HER.most - TO_HER.least) * part), pitch: UP, loud, hand }
  return { yaw: speaks < 0 ? 0 : lookBeside(speaks - i), pitch: 0, loud, hand }
}

/** `on`: someone at the table has a figure. */
export function useSeated(list: RefObject<HTMLElement | null>, table: Table, on: boolean) {
  const latest = useRef(table)
  useLayoutEffect(() => {
    latest.current = table
  })
  const lives = useRef<Lives>(new Map())
  useEffect(() => {
    const el = on ? list.current : null
    if (!el) return undefined
    return sitting(el, lives.current, { attends: (canvas) => attends(latest.current, canvas.dataset.figure) })
  }, [list, on])
}
