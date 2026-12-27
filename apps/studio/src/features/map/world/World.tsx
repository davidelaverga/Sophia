// The canvas the room is drawn on, once for the whole signed-in app (world.ts), behind everything. While it is there the
// root says so (data-world), and every section gives up the ground it painted for itself (world.css). Where the system
// can't draw it, or takes the drawing back too often, nothing is marked and every section keeps its own ground.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Camera, View } from '../camera.ts'
import { picturesRoom } from '../../../app/one-take.ts'
import { hourNow } from '../scene/hour.ts'
import { paletteOf } from '../scene/palette.ts'
import { sceneOn } from '../scene/scene.ts'
import { WayRound } from '../set/WayRound.tsx'
import { POSES } from './poses.ts'
import { lastLook, lookBy, setWorld } from './world.ts'
import '../map-tokens.css'
import './world.css'

/** A system that takes the drawing back this many times can't keep one: the plain ground is steadier. */
const MOST_LOST = 3

const AFAR: Camera = { x: 0, y: 0, k: 0.2 }
const wholeWindow = (): View => ({
  w: window.innerWidth,
  h: window.innerHeight,
  clear: { left: 0, top: window.innerHeight / 3, right: 0, bottom: 0 },
  pose: POSES.home,
})

/** The root's mark while the room is drawn. */
export const WORLD = 'data-world'
/** And how far into the evening it is, 0…1: what is written on the room goes darker with it (map-tokens.css). */
const EVENING = '--room-evening'

export default function World(): ReactNode {
  const place = useRef<HTMLDivElement>(null)
  // A context the system took back is asked for again, on a new canvas: the old one can't be drawn on.
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    const el = place.current
    if (!el) return undefined
    const canvas = document.createElement('canvas')
    el.append(canvas)
    const palette = turn < MOST_LOST ? paletteOf(el) : null
    const scene = palette && sceneOn(canvas, palette)
    if (!scene) {
      canvas.remove()
      setWorld('none')
      return undefined
    }
    const lost = () => setTurn((n) => n + 1)
    canvas.addEventListener('webglcontextlost', lost)
    document.documentElement.setAttribute(WORLD, '')
    document.documentElement.style.setProperty(EVENING, hourNow().evening.toFixed(2))
    setWorld({ scene, palette })
    const pictured = picturesRoom(scene.still)
    // Until a section says from where it is looked at, the room is seen from afar: it is never a blank picture.
    if (!lastLook()) lookBy(AFAR, wholeWindow())
    return () => {
      canvas.removeEventListener('webglcontextlost', lost)
      document.documentElement.removeAttribute(WORLD)
      document.documentElement.style.removeProperty(EVENING)
      setWorld(null)
      pictured()
      scene.stop()
      canvas.remove()
    }
  }, [turn])
  return (
    <>
      <div ref={place} className="vw" aria-hidden />
      <WayRound />
    </>
  )
}
