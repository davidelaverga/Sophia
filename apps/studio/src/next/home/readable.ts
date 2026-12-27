// What is said while Home opens (Opening.tsx), so that it can be read: one thing at a time, each for long enough. Pure but for the
// clock: what is said now is what was wanted last, once the one before it has had its time.
import { useEffect, useState } from 'react'

/** Enough to read a short line, and to know that it changed. */
export const READ_MS = 1300

export function useReadable<T>(wanted: T, key: string): T {
  const [said, setSaid] = useState({ is: wanted, key, at: performance.now() })
  useEffect(() => {
    if (said.key === key) return undefined
    const left = Math.max(0, said.at + READ_MS - performance.now())
    const timer = setTimeout(() => setSaid({ is: wanted, key, at: performance.now() }), left)
    return () => clearTimeout(timer)
  }, [said, wanted, key])
  return said.key === key ? wanted : said.is
}
