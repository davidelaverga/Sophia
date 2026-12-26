// What is written with no connection can be left to go by itself once there is one (told.ts): only because it was asked for, only those very words,
// once, and only while the page is open.
import { useEffect, useState, type RefObject } from 'react'
import { useOnline } from '../online.ts'
import type { Field } from './use-sent.ts'

/** Back online, the field may still wait for something of its own: it is tried until it has taken them. */
const AGAIN = 1200

export function useLater(field: RefObject<Field | null>, written: string) {
  const [words, setWords] = useState<string | null>(null)
  const online = useOnline()
  const on = words !== null && words === written
  // Changed, they are other words, and nobody asked for those to go.
  useEffect(() => {
    if (words !== null && !on) setWords(null)
  }, [words, on])
  useEffect(() => {
    if (!on || !online) return undefined
    let left = true
    const goes = () => {
      void field.current?.send().then((went) => {
        if (went && left) setWords(null)
      })
    }
    goes()
    const tries = setInterval(goes, AGAIN)
    return () => {
      left = false
      clearInterval(tries)
    }
  }, [on, online, field])
  return { on, set: (is: boolean) => setWords(is && written !== '' ? written : null) }
}
