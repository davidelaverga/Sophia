// Something she made, seen another way beside itself, for the person to say which is more like them (taste.ts): they are asked to choose, and not to explain.
import { bare } from './bare.ts'
import type { Look } from './taste.ts'
import type { Thing } from './types.ts'

const SAMPLE = 'as-'
/** It is one of the ways something is shown, and not a thing of its own: it has no place among what is put away. */
export const isSample = (id: string): boolean => id.startsWith(SAMPLE)

export function sampleOf(of: Thing, nth: number, look: Look): Thing {
  const el = of.el.cloneNode(true)
  if (!(el instanceof HTMLElement)) throw new Error('Nothing to show')
  el.removeAttribute('style')
  for (const name of ['data-open', 'data-mini', 'data-id']) el.removeAttribute(name)
  for (const one of el.querySelectorAll('[contenteditable]')) one.removeAttribute('contenteditable')
  el.classList.add('self-sample')
  el.dataset['paper'] = look.paper
  el.dataset['letters'] = look.letters
  // What it is called is on its button: here it is only seen.
  el.ariaHidden = 'true'
  const { name, wide, made } = of
  return { ...bare({ id: `${SAMPLE}${String(nth)}`, name, el, wide, made }), look }
}
