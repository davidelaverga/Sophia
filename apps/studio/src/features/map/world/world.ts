// The room every signed-in section stands in (docs/plans/project-map.md): one drawing behind them all, kept from one to the
// next. A section never has a picture of its own: it says what stands on the table, from where that is looked at and where
// Sophia's light is, and the room goes there from however the section before left it. So a change of section is a move in
// one place, and there is one model, one floor and one light of hers in the whole app. Outside React; World.tsx mounts it.
import { isClear, justTurned } from '../room-view.ts'
import { useSyncExternalStore } from 'react'
import type { Camera, View } from '../camera.ts'
import type { Hall } from '../scene/hall.ts'
import type { Scene } from '../scene/scene.ts'
import type { Palette } from '../scene/solids.ts'
import { comesTo, lands, setsOut } from './goes-in.ts'

export interface World {
  scene: Scene
  palette: Palette
}

/** Being asked for, there, or not to be had here (no WebGL): each section then stands as it did without it. */
export type Standing = World | 'none' | null

let world: Standing = null
/** The last look the room was drawn by, in the window's own pixels. */
let last: { c: Camera; view: View } | null = null
const told = new Set<() => void>()

export function setWorld(next: Standing): void {
  world = next
  if (next === null || next === 'none') last = null
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}

export const useWorld = (): Standing =>
  useSyncExternalStore(
    listen,
    () => world,
    () => null,
  )

export const roomNow = () => (world === 'none' ? null : world)

/** Who has the Studio's room round what they set out: the last to ask for it, however late the one before leaves. */
let holds: string | null = null
let outside = false
export function haveRoom(who: string, hall: Hall | null): void {
  if (!hall && holds !== who) return
  const out = hall?.rooms !== undefined
  if (outside && !hall) setsOut()
  else if (hall) comesTo(out, outside)
  outside = out
  holds = hall ? who : null
  roomNow()?.scene.hall(hall)
}

/** The section that comes has nothing in it: it goes at once, and isn't kept for whoever is next. Where the person has just
 * asked for it to be clear, it is seen to open. */
export function noRoom(): void {
  const had = holds !== null || roomNow()?.scene.room() !== null
  holds = null
  outside = false
  lands()
  roomNow()?.scene.hall(had && isClear() && justTurned() ? 'opens' : 'gone')
}

/** Whether the person's own eye in the Studio's room (set/look.ts) has the look: a section's camera then lets it be. */
let own = false

/** Draws the room by this look, and keeps it for the section that comes next. */
export function lookBy(c: Camera, view: View): void {
  if (!own) seen(c, view)
}

/** Whether that eye has it now. */
export const ownsLook = (): boolean => own

/** The same, by the person's own eye, which has it until it says it doesn't. */
export function lookOwn(look: { c: Camera; view: View } | null, drifts = false): void {
  own = look !== null
  if (look) seen(look.c, look.view, drifts)
}

function seen(c: Camera, view: View, drifts = false) {
  last = { c, view }
  roomNow()?.scene.look(c, view, drifts)
}

export const lastLook = () => last
