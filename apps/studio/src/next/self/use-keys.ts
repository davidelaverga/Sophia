// The keys of the person's own space (docs/plans/personal-face-to-face.md): Esc puts away what is open, or goes in on her while she speaks; and the
// space bar talks, mutes and goes in, where there is a voice. What is written in, or pressed by itself, has its keys first.
import { useEffect } from 'react'
import { closes, toNow } from './acts.ts'
import { directorNow } from './director.ts'
import { now } from './store.ts'

const WRITES = 'input, textarea, [contenteditable="plaintext-only"]'
const OWN = 'button, a, summary, [role="menu"], [role="dialog"]'
const within = (e: KeyboardEvent, what: string) => e.target instanceof Element && e.target.closest(what) !== null
const speaks = () => now().talks && now().her?.is === 'speak'

/** Whether it had something to put away here: if not, the key is the app's, which goes Home with it. */
function escapes(e: KeyboardEvent): boolean {
  if (within(e, '[role="menu"], [role="dialog"]')) return false
  if (within(e, WRITES)) {
    // Of what she made, one stops writing in it; the field has its own.
    if (!(e.target instanceof HTMLElement) || !e.target.closest('.self-thing')) return false
    e.target.blur()
    return true
  }
  if (speaks()) directorNow()?.cutsIn()
  else if (now().spreads) toNow()
  else if (now().open === null) return false
  else closes()
  return true
}
function talks(e: KeyboardEvent): void {
  const director = directorNow()
  if (!director || within(e, `${WRITES}, ${OWN}`)) return
  e.preventDefault()
  if (speaks()) director.cutsIn()
  else if (now().talks) director.mutes(!now().muted)
  else director.talks()
}
export function useKeys(off: boolean): void {
  useEffect(() => {
    if (off) return undefined
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === ' ' && !e.repeat) talks(e)
      if (e.key !== 'Escape' || !escapes(e)) return
      e.preventDefault()
      e.stopPropagation()
    }
    // Before the app has it.
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [off])
}
