// The words of what is said at the table (table-says.ts): its colours, its numbers, which of the two is meant and what each thing is called. Pure.
import type { PartId } from './gears/finish.ts'

export type Which = PartId | 'both'
/** A colour by its name; or taken from the picture that was brought: the thing in it, or what is behind that. */
export type Colour = { hex: string; name: string } | { like: 'thing' | 'behind' }

export const COLOURS: Readonly<Record<string, string>> = {
  red: '#d9483b',
  blue: '#4a7fd0',
  green: '#4c9a63',
  yellow: '#eab63a',
  orange: '#e8813a',
  pink: '#e58aa6',
  purple: '#7a5bc4',
  violet: '#7a5bc4',
  white: '#f3f0ea',
  black: '#2b2a30',
  grey: '#8d8c93',
  gray: '#8d8c93',
  brown: '#8a5a3c',
  turquoise: '#3fa79c',
  teal: '#3fa79c',
}
export const mix = (hex: string, to: number, k: number) =>
  `#${[1, 3, 5]
    .map((i) => {
      const x = Number.parseInt(hex.slice(i, i + 2), 16)
      return Math.round(x + (to - x) * k)
        .toString(16)
        .padStart(2, '0')
    })
    .join('')}`

/** What each thing is called, besides its own name. */
export const NAMES: readonly (readonly [id: string, is: RegExp])[] = [
  ['paint', /\b(?:paint (?:one|report|page)|the paint|report|en 71|which paint|what .*paint|did you find|safe)\b/u],
  ['ready', /\b(?:sheets?|package|plans?|cut(?:ting)? (?:list|sheet)s?|shopping|need to (?:buy|get))\b/u],
  ['week', /\b(?:week|calendar|january|days|plan)\b/u],
  ['letter', /\bletter\b/u],
  ['ways', /\b(?:three ways|ways|pictures|directions)\b/u],
  ['turns', /\blesson\b/u],
  ['gears', /\b(?:explanation|how gears turn)\b/u],
  ['trip', /\b(?:trip|journey|map|weather|forecast|way there|way to)\b/u],
  ['how', /\b(?:options|train or|ways there)\b/u],
  ['belt', /\bbelt\b/u],
  ['notebook', /\b(?:notebook|link|what i brought)\b/u],
  ['card', /\b(?:postcard|the card|his card)\b/u],
  ['brought', /\b(?:kite|picture|photo)\b/u],
  ['flat', /\b(?:list|flat)\b/u],
  ['toy', /\btoy\b/u],
]
const NUMBERS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
]
export const numberIn = (text: string): number | null => {
  const digits = /\d+(?:\.\d+)?/u.exec(text)?.[0]
  if (digits) return Number(digits)
  const word = NUMBERS.findIndex((name) => new RegExp(`\\b${name}\\b`, 'u').test(text))
  return word < 0 ? null : word
}

/* ── Which of the two ── */
const isBoth = (text: string) => /\b(?:both|all of (?:it|them)|the two|them|everything|whole)\b/u.test(text)
const isSmall = (text: string) => /\b(?:small|smaller|little|tiny)\b/u.test(text)
const isBig = (text: string) => /\b(?:big|bigger|large)\b/u.test(text)
export interface Meant {
  /** Which of the two the hand is on, or was. */
  pointed: PartId | null
  /** Which of them was spoken of last. */
  last: Which | null
}
export function whichIn(text: string, { last, pointed }: Meant): Which | null {
  if (isBoth(text) || (isSmall(text) && isBig(text))) return 'both'
  if (isSmall(text)) return 'small'
  if (isBig(text)) return 'big'
  if (/\bother one\b/u.test(text) && last && last !== 'both') return last === 'big' ? 'small' : 'big'
  return pointed
}

export function colourIn(text: string): Colour | null {
  if (/\blike (?:the |that |his )?(?:sky|background)\b|\bcolou?r of (?:the |that )?sky\b/u.test(text))
    return { like: 'behind' }
  if (
    /\blike (?:his|the|that|this|my) (?:kite|picture|photo|one there)\b|\b(?:his|the) kite\b|\blike (?:this|that)$/u.test(
      text,
    )
  )
    return { like: 'thing' }
  const name = Object.keys(COLOURS).find((one) => new RegExp(`\\b${one}\\b`, 'u').test(text))
  const hex = name && COLOURS[name]
  if (!name || !hex) return null
  if (/\b(?:light|lighter|pale|soft)\b/u.test(text)) return { hex: mix(hex, 255, 0.42), name: `light ${name}` }
  if (/\bdark(?:er)?\b/u.test(text)) return { hex: mix(hex, 20, 0.36), name: `dark ${name}` }
  return { hex, name }
}

/* ── What is said, a part at a time ── */
/** What is asked kindly is still asked for: «Could it be green?» is no question. */
const ASKED =
  /^(?:(?:can|could|would|will) (?:you|we|i|it|they|the|this|that|he)\b|what if\b|how about\b|what about\b|shall we\b|let's\b|may i\b)/u
const plain = (text: string) =>
  text
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[“”"!:]|\.(?!\d)/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
export function clean(text: string): string {
  const is = plain(text).replace(/^(?:(?:no|and|so|well|hey|sophia), |(?:now|please|ok|okay|actually),? )+/u, '')
  return ASKED.test(is) ? is.replace(/\s*\?+$/u, '') : is
}
const POLITE = /^(?:and|now|please|then|could you|can you|would you|will you|i want you to|i'd like you to|let's) /u
const NEXT =
  /\s*(?:,\s*(?:and )?|;|\band then\b|\bthen\b|\band\b(?= (?:make|paint|turn|give|put|move|this|that|the (?:big|small|other)|slow|speed|stop|show|open|go|run|it)\b))\s*/u
/** One thing after another, where several are said at once. */
export const partsOf = (text: string): readonly string[] =>
  text
    .split(NEXT)
    .map((one) => one.replace(POLITE, '').trim())
    // What is only polite is no more of it.
    .filter((one) => one !== '' && !/^(?:please|sophia|instead)$/u.test(one))
