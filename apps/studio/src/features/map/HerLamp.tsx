// Her place beside a section's name: there she is herself (light/her/HerOrb.tsx), and a finger on her sends a ring of her light over the room.
import { useRef } from 'react'
import { HerOrb } from '../light/her/HerOrb.tsx'
import { roomNow } from './world/world.ts'

const inLamp = ({ offsetWidth: w, offsetHeight: h }: HTMLElement) =>
  w > 0 ? { x: w / 2, y: h / 2, r: Math.min(w, h) / 2 } : null
const rings = () => roomNow()?.scene.rings()

export function HerLamp({ className }: { className: 'ws-lamp' | 'map-lamp' }) {
  const place = useRef<HTMLSpanElement>(null)
  return (
    <span ref={place} className={className}>
      <HerOrb place={place} at={inLamp} mode="rest" onTouch={rings} />
    </span>
  )
}
