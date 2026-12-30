// The mark inside a sentence (design 02 section 1: the source sits inside the sentence, and nothing labels the card's
// type): whose words these are, as a family and a glyph. Pure. A mark is decoration beside words that already say it,
// so it carries no name of its own.

/** Sophia's own (her reply, her room), a person's (a guest, a mention), or the work's (a decision, a tool asking). */
export type MarkFamily = 'sophia' | 'person' | 'work'

const FAMILY: Readonly<Record<string, MarkFamily>> = {
  reply: 'sophia',
  room: 'sophia',
  guest: 'person',
  mention: 'person',
  decision: 'work',
  permission: 'work',
  version: 'work',
  build: 'work',
}

/** The family of an icon name; one the pilot does not know is the work's. */
export const familyOf = (icon: string): MarkFamily => (Object.hasOwn(FAMILY, icon) ? (FAMILY[icon] ?? 'work') : 'work')

/** Each glyph as stroked paths on a 20 by 20 square. Sophia's own marks are her light, drawn in CSS, so have none. */
export const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  decision: ['M10 17v-5.5', 'M10 11.5 5.5 6.5V4', 'M10 11.5l4.5-5V4', 'M3.5 6 5.5 4l2 2', 'M12.5 6l2-2 2 2'],
  permission: ['M9.5 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M9.5 10h7.5', 'M14.5 10v2.5', 'M17 10v2'],
  guest: ['M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M4.5 16.5c.8-3 2.9-4.5 5.5-4.5s4.7 1.5 5.5 4.5'],
  mention: ['M13 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M13 7v4.200a1.9 1.9 0 0 0 3.8 0V10a6.8 6.8 0 1 0-2.7 5.4'],
  version: ['M4 8.5 10 5l6 3.5-6 3.5-6-3.500Z', 'M4 12l6 3.5 6-3.5'],
  build: ['M4.5 15.500h11', 'M6.5 15.500v-5', 'M10 15.500V6', 'M13.5 15.500v-7.5'],
}

/** The glyph for an icon name, or null: Sophia's marks have none, and an unknown name draws a plain dot. */
export const glyphOf = (icon: string): readonly string[] | null =>
  Object.hasOwn(GLYPHS, icon) ? (GLYPHS[icon] ?? null) : null
