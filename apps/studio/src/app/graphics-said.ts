// What is said when there is more or less of it (graphics-mind.ts): one line where every notice is, with the way back beside it.
import { useEffect } from 'react'
import { chooseGraphics, hearGraphics, onSaid, type Level, type Says } from './graphics.ts'
import type { ShowToast } from './Toast.tsx'

export const LEVEL_SAID: Readonly<Record<Level, string>> = { low: 'Low', medium: 'Medium', high: 'High' }

const SAID: Readonly<Record<Says['is'], (says: Says) => string>> = {
  lowered: () => 'Lighter graphics, to keep it smooth',
  saves: () => 'Low battery: lighter graphics',
  raised: () => 'It runs smoothly: graphics are back',
  charges: () => 'Charging: graphics are back',
  same: () => 'Lighter made no difference: graphics are back',
  offers: ({ was }) => `${LEVEL_SAID[was]} graphics are slow here`,
}
export const saidOf = (says: Says): string => SAID[says.is](says)

/** What its press does: where it went to less by itself, what there was is kept from then on; what is offered is taken. */
export function pressOf({ is, level, was }: Says): { act: string; to: Level } | null {
  if (is === 'offers') return { act: `Use ${LEVEL_SAID[level]}`, to: level }
  return is === 'lowered' || is === 'saves' ? { act: 'Undo', to: was } : null
}

/** The battery, where the browser says it: under this much and not on the wire there is less, and more again once it is charged this far. */
const BATTERY = { low: 0.2, enough: 0.3 }
interface Battery extends EventTarget {
  charging: boolean
  level: number
}
type WithBattery = Navigator & { getBattery?: () => Promise<Battery> }

function followBattery(signal: AbortSignal): void {
  const { getBattery } = navigator as WithBattery // not every browser has it
  void getBattery
    ?.call(navigator)
    .then((battery) => {
      if (signal.aborted) return
      const look = () => {
        if (!battery.charging && battery.level <= BATTERY.low) hearGraphics({ is: 'battery', low: true })
        else if (battery.charging || battery.level >= BATTERY.enough) hearGraphics({ is: 'battery', low: false })
      }
      look()
      for (const what of ['chargingchange', 'levelchange']) battery.addEventListener(what, look, { signal })
    })
    .catch(() => undefined)
}

export function useGraphicsSaid(on: boolean, show: ShowToast): void {
  useEffect(() => {
    if (!on) return undefined
    const quiet = onSaid((says) => {
      const press = pressOf(says)
      if (press) show(saidOf(says), () => chooseGraphics(press.to), press.act)
      else show(saidOf(says))
    })
    const ends = new AbortController()
    followBattery(ends.signal)
    return () => {
      quiet()
      ends.abort()
    }
  }, [on, show])
}
