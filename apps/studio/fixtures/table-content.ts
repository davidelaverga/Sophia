// What the evening at the table is about (table-story.ts, docs/plans/one-table.md): a toy Mara makes for her nephew, from how two gears turn each other
// to the sheets she cuts along. All of it is simulated. What is said of paint is the name of the standard toys are painted by.
import type { ExplainsPage } from '../src/next/self/things/explains.ts'
import type { LetterContent } from '../src/next/self/things/letter.ts'
import type { SubjectPart } from '../src/next/self/things/parts.ts'
import { said } from '../src/next/self/things/read-report.ts'
import type { ReadyContent, ReadySheet } from '../src/next/self/things/ready.ts'
import type { ReportContent } from '../src/next/self/things/report.ts'
import type { WeekendContent } from '../src/next/self/things/weekend.ts'
import type { Look } from './gears/finish.ts'
import { BIG, cutOf, pairOf, pathOf } from './gears/shape.ts'
import type { Toy } from './table-toy.ts'

export const SMALL = 'Small gear'
export const LARGE = 'Big gear'
export type PartId = 'push' | 'turns' | 'strong' | 'cut' | 'three'
export const PARTS: readonly (SubjectPart & { id: PartId })[] = [
  { id: 'push', name: 'How they push' },
  { id: 'turns', name: 'How many turns' },
  { id: 'strong', name: 'Fast or strong' },
  { id: 'cut', name: 'Cutting them out' },
]
/** It wasn’t part of it until it was asked for. */
export const THREE: SubjectPart & { id: PartId } = { id: 'three', name: 'Three in a row' }
export const FIRST = 'First'
export const LAST = 'Last'
export const PAGES: Readonly<Record<'push' | 'strong' | 'three', ExplainsPage>> = {
  three: {
    part: 'three',
    title: 'The last one turns like the first',
    lead: 'The one in the middle only passes it on.',
    reads: [
      { name: FIRST, is: '0 turns' },
      { name: LAST, is: '0 turns' },
    ],
  },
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
  is: {
    title: 'Which paint is safe for a seven-year-old?',
    answer: said('Look for EN 71-3 on the tin.'),
    lead: [],
    points: [
      {
        says: said('It’s Europe’s rule for toys.'),
        why: said('It says how much of a metal may come off when a child touches or licks it.'),
        rest: [],
      },
      { says: said('Leave the teeth bare.'), why: said('Paint makes them thicker, and then they stick.'), rest: [] },
      {
        says: said('Let it dry as long as the tin says.'),
        why: said('Dry to the touch isn’t dry all through.'),
        rest: [],
      },
    ],
    sources: [
      { name: 'EN 71-3', of: 'Safety of toys, part 3' },
      { name: 'Directive 2009/48/EC', of: 'Safety of toys, the law it belongs to' },
      { name: 'A maker of milk paint', of: 'What is in the tin' },
      { name: 'A maker of acrylic paint', of: 'What is in the tin' },
      { name: 'A toymaker’s notebook', of: 'Wooden gears that turn' },
      { name: 'A shop in town', of: 'Couldn’t be opened' },
    ],
  },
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
    { id: 'table', idea: true, parts: [{ t: 'And can I still have the blue table?' }] },
    { id: 'bye', parts: [{ t: 'Mara' }] },
  ],
}

/** How long it takes to cut and sand the two: more for more teeth. */
export const cutsIn = (teeth: number): number => (teeth < 10 ? 2.5 : teeth > 10 ? 3.5 : 3)
export const WEEK: WeekendContent = {
  id: 'week',
  name: 'Your January',
  file: 'Your January.txt',
  of: 'The days that matter for it',
  days: ['Saturday 9', 'Friday 15', 'Saturday 16'],
  hours: { from: 9, to: 21 },
  wide: 640,
  blocks: [
    { id: 'make', day: 0, from: 10, len: 3, name: 'Make the gears', note: 'Cut, sand, try', home: true },
    { id: 'paint', day: 0, from: 15, len: 1.5, name: 'Paint them', tint: 'mint', home: true },
    { id: 'train', day: 1, from: 17.7, len: 2.3, name: 'Train to Inés', kind: 'train', way: 'there', sure: true },
    { id: 'party', day: 2, from: 15, len: 3, name: 'Leo is seven', tint: 'cream' },
  ],
}

/** So many millimetres is the measure of the model: the big one is as large as a hand. */
const MM = 32
/** Each on a page of its own, which any printer has: printed as it is, it is as large as it has to be. */
const PAGE = { wide: 297, tall: 210 }
/** How wide a sheet is, and how much of it is one measure of the model: for whatever goes to its place on it. */
export const SHEET = { wide: PAGE.wide, unit: MM } as const
const DOWEL = 8
const BOARD = { wide: 285, tall: 178 }
/** How thick its lines are, in millimetres, and how large what is written on it: to be cut along, and to be seen small. */
interface Pen {
  line: number
  text: number
}
const CUTS: Pen = { line: 0.7, text: 8 }
const SEEN: Pen = { line: 1.5, text: 17 }
const ink = ({ line }: Pen) => `fill="none" stroke="#17161c" stroke-width="${String(line)}"`
const page = (what: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(PAGE.wide)}mm" height="${String(PAGE.tall)}mm" viewBox="0 0 ${String(PAGE.wide)} ${String(PAGE.tall)}">${what}</svg>`
const cross = (x: number, y: number, pen: Pen) =>
  `<path d="M${String(x - 4)} ${String(y)}h8M${String(x)} ${String(y - 4)}v8" ${ink(pen)}/>`
