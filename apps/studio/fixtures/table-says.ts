// What is meant by what is said at the table (table-does.ts), worked out from what is there and not from set phrases: which piece, by its name or by
// what the hand is on; what of it, by its controls, its colours and its days; and what is asked about it. Where something is said that is
// about nothing there, it is null, and she says what she can do instead. Pure: no page, and nothing is sent anywhere.
import type { PartId } from './gears/finish.ts'
import {
  clean,
  colourIn,
  mix,
  NAMES,
  numberIn,
  partsOf,
  whichIn,
  type Colour,
  type Meant,
  type Which,
} from './table-words.ts'

export type { Colour, Which }
export type Base = 'wood' | 'card' | 'clear'
export type Want =
  /** `which`: null where nothing says which of them is meant. */
  | { does: 'paint'; which: Which | null; colour: Colour | null }
  | { does: 'teeth'; teeth: number | null }
  | { does: 'speed'; to: number }
  | { does: 'turn' | 'stop' | 'again' | 'close' | 'all' | 'dislike' | 'thanks' | 'hello' }
  /** How it works is shown; what is another than before is said; what was read goes into it; and the subject goes on. */
  | { does: 'show' | 'changed' | 'learn' | 'next' }
  /** By so many versions; null: to the first one. */
  | { does: 'undo'; by: number | null }
  | { does: 'made'; of: Base }
  | { does: 'compare'; of: readonly [Base, Base] }
  | { does: 'open'; id: string }
  /** Something that will be there, and isn’t yet. */
  | { does: 'missing'; id: string }
  | { does: 'move'; block: string | null; day: number | null; by: number; to: number | null }
  | { does: 'letter'; how: 'warmer' | 'shorter' }
  | { does: 'tell'; what: 'size' | 'stuck' | 'turns' | 'print' | 'train' | 'cost' | 'long' | 'teeth' | 'when' }
/** What there is on the table, as far as what is said may be about it. */
export interface There extends Meant {
  open: string | null
  has: readonly string[]
  speed: number
  teeth: number
  /** The paint there is on each; null where there is none. */
  look: Readonly<Record<PartId, string | null>>
  /** The days of the week that is there, by their names. */
  days?: readonly string[] | undefined
}

