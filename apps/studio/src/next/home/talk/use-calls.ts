// How Sophia is called to on Home, where nothing waits to be written in: by pressing her, or by beginning to write. A letter typed with the focus on
// nothing brings her with it in her field already (app/shortcuts.ts has the same for a field that is there).
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { modalOnScreen, typesText } from '../../../app/shortcuts.ts'

const FIELD = '.ht [data-typing-sink]'
export const toField = (): void => document.querySelector<HTMLElement>(FIELD)?.focus({ preventScroll: true })

/** These are the page's own, or roll it. */
const KEYS = new Set([' ', '/', '?'])
const isNowhere = (at: Element | null) => at === null || at === document.body || at.matches('main.vh-home')

/** `calls`: she is there from then on. */
export function useWritesToHer(on: boolean, calls: () => void): void {
  useEffect(() => {
    if (!on) return undefined
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || !typesText(e) || KEYS.has(e.key)) return
      if (!isNowhere(document.activeElement) || modalOnScreen()) return
      // The field has to be there before the letter is: it is written where the focus is by then.
      flushSync(calls)
      toField()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [on, calls])
}

const KEPT = 'sophia.home.called'
const wasCalled = () => {
  try {
    return localStorage.getItem(KEPT) === '1'
  } catch {
    return true
  }
}
/** Until she was called to once on this device, how that is done is said by her. */
export function useInvites(calls: boolean, talks: boolean): string | null {
  const [knows, setKnows] = useState(wasCalled)
  if (calls && !knows) setKnows(true)
  useEffect(() => {
    if (!knows) return
    try {
      localStorage.setItem(KEPT, '1')
    } catch {
      // Nothing is kept here: it is said again.
    }
  }, [knows])
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  // Aloud only where there is a voice to talk with.
  return knows ? null : !touch ? 'Press me, or just type' : talks ? 'Press me to talk or write' : 'Press me to write'
}
