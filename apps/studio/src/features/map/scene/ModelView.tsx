// What a section puts on the table of the room behind it (docs/plans/project-map.md, world/world.ts): it draws nothing
// itself, it says what stands there and what is asked of it, and passes every look of its camera on. Seen only: everything
// on the model is said by the names and pieces over it. Where the room can't be drawn, the map is its plan instead.
import { useEffect, useRef, type RefObject } from 'react'
import type { Camera, View } from '../camera.ts'
import { viewMoved } from '../camera.ts'
import type { Chart } from '../map-layout.ts'
import type { Look } from '../use-camera.ts'
import { lastLook, lookBy, useWorld } from '../world/world.ts'
import type { Shown } from './scene.ts'
import { solidsOf, type Now } from './solids.ts'

/** How this stage draws the room; and the last look, kept for a room that is there only after the camera has settled. */
export interface Sight {
  scene: { look: (c: Camera, view: View) => void } | null
  last: Look | null
}

interface Props {
  sight: RefObject<Sight>
  chart: Chart
  now: Now
  over: Omit<Shown, 'solids'>
  /** Told that the model can't be drawn here. */
  onFlat: () => void
  /** The stage is part of a page that scrolls: the model goes with it, until this much of it is out of sight. */
  goes?: number
  /** Which section's stage it is now: each stands elsewhere on the page. */
  of?: string
}

const windowSize = () => ({ w: window.innerWidth, h: window.innerHeight })

/** Where a stage begins in the window: its look is the room's, moved there. */
const cornerOf = (el: Element) => {
  const { left, top } = el.getBoundingClientRect()
  return { x: left, y: top }
}

/** The look the room was left at, as this stage would say it; null where there is none, or no room. */
export function lookBefore(stage: Element | null): Look | null {
  const last = lastLook()
  if (!last || !stage) return null
  const { x, y } = cornerOf(stage)
  return { c: last.c, view: viewMoved(last.view, { x: -x, y: -y }, { w: stage.clientWidth, h: stage.clientHeight }) }
}

/** What is written, or can be pressed, where her light may pass. */
const WRITTEN = ':is(.land-name > *, .land-heart > *, .map-top > *, .map-field, .map-side, .map-as)'

/** Where in the window each of those is now. */
const writtenOn = (model: Element | null) =>
  [...(model?.parentElement?.querySelectorAll(WRITTEN) ?? [])].map((el) => el.getBoundingClientRect())

export function ModelView({ sight, chart, now, over, onFlat, goes, of }: Props) {
  const place = useRef<HTMLDivElement>(null)
  const world = useWorld()
  const flat = useRef(onFlat)
  useEffect(() => {
    flat.current = onFlat
  })
  useEffect(() => {
    const el = place.current
    if (world === 'none') flat.current()
    if (!el || !world || world === 'none') return undefined
    const seen = sight.current
    let corner = cornerOf(el)
    const look = (c: Camera, view: View) => lookBy(c, viewMoved(view, corner, windowSize()))
    seen.scene = { look }
    if (seen.last) look(seen.last.c, seen.last.view)
    const again = () => {
      const is = cornerOf(el)
      const next = goes === undefined ? is : { x: is.x, y: Math.max(is.y, -goes) }
      if (next.x === corner.x && next.y === corner.y && seen.last) return
      corner = next
      if (seen.last) look(seen.last.c, seen.last.view)
    }
    const sizes = new ResizeObserver(again)
    sizes.observe(el)
    if (goes !== undefined) window.addEventListener('scroll', again, { passive: true })
    return () => {
      sizes.disconnect()
      window.removeEventListener('scroll', again)
      seen.scene = null
    }
  }, [sight, world, goes, of])
  useEffect(() => {
    if (world && world !== 'none')
      world.scene.show({ solids: solidsOf(chart, now, world.palette), ...over, words: () => writtenOn(place.current) })
  }, [world, chart, now, over])
  return <div ref={place} className="map-model" data-coming={world === null || undefined} aria-hidden />
}
