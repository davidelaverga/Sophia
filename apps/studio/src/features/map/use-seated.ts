// The figures at the table (docs/plans/table-figures.md): they look at who speaks, or at Sophia's light while she does.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { lookBeside, type Attends } from '../figure/alive.ts'
import { heardAt, sitting, type Lives } from '../figure/sitting.ts'
import type { Seated } from './people-view.ts'
import type { Round } from './use-round.ts'

export interface Table {
  seats: readonly Seated[]
  /** How loud someone in the call is now, 0…1. */
  level: (identity: string) => number
  /** Sophia is heard. */
  sophia: boolean
  /** They sit in the room round what is set out. */
  round: Round | undefined
}

/** Up at her light, from the foot of the window. */
const UP = -0.2
const TO_HER = { least: 0.2, most: 0.56 }

/** On their seats: to the middle of the table, or to who speaks; before the board all of them have turned to it. */
const INWARD = 0.3
function onSeat({ seats, round }: Table, { at }: Seated): Pick<Attends, 'yaw' | 'pitch' | 'body'> {
  if (round === 'board') return { yaw: 0, pitch: -0.08, body: Math.PI }
  const [own, speaks] = [at?.side ?? 1, seats.find((s) => s.speaking)?.at]
  const far = speaks ? speaks.side * (speaks.seat + 1) - own * ((at?.seat ?? 0) + 1) : 0
  return { yaw: far === 0 ? -own * INWARD : lookBeside(far), pitch: 0.1, body: 0 }
}

function attends(table: Table, id: string | undefined): Attends | null {
  const { seats, level, sophia, round } = table
  const i = seats.findIndex((s) => s.figure === id)
  const seat = seats[i]
  if (!seat) return null
  const loud = seat.speaking && seat.voice !== null ? heardAt(level(seat.voice)) : null
  const speaks = seats.findIndex((s) => s.speaking)
  const { hand } = seat
  if (round && seat.at) return { ...onSeat(table, seat), loud, hand }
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