/* ── What is wanted, a kind to each ── */
type Reads = (text: string, there: There) => Want | readonly Want[] | null
const isOf = (there: There, id: string) => there.open === id
const paints: Reads = (text, there) => {
  if (
    /\b(?:no paint|without paint|(?:take|remove|get rid of|clean|strip) .*paint|unpaint|plain|natural|bare)\b/u.test(
      text,
    )
  )
    return { does: 'paint', which: whichIn(text, there) ?? 'both', colour: null }
  const colour = colourIn(text)
  if (!colour || text.endsWith('?')) return null
  // Said of a thing, a picture is asked for, and not its colour.
  if ('like' in colour && /^(?:show|open|where)/u.test(text)) return null
  return { does: 'paint', which: whichIn(text, there), colour }
}
const BOTH = ['small', 'big'] as const
/** One takes the other’s; or each is a little lighter or darker than it is. */
const shades: Reads = (text, there) => {
  const { small, big } = there.look
  if (/\b(?:swap|switch|exchange)\b.*\b(?:colou?rs?|them|paint)\b/u.test(text))
    return BOTH.map((which) => {
      const hex = which === 'small' ? big : small
      return { does: 'paint', which, colour: hex === null ? null : { hex, name: 'each other’s colour' } }
    })
  const way = /\b(?:lighter|paler|brighter)\b/u.test(text) ? 255 : /\bdarker\b/u.test(text) ? 20 : null
  if (way === null || (small === null && big === null)) return null
  const which = whichIn(text, there) ?? 'both'
  const name = way === 255 ? 'a lighter colour' : 'a darker colour'
  return BOTH.flatMap((part): Want[] => {
    const hex = there.look[part]
    if (hex === null || (which !== 'both' && which !== part)) return []
    return [{ does: 'paint', which: part, colour: { hex: mix(hex, way, 0.28), name } }]
  })
}
const teeth: Reads = (text, there) => {
  if (!/\bteeth\b|\btooth\b/u.test(text) || /\b(?:why|paint)\b|\?$/u.test(text)) return null
  // «The small one» is no number of them: it is the word before.
  const said =
    numberIn(/(\S+) (?:teeth|tooth)\b/u.exec(text)?.[1] ?? '') ?? numberIn(/\bteeth to (\S+)/u.exec(text)?.[1] ?? '')
  if (said !== null) return { does: 'teeth', teeth: said }
  const by = /\b(?:more|extra)\b/u.test(text) ? 2 : /\b(?:less|fewer)\b/u.test(text) ? -2 : 0
  return { does: 'teeth', teeth: by === 0 ? null : there.teeth + by }
}
const to = (is: number): Want => ({ does: 'speed', to: Math.round(Math.min(3, Math.max(0.2, is)) * 10) / 10 })
const MORE = (speed: number) => Math.max(2, speed + 0.6)
const LESS = (speed: number) => Math.min(0.4, speed * 0.6)
/** What is too much of one is asked to be the other. */
const SPEEDS: readonly (readonly [RegExp, (speed: number) => number])[] = [
  [/\bhalf (?:as fast|the speed)\b/u, (speed) => speed / 2],
  [/\b(?:twice as fast|double)\b/u, (speed) => speed * 2],
  [/\b(?:full speed|as fast as|top speed|maximum)\b/u, () => 3],
  [/\b(?:too|so) (?:fast|quick)\b/u, LESS],
  [/\b(?:too|so) slow(?:ly)?\b/u, MORE],
  [/\b(?:fast|faster|quick|quicker|speed (?:it )?up)\b/u, MORE],
  [/\b(?:slow|slower|slowly)\b/u, LESS],
]
const speeds: Reads = (text, { speed }) => {
  const said = /\bturns? (?:a|per) second\b|\bspeed (?:to|at)\b/u.test(text) ? numberIn(text) : null
  if (said !== null) return to(said)
  const by = SPEEDS.find(([is]) => is.test(text))?.[1]
  return by && !text.endsWith('?') ? to(by(speed)) : null
}
const runs: Reads = (text) => {
  if (/^(?:please )?(?:stop|pause|hold|freeze)(?: it| that| the toy| turning| still)?$/u.test(text))
    return { does: 'stop' }
  if (/^(?:start|begin) (?:again|over)$|^reset\b/u.test(text)) return { does: 'again' }
  return /^(?:(?:please )?(?:turn|run|start|spin|play)(?: it| the toy| them)?(?: on)?(?: again)?(?: for .*)?|make it (?:turn|go|spin))$/u.test(
    text,
  )
    ? { does: 'turn' }
    : null
}
const BACK =
  /\b(?:undo|go back|the one before|as it was|before that|revert|(?:liked|preferred) (?:it|that) before|better before|put (?:it|that|the .*) back|previous(?: one| version)?|(?:first|last|earlier) version)\b/u
const goesBack: Reads = (text) => {
  // «Back to the wood one» is one of them by its name, and not the one before.
  if (!BACK.test(text) || BASES.some(([, is]) => is.test(text))) return null
  if (/\b(?:first|original|beginning)\b/u.test(text)) return { does: 'undo', by: null }
  return { does: 'undo', by: /\btwo|\b2\b|\btwice\b/u.test(text) ? 2 : 1 }
}
const BASES: readonly (readonly [Base, RegExp])[] = [
  ['wood', /\bwood(?:en)?\b/u],
  ['card', /\bcard(?:board)?\b/u],
  ['clear', /\b(?:clear|plastic|transparent|see-?through|glass)\b/u],
]
const basesIn = (text: string) => BASES.filter(([, is]) => is.test(text)).map(([id]) => id)
/** Two of them at once are compared, however that is said: it is read whole, for it may have a comma in it. */
function compares(text: string): Want | null {
  const [a, b, more] = basesIn(text)
  return a && b && !more ? { does: 'compare', of: [a, b] } : null
}
const madeOf: Reads = (text) => {
  const all = basesIn(text)
  const [a] = all
  // A card one sends is no card one cuts.
  if (!a || all.length > 1 || text.endsWith('?') || /\b(?:letter|postcard|a card)\b/u.test(text)) return null
  return /\b(?:make|build|in|of|take|want|back to|prefer|go with|the|if|about)\b/u.test(text)
    ? { does: 'made', of: a }
    : null
}
/** The days there are until her calendar has more. */
export const THREE_DAYS: readonly string[] = ['Saturday 9', 'Friday 15', 'Saturday 16']
const WEEKDAY = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today)\b/u
const NTH = /\b(\d{1,2})(?:st|nd|rd|th)\b/u
const IN_WORDS = [
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
  'thirteenth',
  'fourteenth',
  'fifteenth',
  'sixteenth',
  'seventeenth',
]
const nthIn = (text: string): number | null => {
  const word = IN_WORDS.findIndex((one) => new RegExp(`\\b${one}\\b`, 'u').test(text))
  const said = NTH.exec(text)?.[1]
  return said ? Number(said) : word < 0 ? null : word + 9
}
const BLOCKS: readonly (readonly [string, RegExp])[] = [
  ['paint', /\bpaint(?:ing)?\b/u],
  ['make', /\b(?:gears?|cut(?:ting)?|mak(?:e|ing))\b/u],
  ['train', /\btrain\b/u],
]
/** Nobody cuts wood at four in the morning: before nine it is the afternoon, unless it is said. */
const isAfternoon = (hour: number, said: string | undefined) =>
  hour < 12 && (said === 'pm' || (hour < 9 && said !== 'am'))
