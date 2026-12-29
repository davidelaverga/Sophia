// Her place beside a section's name: there she is herself (light/her/HerOrb.tsx), and a finger on her sends a ring of her light over the room.
import { useRef } from 'react'
import { HerOrb } from '../light/her/HerOrb.tsx'
import type { Mode } from '../light/her/feels.ts'
import { writesInField } from './hers.ts'
import { roomNow } from './world/world.ts'

const inLamp = ({ offsetWidth: w, offsetHeight: h }: HTMLElement) =>
  w > 0 ? { x: w / 2, y: h / 2, r: Math.min(w, h) / 2 } : null
/** Pressed, she takes it, and one can write to her; with a finger what one writes with would be over what she says. */
const calls = () => {
  roomNow()?.scene.rings()
  if (!window.matchMedia('(pointer: coarse)').matches) writesInField('')
}

interface Props {
  className: 'ws-lamp' | 'map-lamp' | 'opens-her'
  mode?: Mode
  comes?: boolean
}
export function HerLamp({ className, mode = 'rest', comes = false }: Props) {
  const place = useRef<HTMLSpanElement>(null)
  return (
    <span ref={place} className={className}>
      <HerOrb place={place} at={inLamp} mode={mode} comes={comes} onTouch={calls} />
    </span>
  )
}
