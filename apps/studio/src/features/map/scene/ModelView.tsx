// The project's model under its words (docs/plans/project-map.md): a canvas of its own, given what stands on it and what
// is asked of it, and told every look by the camera. Seen only: everything on it is said by the names and pieces over it
// (land-view.tsx). Where it can't be drawn the map is its plan instead.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Camera, View } from '../camera.ts'
import type { Chart } from '../map-layout.ts'
import { paletteOf } from './palette.ts'
import { sceneOn, type Scene, type Shown } from './scene.ts'
import { solidsOf, type Now, type Palette } from './solids.ts'

/** The last look, kept for a model that is drawn after the camera has settled. */
export interface Sight {
  scene: Scene | null
  last: { c: Camera; view: View } | null
}

interface Props {
  sight: RefObject<Sight>
  chart: Chart
  now: Now
  over: Omit<Shown, 'solids'>
  /** Told that the model can't be drawn here. */
  onFlat: () => void
}

/** A system that takes the drawing back this many times can't keep one: the plan is steadier. */
const MOST_LOST = 3

interface Drawn {
  scene: Scene
  palette: Palette
}

export function ModelView({ sight, chart, now, over, onFlat }: Props) {
  const place = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  // A context the system took back is asked for again, on a new canvas: the old one can't be drawn on.
  const [turn, setTurn] = useState(0)
  const flat = useRef(onFlat)
  useEffect(() => {
    flat.current = onFlat
  })
  useEffect(() => {
    const el = place.current
    if (!el) return undefined
    const canvas = document.createElement('canvas')
    el.append(canvas)
    const palette = turn < MOST_LOST ? paletteOf(el) : null
    const scene = palette && sceneOn(canvas, palette)
    if (!scene) {
      canvas.remove()
      flat.current()
      return undefined
    }
    const seen = sight.current
    const lost = () => setTurn((n) => n + 1)
    canvas.addEventListener('webglcontextlost', lost)
    seen.scene = scene
    if (seen.last) scene.look(seen.last.c, seen.last.view)
    setDrawn({ scene, palette })
    return () => {
      canvas.removeEventListener('webglcontextlost', lost)
      seen.scene = null
      scene.stop()
      canvas.remove()
    }
  }, [sight, turn])
  useEffect(() => {
    drawn?.scene.show({ solids: solidsOf(chart, now, drawn.palette), ...over })
  }, [drawn, chart, now, over])
  return <div ref={place} className="map-model" aria-hidden />
}
