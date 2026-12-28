// What the evening at the table is about (table-story.ts, docs/plans/one-table.md): a toy Mara makes for her nephew, from how two gears turn each other
// to the sheets she cuts along. All of it is simulated. What is said of paint is the name of the standard toys are painted by.
import type { ExplainsPage, SubjectPart } from '../src/next/self/things/explains.ts'
import type { LetterContent } from '../src/next/self/things/letter.ts'
import type { ReadyContent } from '../src/next/self/things/ready.ts'
import type { ReportContent } from '../src/next/self/things/report.ts'
import type { WeekendContent } from '../src/next/self/things/weekend.ts'
import { BIG, cutOf, pathOf } from './gears/shape.ts'

export const SMALL = 'Small gear'
export const LARGE = 'Big gear'
export type PartId = 'push' | 'turns' | 'strong' | 'cut'
export const PARTS: readonly (SubjectPart & { id: PartId })[] = [
  { id: 'push', name: 'How they push' },
  { id: 'turns', name: 'How many turns' },
  { id: 'strong', name: 'Fast or strong' },
  { id: 'cut', name: 'Cutting them out' },
]
export const PAGES: Readonly<Record<'push' | 'strong', ExplainsPage>> = {
  push: {
    part: 'push',
    title: 'Why one gear turns the other',
    lead: 'A tooth can only push the one in front of it.',
    reads: [
      { name: SMALL, is: '0 turns' },
      { name: LARGE, is: '0 turns' },
    ],
  },
  strong: {
    part: 'strong',
    title: 'The small one is fast, the big one is strong',
    lead: 'It goes round less, and pushes that much harder.',
    reads: [
      { name: 'Slower', is: '1×' },
      { name: 'Stronger', is: '1×' },
    ],
  },
}
export const FROM = 'From what she knows. Nothing was looked up.'

export const REPORT: ReportContent = {
  id: 'paint',
  name: 'Safe paint',
  file: 'Safe paint for him.txt',
  title: 'Which paint is safe for a seven-year-old?',
  answer: 'Look for EN 71-3 on the tin.',
  points: [
    {
      says: 'It’s Europe’s rule for toys.',
      why: 'It says how much of a metal may come off when a child touches or licks it.',
    },
    { says: 'Leave the teeth bare.', why: 'Paint makes them thicker, and then they stick.' },
    { says: 'Let it dry as long as the tin says.', why: 'Dry to the touch isn’t dry all through.' },
  ],
  sources: [
    { name: 'EN 71-3', of: 'Safety of toys, part 3' },
    { name: 'Directive 2009/48/EC', of: 'Safety of toys, the law it belongs to' },
    { name: 'A maker of milk paint', of: 'What is in the tin' },
    { name: 'A maker of acrylic paint', of: 'What is in the tin' },
    { name: 'A toymaker’s notebook', of: 'Wooden gears that turn' },
    { name: 'A shop in town', of: 'Couldn’t be opened' },
  ],
}

export const LETTER: LetterContent = {
  id: 'letter',
  name: 'Letter to Inés',
  file: 'Letter to Inés.txt',
  card: 'A card for Inés.png',
  paragraphs: [
    { id: 'hi', parts: [{ t: 'Inés,' }] },
    {
      id: 'toy',
      parts: [
        { t: 'I’m making Leo something that turns,', from: 'y1' },
        { t: 'and I’d like to bring it myself.', from: 'y7' },
      ],
      shorter: [
        { t: 'I’m making Leo something that turns.', from: 'y1' },
        { t: 'I’ll bring it myself.', from: 'y7' },
      ],
      warmer: [
        { t: 'I’m making Leo something that turns,', from: 'y1' },
        { t: 'with my own hands, and I want to see his face when he turns it.' },
      ],
    },
    {
      id: 'come',
      parts: [{ t: 'My train gets in on Friday the 15th. Can I stay the weekend?' }],
      shorter: [{ t: 'I’m there on Friday the 15th.' }],
      warmer: [{ t: 'My train gets in on Friday the 15th. Can I stay the weekend, and help with the cake?' }],
    },
    { id: 'bye', parts: [{ t: 'Mara' }] },
  ],
}

export const WEEK: WeekendContent = {
  id: 'week',
  name: 'Your January',
  file: 'Your January.txt',
  of: 'The days that matter for it',
  days: ['Saturday 9', 'Friday 15', 'Saturday 16'],
  hours: { from: 9, to: 21 },
  wide: 640,
  blocks: [
    { id: 'rain', day: 0, from: 9, len: 1, name: 'Rain all day', kind: 'free' },
    { id: 'make', day: 0, from: 10.5, len: 3, name: 'Make the gears', note: 'Cut, sand, try' },
    { id: 'paint', day: 0, from: 15, len: 1.5, name: 'Paint them', tint: 'mint' },
    { id: 'train', day: 1, from: 17.7, len: 2.3, name: 'Train to Inés', kind: 'train', way: 'there', sure: true },
    { id: 'party', day: 2, from: 15, len: 3, name: 'Leo is seven', tint: 'cream' },
  ],
}

/** So many millimetres is the measure of the model: a small one of eight teeth is as large as a coaster. */
const MM = 32
/** A sheet to cut along, at its real size: what is black is cut. */
function sheetOf(teeth: number): { svg: string; size: string } {
  const cut = cutOf(teeth)
  const all = Math.ceil(2 * (cut.tip * MM + 6))
  const half = all / 2
  const path = pathOf(cut, MM, 0, { x: half, y: half })
  return {
    size: `${String(all)} × ${String(all)} mm`,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${String(all)}mm" height="${String(all)}mm" viewBox="0 0 ${String(all)} ${String(all)}"><path d="${path}" fill="none" stroke="#17161c" stroke-width="0.7" vector-effect="non-scaling-stroke"/><path d="M${String(half - 3)} ${String(half)}h6M${String(half)} ${String(half - 3)}v6" stroke="#17161c" stroke-width="0.4"/></svg>`,
  }
}
export function readyWith(teeth: number, finish: string): ReadyContent {
  const [small, big] = [sheetOf(teeth), sheetOf(BIG)]
  const [name, turns] = [`Small gear, ${String(teeth)} teeth`, (BIG / teeth).toFixed(teeth === 8 ? 0 : 1)]
  return {
    id: 'ready',
    name: 'Ready to build',
    file: 'Ready to build.txt',
    title: 'Ready to build',
    sheets: [
      { name, ...small },
      { name: `Big gear, ${String(BIG)} teeth`, ...big },
    ],
    gets: ['Beech or birch, 12 mm thick', 'Two dowels, 8 mm', 'A tin of paint with EN 71-3 on it'],
    files: [
      { name: 'The toy as it works', says: 'One page, with everything you changed' },
      { name: 'How it should behave', says: `${turns} turns of the small one for one of the big one` },
      { name: 'How it looks', says: 'Its colours, its wood and four pictures' },
    ],
    brief: [
      'Build this toy as a page.',
      `Two gears, ${String(teeth)} and ${String(BIG)} teeth: ${turns} turns of the small one for one of the big one.`,
      `Made of: ${finish}. It can be turned by hand, and by a button with a speed from 0.2 to 3 turns a second.`,
      'The teeth have a little room, or they stick.',
    ].join('\n'),
  }
}