/** From nine in the morning to nine at night, by the half hour; null where it says none of those. */
function hourIn(text: string): number | null {
  const said = /\b(?:at|to) (\d{1,2}|[a-z]+)(?::(\d\d))?(?: ?(am|pm|o.clock))?\b/u.exec(text)
  const hour = numberIn(said?.[1] ?? '')
  if (!said || hour === null) return null
  const h = isAfternoon(hour, said[3]) ? hour + 12 : hour
  return h >= 9 && h <= 21 ? h + (Number(said[2] ?? 0) >= 30 ? 0.5 : 0) : null
}
function hoursIn(text: string): number {
  const way = /\bearlier\b/u.test(text) ? -1 : Number(/\blater\b/u.test(text))
  if (/\bhalf an hour\b/u.test(text)) return way * 0.5
  return way * (/\b(?:two|2) hours\b/u.test(text) ? 2 : 1)
}
/** `NOT_IN_PLAN`: a day it speaks of, which isn’t one of those there. */
export const NOT_IN_PLAN = -1
function dayIn(text: string, days: readonly string[]): number | null {
  const [weekday, nth] = [WEEKDAY.exec(text)?.[1], nthIn(text)]
  if (!weekday && nth === null) return null
  // By its name, its number, or both: the first there is of that name.
  const at = days.findIndex(
    (day) =>
      (nth === null || day.endsWith(` ${String(nth)}`)) &&
      (!weekday || day.slice(0, 3).toLowerCase() === weekday.slice(0, 3)),
  )
  return at < 0 ? NOT_IN_PLAN : at
}
const moves: Reads = (text, there) => {
  const isPlan = isOf(there, 'week') && /\b(?:do it|do that|start|begin|on)\b/u.test(text)
  if (!isPlan && !/\b(?:move|put|shift|earlier|later|bring|push|start (?:cutting|painting|making))\b/u.test(text))
    return null
  const [day, by, hour] = [dayIn(text, there.days ?? THREE_DAYS), hoursIn(text), hourIn(text)]
  if (day === null && by === 0 && hour === null) return null
  if (!there.has.includes('week')) return { does: 'missing', id: 'week' }
  return { does: 'move', block: BLOCKS.find(([, is]) => is.test(text))?.[0] ?? null, day, by, to: hour }
}
const WARMER = /\b(?:warm|warmer|kinder|softer|nicer|friendlier|more personal|cold|dry|formal)\b/u
const SHORTER = /\b(?:short|shorter|brief|briefer|less|too long|cut .*down)\b/u
const letters: Reads = (text, there) => {
  if (!isOf(there, 'letter') && !/\bletter\b/u.test(text)) return null
  const [isWarmer, isShorter] = [WARMER.test(text), SHORTER.test(text)]
  // One at a time: which of them comes first is hers who asks.
  if (isWarmer === isShorter) return null
  if (!there.has.includes('letter')) return { does: 'missing', id: 'letter' }
  return { does: 'letter', how: isWarmer ? 'warmer' : 'shorter' }
}
const ASKS: readonly (readonly [Extract<Want, { does: 'tell' }>['what'], RegExp])[] = [
  ['stuck', /\bwhy (?:did|does|was|is) (?:it|that) (?:stick|stuck|sticking|jam)/u],
  ['size', /\bhow (?:big|large|wide|tall)\b|\bwhat size\b/u],
  ['print', /\b(?:print|printer|3d print)\b/u],
  ['turns', /\bhow (?:many times|often|far)\b|\bhow many turns\b/u],
  ['teeth', /\bhow many teeth\b/u],
  ['train', /\b(?:when|what time|what day|which day)\b.*\b(?:train|leave|travel|arrive)\b/u],
  ['when', /\bwhen (?:am|do|will|can|should) i\b|\bwhich day\b|\bwhat day\b/u],
  ['long', /\bhow long\b/u],
  ['cost', /\b(?:cost|costs|price|how much|expensive|cheap)\b/u],
]
const asks: Reads = (text) => {
  const what = ASKS.find(([, is]) => is.test(text))?.[0]
  return what ? { does: 'tell', what } : null
}
const opens: Reads = (text, { has }) => {
  if (/\b(?:put (?:it|this|that) away|close (?:it|this|that)|hide (?:it|this|that))\b/u.test(text))
    return { does: 'close' }
  if (/\b(?:show me (?:it all|everything|all of it)|everything|what have we made|all (?:of it|we made))\b/u.test(text))
    return { does: 'all' }
  if (
    !/\b(?:open|show|see|where|find|bring|look at|back to|give me|what did|what's in|read|need to (?:buy|get)|safe)\b/u.test(
      text,
    )
  )
    return null
  const all = NAMES.filter(([, is]) => is.test(text)).map(([id]) => id)
  const id = all.find((one) => has.includes(one))
  if (id) return { does: 'open', id }
  return all[0] ? { does: 'missing', id: all[0] } : null
}
const dislikes: Reads = (text) =>
  /\b(?:don.?t (?:really )?like|hate|ugly|not (?:quite )?right|something else)\b/u.test(text)
    ? { does: 'dislike' }
    : null

