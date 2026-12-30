// What the app does about how much it draws (docs/plans/graphics.md): what it begins with on this device, when it goes to less or comes back to
// more by itself, and what it says of that. Whoever chose keeps what they chose: then it is only ever offered, and once. Pure.

export type Level = 'low' | 'medium' | 'high'
export type Graphics = 'auto' | Level
const LEVELS: readonly Level[] = ['low', 'medium', 'high']
const under = (level: Level): Level | undefined => LEVELS[LEVELS.indexOf(level) - 1]
const over = (level: Level): Level | undefined => LEVELS[LEVELS.indexOf(level) + 1]

export type Heard =
  | { is: 'chose'; choice: Graphics }
  /** How the card was with the first few drawings. */
  | { is: 'starts'; card: 'slow' | 'even' | 'quick' }
  /** How it went for a while: a frame took so long, in milliseconds, and whether that is too long. */
  | { is: 'went'; slow: boolean; took: number }
  | { is: 'battery'; low: boolean }

/** `lowered`, `saves`: there is less, so that it goes smoothly or lasts; `raised`, `charges`: it is back; `same`: less made no difference, and it is
 * back; `offers`: whoever chose is asked. `was`: what there was before it. */
export interface Says {
  is: 'lowered' | 'saves' | 'raised' | 'charges' | 'same' | 'offers'
  level: Level
  was: Level
}

export interface Mind {
  choice: Graphics
  level: Level
  /** What this device was able to as it began; and how far it goes by itself: what was too much twice isn't tried again. */
  able: Level
  top: Level
  fell: readonly Level[]
  /** What there was before it went to less, and how long a frame took: whether that was of use is seen by it. */
  tried: { from: Level; took: number } | null
  /** Less was of no use: it isn't the drawing that is slow. */
  settled: boolean
  /** How many times it went well since anything changed. */
  well: number
  /** There is less only for the battery; what there was before. */
  saved: Level | null
  offered: readonly Level[]
}

export const mindOf = (choice: Graphics): Mind => ({
  choice,
  level: choice === 'auto' ? 'medium' : choice,
  able: 'medium',
  top: 'medium',
  fell: [],
  tried: null,
  settled: false,
  well: 0,
  saved: null,
  offered: [],
})

interface Then {
  mind: Mind
  says: Says | null
}
const nothing = (mind: Mind): Then => ({ mind, says: null })
/** To another level, and what is said of it. */
const goes = (mind: Mind, level: Level, is: Says['is'], also: Partial<Mind> = {}): Then => ({
  mind: { ...mind, level, well: 0, ...also },
  says: { is, level, was: mind.level },
})

const BEGINS = { slow: 'low', even: 'medium', quick: 'high' } as const
/** Less has to make a frame this much quicker to have been of use; and it went well so many times before there is more again. */
const HELPS = 0.9
const ENOUGH = 8

function wentSlow(mind: Mind, took: number): Then {
  const { level, tried, choice, offered, settled } = mind
  const less = under(level)
  if (choice !== 'auto') {
    if (!less || offered.includes(level)) return nothing(mind)
    return { mind: { ...mind, offered: [...offered, level] }, says: { is: 'offers', level: less, was: level } }
  }
  if (tried && took > tried.took * HELPS) return goes(mind, tried.from, 'same', { tried: null, settled: true })
  if (!less || settled) return nothing({ ...mind, well: 0 })
  // It had come back to this, and it is too much again.
  const top = mind.fell.includes(level) ? less : mind.top
  return goes(mind, less, 'lowered', { tried: { from: level, took }, top, fell: [...mind.fell, level] })
}

function wentWell(mind: Mind): Then {
  const next = { ...mind, well: mind.well + 1, tried: null }
  const more = over(mind.level)
  const canRise = mind.choice === 'auto' && mind.saved === null && mind.level !== mind.top
  return canRise && more && next.well >= ENOUGH ? goes(next, more, 'raised') : nothing(next)
}

function ofBattery(mind: Mind, low: boolean): Then {
  if (mind.choice !== 'auto') return nothing(mind)
  if (low && mind.level !== 'low' && mind.saved === null) return goes(mind, 'low', 'saves', { saved: mind.level })
  if (!low && mind.saved !== null) return goes(mind, mind.saved, 'charges', { saved: null })
  return nothing(mind)
}

/** Someone chose, or left it to the device again: then there is what that can take. */
const chosen = ({ able }: Mind, choice: Graphics): Mind => ({
  ...mindOf(choice),
  level: choice === 'auto' ? able : choice,
  able,
  top: able,
})
function begins(mind: Mind, able: Level): Mind {
  const goesByIt = mind.choice === 'auto' && mind.saved === null
  return { ...mind, able, top: able, level: goesByIt ? able : mind.level }
}

export function hears(mind: Mind, heard: Heard): Then {
  if (heard.is === 'chose') return nothing(chosen(mind, heard.choice))
  if (heard.is === 'starts') return nothing(begins(mind, BEGINS[heard.card]))
  if (heard.is === 'battery') return ofBattery(mind, heard.low)
  return heard.slow ? wentSlow(mind, heard.took) : wentWell(mind)
}
