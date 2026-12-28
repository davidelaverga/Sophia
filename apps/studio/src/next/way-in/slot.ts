// Where her light stands on a page of the way in: at the corner of its one piece, and by as much as it asks (way-in.css).
import { useCallback, useState, type RefObject } from 'react'
import type { At } from '../../app/passage.ts'
import type { Mood } from './HerLight.tsx'
import { OWN } from './her.ts'

const REST: Mood = { mode: 'rest', attention: null }

/** The middle of a light: it is as high as it is wide, whatever it is in. */
export const middle = (el: Element | null): At | null => {
  const at = el?.getBoundingClientRect()
  return at && at.width > 0 ? { x: at.x + at.width / 2, y: at.y + at.width / 2, size: at.width } : null
}

export function useMood(page: RefObject<HTMLElement | null>) {
  const [mood, setMood] = useState<Mood>(REST)
  // She is beside the piece, and by as much as it asks.
  const slot = useCallback(() => {
    const at = middle(page.current?.querySelector('.wi-at') ?? null)
    return at ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.4, size: OWN * 1.4 }
  }, [page])
  return { mood, setMood, slot }
}
