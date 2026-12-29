// Who is at the door, on a phone (docs/plans/room-on-a-phone.md): the bar is one line and never grows, however many they are. That someone waits takes the
// place of something that is there; pressed, the line is the question, one person at a time; and answered, it is as it was.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { LobbyEntry } from '@sophia/contracts'
import { initialOf } from '../../app/profile.ts'
import { knockNote } from './access-view.ts'
import type { DoorLineProps } from './DoorLine.tsx'
import { waitedFor } from './waited.ts'
import './door-in-line.css'

const Face = ({ of }: { of: LobbyEntry }) => (
  <span className="door-face" aria-hidden>
    {initialOf(of.displayName, '')}
  </span>
)

/** Which of how many, and what there is to know of them. */
function noteOf(entry: LobbyEntry, now: number, nth: number, all: number): string {
  const waited = waitedFor(entry.requestedAt, now)
  const more = knockNote(entry.knocks) || (waited === 'just now' ? '' : all > 1 ? waited : `waiting ${waited}`)
  if (all === 1) return more || 'wants to come in'
  return [`${String(nth)} of ${String(all)}`, more].filter(Boolean).join(' · ')
}

interface AsksProps extends DoorLineProps {
  /** How many they were as it was opened, and how many of them were answered since. */
  all: number
  answered: number
}

/** One person, and the answers. */
function One({ waiting, now, canDecide, answers, error, all, answered }: AsksProps) {
  const [entry] = waiting
  if (!entry) return null
  return (
    <>
      <Face of={entry} />
      <p className="door-who" role="status">
        <b>{entry.displayName}</b>
        <small>{error ?? (canDecide ? noteOf(entry, now, answered + 1, all) : 'An editor can let them in')}</small>
      </p>
      {canDecide && (
        <>
          <button type="button" className="ghost" disabled={answers.busy} onClick={() => answers.decline([entry])}>
            Decline
          </button>
          <button type="button" className="pill warm" disabled={answers.busy} onClick={() => answers.letIn([entry])}>
            Let in
          </button>
        </>
      )}
    </>
  )
}

/** Of several, first how: each on their own, or all the same. */
function How({ waiting, answers, onEach }: DoorLineProps & { onEach: () => void }) {
  return (
    <>
      <span className="door-faces">
        {waiting.slice(0, 3).map((entry) => (
          <Face key={entry.id} of={entry} />
        ))}
      </span>
      <span className="sr-only" role="status">{`${String(waiting.length)} people want to come in`}</span>
      <button type="button" className="door-how" onClick={onEach}>
        One by one
      </button>
      <button type="button" className="door-how" disabled={answers.busy} onClick={() => answers.decline(waiting)}>
        Decline all
      </button>
      <button type="button" className="door-how" disabled={answers.busy} onClick={() => answers.letIn(waiting)}>
        Let in all
      </button>
    </>
  )
}

/** The last that was declined, for as long as it is read: taken back, or for whoever keeps asking, for good. */
function Declined({ declined, answers }: DoorLineProps) {
  const [entry] = declined
  if (!entry) return null
  const who = declined.length === 1 ? entry.displayName : `${String(declined.length)} people`
  return (
    <>
      <p className="door-who" role="status">
        <b>{`Declined ${who}`}</b>
        <small>They can ask again in a minute</small>
      </p>
      {declined.length === 1 && entry.knocks > 1 && (
        <button type="button" className="ghost" onClick={() => answers.block(entry)}>
          Block
        </button>
      )}
      <button type="button" className="door-how" onClick={answers.letInAfterAll}>
        Let in instead
      </button>
    </>
  )
}

const READS = 6000
/** How it is on the bar: that someone waits, or the question. The bar's own things make way by that (door-in-line.css). */
type Is = 'waits' | 'asks'
function useOnBar(is: Is | null) {
  const at = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const place = at.current?.closest<HTMLElement>('.map, .room-stage')
    if (place && is) place.dataset.door = is
    return () => {
      if (place) delete place.dataset.door
    }
  }, [is])
  return at
}

/** Put away by a press anywhere else, or by Escape; nobody was answered by that. */
function usePutsAway(on: boolean, at: { current: HTMLElement | null }, away: () => void) {
  const latest = useRef(away)
  latest.current = away
  useEffect(() => {
    if (!on) return undefined
    const press = (e: PointerEvent) => {
      if (e.target instanceof Element && !at.current?.contains(e.target)) latest.current()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    window.addEventListener('pointerdown', press)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', press)
      window.removeEventListener('keydown', key, true)
    }
  }, [on, at])
}

interface Open {
  all: number
  /** Of several, how was chosen: each on their own. */
  each: boolean
}
/** Whether it asks; and what was declined, for as long as that is read. */
function useAsks({ waiting, declined }: DoorLineProps) {
  const [open, setOpen] = useState<Open | null>(null)
  const [read, setRead] = useState(false)
  const count = waiting.length
  const over = count === 0
  useEffect(() => {
    if (!over) return setRead(false)
    const timer = setTimeout(() => {
      setRead(true)
      setOpen(null)
    }, READS)
    return () => clearTimeout(timer)
  }, [over])
  return { open, setOpen, count, over, gone: over && (read || declined.length === 0) }
}

/** What the line asks now. */
function Turn({ open, onEach, ...props }: DoorLineProps & { open: Open | null; onEach: () => void }) {
  const [first] = props.waiting
  if (!first) return <Declined {...props} />
  if (open?.each === false) return <How {...props} onEach={onEach} />
  const all = Math.max(open?.all ?? 1, props.waiting.length)
  return <One {...props} all={all} answered={all - props.waiting.length} />
}
const turnOf = (open: Open | null, first: LobbyEntry | undefined) =>
  !first ? 'over' : open?.each === false ? 'how' : first.id

export function DoorInLine(props: DoorLineProps) {
  const { open, setOpen, count, over, gone } = useAsks(props)
  const [first] = props.waiting
  const is = open !== null || over ? 'asks' : 'waits'
  const at = useOnBar(gone ? null : is)
  usePutsAway(is === 'asks' && !over, at, () => setOpen(null))
  if (gone) return null
  return (
    <div ref={at} className="door door-in-line" role="group" aria-label="Waiting to come in" data-is={is}>
      {is === 'asks' ? (
        <div key={turnOf(open, first)} className="door-turn">
          <Turn {...props} open={open} onEach={() => setOpen({ all: count, each: true })} />
        </div>
      ) : (
        <>
          <span className="sr-only" role="status">
            {`${props.waiting.map((e) => e.displayName).join(', ')}: ${count === 1 ? 'wants' : 'want'} to come in`}
          </span>
          <button type="button" className="door-waits" onClick={() => setOpen({ all: count, each: count === 1 })}>
            {first && <Face of={first} />}
            <span>{`${String(count)} waiting`}</span>
          </button>
        </>
      )}
    </div>
  )
}
