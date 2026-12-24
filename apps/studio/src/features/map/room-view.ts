// Office or Clear (docs/plans/one-place-two-ways.md): the same place with what furnishes it, or with only what one came for. In a
// meeting it is an office and out of one it is clear, until the person says otherwise: what they say is kept on this device, for the
// meeting and for the rest apart. Outside React.
import { useEffect, useState, useSyncExternalStore } from 'react'

const KEY = 'sophia.room.ways.v2'
/** What was kept before there were two of them: clear everywhere. */
const BEFORE = 'sophia.room.clear.v1'

type Where = 'meeting' | 'rest'
/** Whether it is clear there; not said, it is as it is by itself. */
type Said = Partial<Record<Where, boolean>>
const BY_ITSELF: Record<Where, boolean> = { meeting: false, rest: true }

const told = new Set<() => void>()
const tellAll = () => {
  for (const tell of told) tell()
}

function stored(): Said {
  try {
    if (localStorage.getItem(BEFORE) === '1') return { meeting: true, rest: true }
    const is: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (typeof is !== 'object' || is === null) return {}
    const at = (where: Where) => {
      const one: unknown = Reflect.get(is, where)
      return typeof one === 'boolean' ? { [where]: one } : {}
    }
    return { ...at('meeting'), ...at('rest') }
  } catch {
    return {}
  }
}
let said: Said | undefined
let where: Where = 'rest'
const kept = (): Said => (said ??= stored())

export const isClear = (): boolean => kept()[where] ?? BY_ITSELF[where]

/** When it was last another, so the room is seen to change and not only to be so. */
let turned = Number.NEGATIVE_INFINITY
const JUST = 1200
export const justTurned = (): boolean => performance.now() - turned < JUST

export function goClear(clear: boolean): void {
  if (clear === isClear()) return
  said = { ...kept(), [where]: clear }
  turned = performance.now()
  try {
    localStorage.setItem(KEY, JSON.stringify(said))
    localStorage.removeItem(BEFORE)
  } catch {
    // As it is for as long as the page lives.
  }
  tellAll()
}
export const turnRoom = (): void => goClear(!isClear())

/** One is in a meeting from now on, or no longer: the office comes up round whoever is in it, and goes with them. */
export function inMeeting(is: boolean): void {
  const next: Where = is ? 'meeting' : 'rest'
  if (next === where) return
  const was = isClear()
  where = next
  if (isClear() === was) return
  turned = performance.now()
  tellAll()
}

/** While a hand has the switch: how far to clear it is, 0…1. The room follows it, and nothing is said until it lets go. */
let held: number | null = null
export const pulledTo = (): number | null => held
export function pullRoom(at: number | null): void {
  if (at === held) return
  held = at
  tellAll()
}

export const onRoomView = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
/** For as long as the room takes to open, or to be there again: what is written waits for it. */
const TAKES = 1050
export function useTurning(): boolean {
  const is = useClear()
  const [was, setWas] = useState(is)
  useEffect(() => {
    if (was === is) return undefined
    const timer = setTimeout(() => setWas(is), TAKES)
    return () => clearTimeout(timer)
  }, [was, is])
  return was !== is
}
export const useClear = (): boolean => useSyncExternalStore(onRoomView, isClear)
