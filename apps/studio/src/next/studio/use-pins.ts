// The pins of one account on one design of one project, kept on the device (pins.ts) and read again on every load.
import { useCallback, useState } from 'react'
import { keepPins, loadPins, pinsKey, withPin, type Keeping, type Pin } from './pins.ts'

const storage = (): Keeping | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function usePins(account: string, projectId: string, sessionId: string) {
  const key = pinsKey(account, projectId, sessionId)
  const [held, setHeld] = useState(() => ({ key, pins: loadPins(storage(), key), kept: true }))
  // Another account, project or design at the same place: theirs, read fresh, never the last one's.
  const now = held.key === key ? held : { key, pins: loadPins(storage(), key), kept: true }
  if (now !== held) setHeld(now)
  const add = useCallback(
    (pin: Pin) =>
      setHeld((was) => {
        const from = was.key === key ? was.pins : loadPins(storage(), key)
        const pins = withPin(from, pin)
        return { key, pins, kept: keepPins(storage(), key, pins) }
      }),
    [key],
  )
  return { pins: now.pins, kept: now.kept, add }
}
