// The figures at the table (docs/plans/table-figures.md): they look at who speaks, or at Sophia's light while she does.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { lookBeside, type Attends } from '../figure/alive.ts'
import { following, looksAt, turnedTo, type Sat, type Sight3 } from '../figure/regard.ts'
import { heardAt, sitting, type Lives } from '../figure/sitting.ts'
import type { Seated } from './people-view.ts'
import { sitsAt } from './set/place.ts'
import type { Round } from './use-round.ts'
import { roomNow } from './world/world.ts'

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

/** On their seats in the room: at who speaks, at each other, and at what is on the table or on the board (regard.ts). */
function sightOf({ seats, sophia, round }: Table, follows: ReturnType<typeof following>): Sight3 | null {
  const room = roomNow()?.scene.room()
  if (!round || !room) return null
  const all = seats.flatMap((s): Sat[] => {
    const at = s.at && sitsAt('wide', s.at.side, s.at.seat)
    return at ? [{ id: s.id, at }] : []
  })
  const speaks = follows(seats.find((s) => s.speaking)?.id ?? null, performance.now())
  return { all, speaks, sophia, ...room, hers: false, wall: round === 'table' ? null : round }
}

function attends({ seats, level, sophia }: Table, id: string | undefined, sight: Sight3 | null): Attends | null {
  const i = seats.findIndex((s) => s.figure === id)
  const seat = seats[i]
  if (!seat) return null
  const loud = seat.speaking && seat.voice !== null ? heardAt(level(seat.voice)) : null
  const speaks = seats.findIndex((s) => s.speaking)
  const { hand } = seat
  const me = sight?.all.find((s) => s.id === seat.id)
  if (sight && me)
    return {
      ...turnedTo(me, looksAt(me, performance.now(), sight), sight),
      loud,
      hand,
      side: seat.at?.side ?? 1,
    }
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
    const follows = following()
    let sight: Sight3 | null = null
    return sitting(el, lives.current, {
      before: () => {
        sight = sightOf(latest.current, follows)
      },
      attends: (canvas) => attends(latest.current, canvas.dataset.figure, sight),
    })
  }, [list, on])
}
