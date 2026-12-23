// What someone asks goes to the board (MeetingBoard.tsx): it is over their head for as long as it takes to read, and then on its
// way to its line there, from them, or from her light if it was for her.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readFor } from '../../figure/said.ts'
import type { RoomParticipant } from '../../voice/room-view.ts'
import { roomNow } from '../world/world.ts'
import type { Asked } from './board.ts'
import type { Page, Size } from './ink.ts'
import { BOARD } from './place.ts'
import type { Stage } from './use-ink.ts'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** It leaves a little before the note over them is gone (figure/said.ts); hers has reached her light by then. */
const LEAVES = { note: 90, hers: 420 }

/** Where what was asked is before it is on the board: the note over them, or her light. */
function fromWhere(stage: HTMLElement | null, { id, toSophia }: Asked): DOMRect | null {
  const at = toSophia ? ':scope > .light' : `.over-note[data-note="${CSS.escape(id)}"] > .over-note-is`
  return stage?.querySelector(at)?.getBoundingClientRect() ?? null
}

interface Flight {
  one: Asked
  from: DOMRect
}

/** What is on the board of what was asked: what was there when one came, and each other once it was read and has come there. */
export function useLanded(asked: readonly Asked[], people: readonly RoomParticipant[], stage: Stage) {
  const [there, setThere] = useState<ReadonlySet<string>>(() => new Set(asked.map((a) => a.id)))
  const [flights, setFlights] = useState<readonly Flight[]>([])
  const waits = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const land = useCallback((id: string) => {
    setThere((was) => new Set([...was, id]))
    setFlights((was) => was.filter((f) => f.one.id !== id))
  }, [])
  useEffect(() => {
    for (const one of asked) {
      if (there.has(one.id) || waits.current.has(one.id)) continue
      const noted = !calm() && people.some((p) => p.identity === one.by)
      const goes = () => {
        const from = noted ? fromWhere(stage.current, one) : null
        if (from) setFlights((was) => [...was, { one, from }])
        else land(one.id)
      }
      const reads = noted ? readFor(one.text) - (one.toSophia ? LEAVES.hers : LEAVES.note) : 0
      waits.current.set(one.id, setTimeout(goes, reads))
    }
  }, [asked, people, there, stage, land])
  useEffect(() => {
    const all = waits.current
    return () => {
      for (const timer of all.values()) clearTimeout(timer)
      all.clear()
    }
  }, [])
  return { here: asked.filter((a) => there.has(a.id)), flights, land }
}

const FLIES = 680
/** Fast at first, and it settles. */
const settling = (t: number) => 1 - (1 - t) ** 3.4

/** A question on its way to its line of the board; there, it is the board's. */
export function Flying({ flight, page, size, onLand }: { flight: Flight; page: Page; size: Size; onLand: () => void }) {
  const el = useRef<HTMLSpanElement>(null)
  const { one, from } = flight
  // Its line is the one it set out for: it isn't sent anew for a word that changes on the board.
  const [lines] = useState(() => page.words.filter((w) => w.of === one.id))
  const [line] = lines
  const landed = useRef(onLand)
  useEffect(() => {
    landed.current = onLand
  })
  useLayoutEffect(() => {
    const across = line ? line.x / size.w - 0.5 : 0
    const up = line ? 0.5 - (line.y - 13) / size.h : 0
    const on = { x: across * BOARD.w, y: BOARD.y, z: BOARD.z + up * BOARD.h }
    const begins = one.toSophia
      ? { x: from.x + from.width / 2, y: from.y + from.height / 2, k: 0.12 }
      : { x: from.x + 11, y: from.y + 7, k: 0.9 }
    const began = performance.now()
    let next = 0
    // The board is looked at from elsewhere meanwhile: it goes to where its line is by then.
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / FLIES)
      const to = roomNow()?.scene.where(on)
      const is = el.current
      if (t === 1 || !to || !is) {
        landed.current()
        return
      }
      const by = settling(t)
      const between = (a: number, b: number) => String(a + (b - a) * by)
      const k = between(begins.k, (to.metre * BOARD.w) / size.w)
      is.style.transform = `translate(${between(begins.x, to.x)}px, ${between(begins.y, to.y)}px) scale(${k})`
      is.style.opacity = String(one.toSophia ? Math.min(1, t * 3) : 1)
      next = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(next)
  }, [line, size, one, from])
  return (
    <span ref={el} className="board-flying">
      {lines.map(({ text, y }) => (
        <span key={y}>{text}</span>
      ))}
    </span>
  )
}