/** The same drawing twice: with the pen it is cut by, and with the one it is seen by. */
/** As a picture: nothing in it can do anything. */
const asPicture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`
const drawnBy = (draws: (pen: Pen) => string) => ({ svg: page(draws(CUTS)), picture: asPicture(page(draws(SEEN))) })
const MID = { x: PAGE.wide / 2, y: PAGE.tall / 2 }
/** How far from one axle to the other, in millimetres: with less they stick, and with more they slip. */
export const axles = (teeth: number): number => {
  const { small, big } = pairOf(teeth)
  return Math.round((big.x - small.x) * MM * 10) / 10
}
export const across = (teeth: number): number => Math.round(cutOf(teeth).tip * 2 * MM)
const gearSheet = (teeth: number): ReadySheet => ({
  id: teeth === BIG ? 'big' : 'small',
  name: teeth === BIG ? `Big gear, ${String(BIG)} teeth` : `Small gear, ${String(teeth)} teeth`,
  size: `${String(across(teeth))} mm across`,
  ...drawnBy((pen) => `<path d="${pathOf(cutOf(teeth), MM, 0, MID)}" ${ink(pen)}/>${cross(MID.x, MID.y, pen)}`),
})
function boardSheet(teeth: number): ReadySheet {
  const [{ small, big }, far] = [pairOf(teeth), axles(teeth)]
  const { wide, tall } = BOARD
  const hole = (x: number, pen: Pen) =>
    `<circle cx="${(MID.x + x * MM).toFixed(2)}" cy="${String(MID.y)}" r="${String(DOWEL / 2)}" ${ink(pen)}/>`
  const edge = (pen: Pen) =>
    `<rect x="${String((PAGE.wide - wide) / 2)}" y="${String((PAGE.tall - tall) / 2)}" width="${String(wide)}" height="${String(tall)}" rx="13" ${ink(pen)}/>`
  const says = ({ text }: Pen) =>
    `<text x="${(MID.x + ((small.x + big.x) / 2) * MM).toFixed(2)}" y="${String(MID.y - text * 0.9)}" font-family="sans-serif" font-size="${String(text)}" text-anchor="middle" fill="#17161c">${String(far)} mm</text>`
  return {
    id: 'board',
    name: 'The board',
    size: `${String(wide)} × ${String(tall)} mm`,
    ...drawnBy((pen) => `${edge(pen)}${hole(small.x, pen)}${hole(big.x, pen)}${says(pen)}`),
  }
}
const COLOURED = (look: Look): string => {
  const on = [look.small && `the small one ${look.small}`, look.big && `the big one ${look.big}`].filter(Boolean)
  const base = look.base === 'clear' ? 'clear plastic' : look.base
  return `${base}${on.length > 0 ? `, ${on.join(' and ')}` : ''}${look.bare && on.length > 0 ? ', with no paint on the teeth' : ''}`
}
export function readyWith({ teeth, look }: Toy): ReadyContent {
  const turns = String(Math.round((BIG / teeth) * 10) / 10)
  const isPainted = look.small !== null || look.big !== null
  return {
    id: 'ready',
    name: 'Ready to build',
    file: 'Ready to build.txt',
    how: 'Print them as they are: each fits a page. Nothing was sent.',
    is: {
      title: 'Ready to build',
      goal: null,
      sheetsAre: 'For your hands',
      sheets: [gearSheet(teeth), gearSheet(BIG), boardSheet(teeth)],
      lists: [
        {
          name: 'What to get',
          items: [
            'Beech or birch, 12 mm thick',
            `Two dowels, ${String(DOWEL)} mm`,
            ...(look.handle ? ['A round stick for the handle, 16 mm'] : []),
            ...(isPainted ? [`Paint with EN 71-3 on the tin${look.bare ? ', and none for the teeth' : ''}`] : []),
          ],
        },
      ],
      folder: {
        name: 'For Claude Code',
        url: null,
        files: [
          { name: 'The toy as it works', says: 'One page, with everything you changed' },
          { name: 'How it should behave', says: `${turns} turns of the small one for one of the big one` },
          { name: 'How it looks', says: 'Its colours, its wood and four pictures' },
        ],
      },
      brief: [
        'Build this toy as a page.',
        `Two gears, ${String(teeth)} and ${String(BIG)} teeth: ${turns} turns of the small one for one of the big one.`,
        `Their axles are ${String(axles(teeth))} mm apart.`,
        `Made of: ${COLOURED(look)}. It can be turned by hand, and by a button with a speed from 0.2 to 3 turns a second.`,
        'The teeth have a little room, or they stick.',
      ].join('\n'),
    },
  }
}
