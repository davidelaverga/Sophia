// «Your office» (docs/plans/studio-room.md): a person furnishes the room they are in, as they make their figure
// (figure/FigureSheet.tsx): the building, whose table and chairs stand in it, and the colours of the chairs and the walls.
// It is seen in the room itself as it is picked, so what is picked from is at its side and never over all of it.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useWorld } from '../world/world.ts'
import { useClear } from '../room-view.ts'
import { keepOffice, officeOf, useOffices } from './kept-office.ts'
import {
  BUILDING_NAMES,
  CHAIR_NAMES,
  CHAIR_SHAPES,
  CHAIRS,
  MEETING,
  TABLE_NAMES,
  WALL_NAMES,
  WALLS,
  type Meeting,
  type Office,
} from './office.ts'
import './furnish.css'

const SHOWN = import.meta.glob<string>('./solid/seen/*.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

const Group = ({ name, children }: { name: string; children: ReactNode }) => (
  <fieldset>
    <legend>{name}</legend>
    <div>{children}</div>
  </fieldset>
)

interface PicksProps {
  of: 'building' | 'table' | 'chairs'
  names: Record<Meeting, string>
  on: string
  pick: (one: Meeting) => void
}

/** Each as it looks in its own room. */
const Picks = ({ of, names, on, pick }: PicksProps) =>
  MEETING.map((one) => (
    <button key={one} type="button" className="furnish-pick" aria-pressed={on === one} onClick={() => pick(one)}>
      <img src={SHOWN[`./solid/seen/${of}-${one}.webp`]} alt="" />
      <span>{names[one]}</span>
    </button>
  ))

interface ColoursProps {
  names: readonly string[]
  all: readonly string[]
  on: number | null
  pick: (i: number | null) => void
}

/** Picked again, it is as it was made. */
const Colours = ({ names, all, on, pick }: ColoursProps) =>
  all.map((colour, i) => (
    <button
      key={colour}
      type="button"
      className="furnish-colour"
      style={{ ['--swatch' as string]: colour }}
      aria-label={names[i]}
      title={names[i]}
      aria-pressed={on === i}
      onClick={() => pick(on === i ? null : i)}
    />
  ))

interface ChoicesProps {
  room: string
  onClose: () => void
  /** Into the call, from here; null for whoever is in it, or can't be. */
  onJoin: (() => void) | null
}

function Choices({ room, onClose, onJoin }: ChoicesProps) {
  useOffices()
  const panel = useRef<HTMLElement>(null)
  const office = officeOf(room)
  const choose = (part: Partial<Office>) => keepOffice(room, { ...officeOf(room), ...part })
  useEffect(() => {
    panel.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <section ref={panel} className="furnish" aria-label="Your office" tabIndex={-1}>
      <h2>Your office</h2>
      <Group name="Room">
        <Picks of="building" names={BUILDING_NAMES} on={office.building} pick={(building) => choose({ building })} />
      </Group>
      <Group name="Table">
        <Picks of="table" names={TABLE_NAMES} on={office.table} pick={(table) => choose({ table })} />
      </Group>
      <Group name="Chairs">
        <Picks of="chairs" names={CHAIR_SHAPES} on={office.chairs} pick={(chairs) => choose({ chairs })} />
        <Colours names={CHAIR_NAMES} all={CHAIRS} on={office.cloth} pick={(cloth) => choose({ cloth })} />
      </Group>
      <Group name="Walls">
        <Colours names={WALL_NAMES} all={WALLS} on={office.walls} pick={(walls) => choose({ walls })} />
      </Group>
      <p>Only you see it like this for now. It is kept on this device.</p>
      <div className="furnish-acts">
        <button type="button" onClick={() => keepOffice(room, null)}>
          As it came
        </button>
        <button
          type="button"
          className="furnish-done"
          onClick={() => {
            onClose()
            onJoin?.()
          }}
        >
          {onJoin ? 'Join the room' : 'Done'}
        </button>
      </div>
    </section>
  )
}

/** Asked for from outside the room: it is open as one comes in. */
let asked = false
export const furnishNext = (): void => {
  asked = true
}
function takeAsked(): boolean {
  const was = asked
  asked = false
  return was
}

/** The press, and what it opens; where there is a room to furnish. */
export function Furnish({ room, onJoin }: Pick<ChoicesProps, 'room' | 'onJoin'>) {
  const [open, setOpen] = useState(takeAsked)
  const press = useRef<HTMLButtonElement>(null)
  const [world, clear] = [useWorld(), useClear()]
  if (!world || world === 'none' || clear) return null
  const close = () => {
    setOpen(false)
    press.current?.focus()
  }
  return (
    <>
      <button
        ref={press}
        type="button"
        className="pill furnish-press"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        Your office
      </button>
      {open && <Choices {...{ room, onJoin }} onClose={close} />}
    </>
  )
}