/** What is asked of what was made, and of what was read. */
const ABOUT_IT: readonly (readonly ['show' | 'changed' | 'learn' | 'next', RegExp])[] = [
  ['show', /\bshow (?:me|us) how (?:it|this|that) works\b|\bhow does (?:it|this) work\b|\bdemonstrate\b/u],
  ['changed', /\bwhat(?:'s| has| is)? (?:changed|different|new)\b|\bwhat did you change\b/u],
  ['learn', /\b(?:these|those|the|your) learnings?\b|\bwhat you (?:learn|read|found) there\b/u],
  ['next', /\b(?:continue|go on|carry on) with the (?:lesson|subject)\b|\b(?:the )?next part\b/u],
]
const abouts: Reads = (text) => {
  const does = ABOUT_IT.find(([, is]) => is.test(text))?.[0]
  return does ? { does } : null
}

/** What is only said, and asks for nothing. */
const kindly: Reads = (text) => {
  if (
    /^(?:thanks|thank you|lovely|perfect|great|nice|i love (?:it|this)|that's (?:lovely|great|perfect|nice))\b/u.test(
      text,
    )
  )
    return { does: 'thanks' }
  return /^(?:hello|hi|hey|are you there)\b/u.test(text) ? { does: 'hello' } : null
}

/** One that can only be one thing comes before one that may be several. */
const FIRST: readonly Reads[] = [kindly, abouts, dislikes, goesBack, asks, letters, moves, opens]
const READS: readonly Reads[] = FIRST.concat(teeth, madeOf, runs, speeds, shades, paints)
/** All of it, in the order it is said; null where a part of it isn’t understood, for it isn’t done by halves. */
export function wants(said: string, there: There): readonly Want[] | null {
  const text = clean(said)
  const whole = compares(text)
  if (whole) return [whole]
  const all: Want[] = []
  let now = there
  for (const part of partsOf(text)) {
    const want = READS.map((read) => read(part, now)).find((one) => one !== null)
    if (!want) return null
    for (const one of [want].flat() as readonly Want[]) {
      all.push(one)
      if (one.does === 'paint' && one.which) now = { ...now, last: one.which }
    }
  }
  return all.length > 0 ? all : null
}
