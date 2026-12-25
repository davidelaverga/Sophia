// The room round what a section sets out (docs/plans/studio-room.md): Goals on its table and Tasks on its board, while they
// are; and who is in the project's room, on their seats in it. The section's own camera and words are as they were: the room
// is put round what stands there (set/lie.ts).
import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { shownOn, onFace } from '../figure/sitting.ts'
import type { Chart } from './map-layout.ts'
import { FIGURE, sitsAt } from './set/place.ts'
import { officeOf, roomHere, useOffices } from './set/kept-office.ts'
import { furnitureFor } from './set/solid.ts'
import type { Seated } from './people-view.ts'
import { isClear, justTurned, onRoomView, pulledTo } from './room-view.ts'
import type { See } from './scene/scene.ts'
import { haveRoom, noRoom, useWorld } from './world/world.ts'

type Lies = Chart['lies']
export type Round = NonNullable<Lies>['on']

const WHO = 'section'

/** `reads`: something is open to be read, and the room behind it goes out of focus. `above`: all of it is seen from over it. */
export function useRound(lies: Lies, reads: boolean, above = false): void {
  const [world, furnished] = [useWorld(), useOffices()]
  useEffect(() => {
    if (!lies || !world || world === 'none') return undefined
    let live = true
    const [room, office] = [roomHere(), officeOf(roomHere())]
    void furnitureFor(office)
      .then((all) => {
        if (!live) return
        for (const one of all) world.scene.furnish(one)
        haveRoom(WHO, { room, office, which: 'wide', lie: lies.lie, own: false, awake: false, behind: reads, above })
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [world, lies, reads, above, furnished])
  const isIn = lies !== undefined
  useWays(isIn)
  useEffect(() => {
    if (!isIn && world) noRoom()
  }, [isIn, world])
  // It goes with the last section that has it, and not between one place in it and another.
  useEffect(() => (isIn ? () => haveRoom(WHO, null) : undefined), [isIn, world])
}

/** Office or clear (one-place-two-ways.md), as the person has it or as far as their hand has pulled it: what furnishes the room is so
 * much of it paper. Where nobody had a room yet it is so at once. */
export function useWays(isIn: boolean): void {
  const world = useWorld()
  useEffect(() => {
    if (!isIn || !world || world === 'none') return undefined
    const bared = (how: 'goes' | 'is') => {
      const held = pulledTo()
      world.scene.bares(held ?? (isClear() ? 1 : 0), held === null ? how : 'is')
    }
    bared(justTurned() ? 'goes' : 'is')
    return onRoomView(() => bared('goes'))
  }, [isIn, world])
}

/** Someone's name is under them, on their seat; before the board it is over them, and only while they are heard. */
const NAMED = { table: -0.06, board: FIGURE * 0.88, shelf: FIGURE * 0.88, ledge: FIGURE * 0.88 }

function placeOf(li: HTMLElement, see: See, on: Round) {
  const sits = sitsAt('wide', li.dataset.side === '-1' ? -1 : 1, Number(li.dataset.seat))
  if (!sits) return
  const at = see({ ...sits, z: sits.z + NAMED[on] })
  li.style.translate = `${at.x.toFixed(1)}px ${at.y.toFixed(1)}px`
}

/** Puts each of them on their seat, and their name where the last drawing has it. */
export function useSeats(list: RefObject<HTMLUListElement | null>, seats: readonly Seated[], on: Round | undefined) {
  const world = useWorld()
  const who = seats.map((s) => `${s.id}${s.figure ?? ''}${String(s.at?.side)}${String(s.at?.seat)}`).join(' ')
  useLayoutEffect(() => {
    const el = list.current
    if (!on || !el || !world || world === 'none') return undefined
    const all = [...el.querySelectorAll<HTMLElement>('[data-seat][data-side]')]
    world.scene.seats(
      all.flatMap((li) => {
        const from = li.querySelector('canvas')
        const at = sitsAt('wide', li.dataset.side === '-1' ? -1 : 1, Number(li.dataset.seat))
        return from && at ? [{ id: li.dataset.actor ?? '', from, at, size: FIGURE, is: () => shownOn(from) }] : []
      }),
    )
    world.scene.tells((next) => {
      if (next) for (const li of all) placeOf(li, next, on)
    })
    const stop = onFace(() => world.scene.stirs())
    return () => {
      stop()
      world.scene.tells(null)
      world.scene.seats([])
    }
  }, [list, world, on, who])
}
