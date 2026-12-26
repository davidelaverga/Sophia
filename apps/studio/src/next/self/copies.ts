// Something she makes, seen where it isn't: a copy of it as it is by now, that nobody writes in, presses or hears twice.
import type { Picture } from '../../features/personal/face/making.ts'
import { tonesOf } from './tones.ts'
import type { Thing } from './types.ts'

const OWN = ['id', 'data-open', 'data-mini', 'data-id', 'contenteditable', 'tabindex', 'style']
export function copyOf(el: HTMLElement): HTMLElement | null {
  const copy = el.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return null
  for (const name of OWN) copy.removeAttribute(name)
  for (const one of copy.querySelectorAll('[id], [contenteditable], [tabindex]'))
    for (const name of ['id', 'contenteditable', 'tabindex']) one.removeAttribute(name)
  // What is painted isn't in a copy by itself.
  const painted = copy.querySelectorAll('canvas')
  for (const [nth, canvas] of el.querySelectorAll('canvas').entries())
    if (canvas.width > 0) painted[nth]?.getContext('2d')?.drawImage(canvas, 0, 0)
  copy.inert = true
  copy.ariaHidden = 'true'
  return copy
}

export function pictureOf(thing: Thing): Picture | null {
  // Away from its page nothing has it drawn as it goes on: it is drawn as it is now.
  thing.draw?.(0)
  const el = copyOf(thing.el)
  const hour = tonesOf(thing)
  return el && { el, wide: thing.wide, hue: hour && [hour.up, hour.low] }
}
