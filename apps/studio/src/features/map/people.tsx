// The people in the room, on this side of the table (docs/plans/project-map.md): each as the figure they made of themselves
// (use-seated.ts), or as a light the room draws (scene/crowd.ts) with their initial. Here are those, their name and what sets them apart, where a screen reader finds them too. A
// press goes to the room they are in. They keep their place from one section to the next, at the foot of the window, where
// nothing of the model is written.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { useFigures } from '../figure/kept.ts'
import { asFigure, type Seated } from './people-view.ts'
import { useSeats, type Round } from './use-round.ts'
import { useSeated } from './use-seated.ts'
import { useWorld } from './world/world.ts'

interface PeopleProps {
  seats: readonly Seated[]
  more: number
  /** How loud someone in the call is now, 0…1. */
  level: (identity: string) => number
  /** Sophia is heard. */
  sophia: boolean
  /** The room is round them (use-round.ts): they sit in it. */
  round: Round | undefined
  onRoom: () => void
  /** The pointer is on someone, by their account, or on nobody any more. */
  onWho?: ((id: string | null) => void) | undefined
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** How lit someone is who speaks, where nothing moves; and the least of it where it does, between one word and the next. */
const STEADY = 0.6
const LEAST = 0.22

/** Tells the room where each of them sits, and whom to listen to. */
function useLights(list: RefObject<HTMLUListElement | null>, seats: readonly Seated[], level: PeopleProps['level']) {
  const world = useWorld()
  const latest = useRef({ seats, level })
  useLayoutEffect(() => {
    latest.current = { seats, level }
  })
  const who = seats.map((s) => `${s.id}${s.hand ? '^' : ''}${asFigure(s) ? '*' : ''}`).join(' ')
  useLayoutEffect(() => {
    const el = list.current
    if (!el || !world || world === 'none') return undefined
    const voiceOf = (id: string) => {
      const one = latest.current.seats.find((s) => s.id === id)
      if (!one?.speaking || one.voice === null) return 0
      return calm() ? STEADY : Math.max(LEAST, latest.current.level(one.voice))
    }
    const tell = () =>
      world.scene.people(
        [...el.querySelectorAll<HTMLElement>('span[data-seat]')].map((orb) => {
          const { left, top, width } = orb.getBoundingClientRect()
          const id = orb.dataset.seat ?? ''
          return { id, x: left + width / 2, y: top + width / 2, r: width / 2, voice: () => voiceOf(id) }
        }),
      )
    tell()
    const sizes = new ResizeObserver(tell)
    sizes.observe(el)
    sizes.observe(document.body)
    return () => sizes.disconnect()
  }, [list, world, who])
  // Someone who begins to speak wakes a room that rests.
  const speak = seats.some((s) => s.speaking)
  useEffect(() => {
    if (speak && world && world !== 'none') world.scene.heard()
  }, [speak, world])
  useEffect(() => {
    if (!world || world === 'none') return undefined
    return () => world.scene.people([])
  }, [world])
}

/** On a seat of the room's, for who has a figure to sit there as. */
const seatIn = (s: Seated, round: Round | undefined) =>
  round && s.at && asFigure(s) ? { 'data-side': s.at.side, 'data-seat': s.at.seat, 'data-actor': s.voice ?? s.id } : {}

export function People({ seats, more, level, sophia, round, onRoom, onWho }: PeopleProps) {
  const list = useRef<HTMLUListElement>(null)
  useFigures()
  useLights(list, seats, level)
  useSeated(list, { seats, level, sophia, round }, seats.some(asFigure))
  useSeats(list, seats, round)
  if (seats.length === 0) return null
  return (
    <div className="map-people" data-own data-round={round}>
      <ul ref={list} aria-label="In the room">
        {seats.map((s) => (
          <li key={s.id} {...seatIn(s, round)} data-speaking={s.speaking || undefined} data-hand={s.hand || undefined}>
            {asFigure(s) ? (
              <canvas className="seat-figure" data-figure={s.figure} aria-hidden />
            ) : (
              <span className="seat" data-seat={s.id} aria-hidden>
                {s.name.charAt(0)}
              </span>
            )}
            <span
              className="seat-name"
              onPointerEnter={onWho && (() => onWho(s.figure))}
              onPointerLeave={onWho && (() => onWho(null))}
            >
              {s.you ? `${s.name} · you` : s.name}
              {s.muted && (
                <>
                  <Icon name="micOff" size={11} />
                  <span className="sr-only">muted</span>
                </>
              )}
            </span>
            <span className="seat-line">{s.line}</span>
          </li>
        ))}
        {more > 0 && <li className="seat-more">{`+${String(more)}`}</li>}
      </ul>
      <button type="button" className="map-people-room has-tip" aria-label="Open the room" onClick={onRoom}>
        <Tip label="Open the room" side="top" />
      </button>
    </div>
  )
}
