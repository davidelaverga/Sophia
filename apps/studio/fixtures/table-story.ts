// The evening at the table (`fx=map,self=table`, docs/plans/one-table.md): Mara wants to make her nephew something that turns, and everything Sophia can
// do comes of it in one talk. The same two gears are explained, tried, painted three ways, built, used, changed, put in a letter and in the
// week, and drawn again to be cut out. Any of it can be asked for aloud, in writing or by hand, in any order. Simulated: what is said is
// written here (table-lines.ts), and nothing leaves the page.
import { hers, thingOf } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { act, check, doing, hears, pause, thinks, withHer, type Going } from './self-act.ts'
import { LINES, type LineId } from './self-lines.ts'
import { isTurning, letterNow, toyNow, WAYS, weekNow, type WayId } from './table-made.ts'
import { after, follows, isHeld, talk, untilIs, went, type Part } from './table-talk.ts'
import { assembles, builds, changesToy, showsWays } from './table-builds.ts'
import { explains, tries } from './table-explains.ts'
import { finds, tellsInes } from './table-goes.ts'
import { tellsPaint, tellsReady } from './table-looks.ts'
import { readies } from './table-ready.ts'

/* ── The talk, a line at a time ── */
interface Step {
  says: LineId
  /** What else says it, where it is written. */
  is: RegExp
  run: Part
  /** What one may do by hand before the talk goes on, and for how long at most it waits for that. */
  waits?: { for: () => boolean; most: number }
}
const usedByHand = () => {
  const works = toyNow()
  return works !== null && works.versions.length > 0 && (works.amount('speed') !== 0.6 || !isTurning())
}
/** The version before was looked at, and it is the last one again. */
const looked = { back: false }
function hasLookedBack(): boolean {
  const works = toyNow()
  const isLast = works !== null && works.at === works.versions.length - 1
  if (!isLast) looked.back = true
  return looked.back && isLast
}
/** Of the ways, the one that is named; wood where none is. */
const named = (said: string): WayId => WAYS.find(({ id }) => new RegExp(id, 'iu').test(said))?.id ?? 'wood'
const STEPS: readonly Step[] = [
  { says: 'y1', is: /gear|turns seven|something that turns|explain/iu, run: explains },
  { says: 'y2', is: /try|myself|3d|solid/iu, run: tries },
  { says: 'y3', is: /ways|look like|could look|design|direction/iu, run: showsWays },
  {
    says: 'y4',
    is: /\bwood|\bcard\b|clear|build me|prototype/iu,
    run: (a, said) => builds(named(said))(a),
    waits: { for: usedByHand, most: 5200 },
  },
  {
    says: 'y5',
    is: /\bred\b|kite|like (?:it|this|that)|colou?r|fast|quick|slow/iu,
    run: changesToy,
    waits: { for: hasLookedBack, most: 5200 },
  },
  { says: 'y6', is: /did you find|paint/iu, run: tellsPaint },
  {
    says: 'y7',
    is: /inés|ines|letter|a day|when/iu,
    run: tellsInes,
    waits: { for: () => (weekNow()?.versions.length ?? 0) > 1, most: 4200 },
  },
  { says: 'y8', is: /ready|build it|package|claude|cut/iu, run: readies },
  { says: 'y9', is: /where|everything|show me all/iu, run: finds },
]
/** What is said may have a word of several: the one it can only be comes first. */
const FIRST: readonly LineId[] = ['y9', 'y7', 'y8', 'y5', 'y3', 'y4', 'y6', 'y2', 'y1']
const meantBy = (text: string): Step | undefined => {
  const exact = STEPS.find(({ says }) => LINES[says].text === text)
  return exact ?? FIRST.flatMap((id) => STEPS.filter(({ says }) => says === id)).find(({ is }) => is.test(text))
}
const nextStep = (): Step | undefined => STEPS[STEPS.findLastIndex(({ says }) => went.has(says)) + 1]
const LAST =
  'In this simulation she only hears Mara’s evening. Write to her what you’d like: “make it faster”, “where’s the letter?”.'

async function goesOn(a: Going): Promise<void> {
  for (let step = nextStep(); step; step = nextStep()) {
    const { says, run, waits } = step
    await hears(says, a)
    went.add(says)
    await thinks(a, 450)
    await run(a, LINES[says].text)
    check(a)
    // It broke off, or something is asked of the person: the talk goes on once that is settled.
    if (isHeld()) return
    await tellsReady(a)
    hers('listen', 'is listening')
    if (waits) await untilIs(waits.for, a, waits.most)
    await pause(700, a)
  }
  hers('listen', 'is listening', { short: LAST })
}
Object.assign(talk, { goesOn, between: tellsReady })
export const talksOfTable = act(async (a) => {
  await withHer(a)
  await goesOn(a)
})
/** What was heard was put right, or was right after all: she goes on from there. */
export const tableCorrected = (): void => doing(goesOn)
/** What is written is followed as what is said is, whatever its place in the evening. */
export function takesOfTable(text: string): (() => void) | null {
  const step = meantBy(text)
  if (!step) return null
  return act(async (a) => {
    await thinks(a, 420)
    went.add(step.says)
    await step.run(a, text)
    await after(a)
  })
}
export const tableHints = (): readonly string[] => {
  const step = nextStep()
  return step && now().choices.length === 0 ? [LINES[step.says].text] : []
}
/** What was left as it was is gone on with. */
export const TABLE_GOES: Readonly<Record<string, () => void>> = {
  toy: follows('y4', assembles),
  letter: follows('y7', tellsInes),
}
/** The toy is let go on the letter: it is on it already, as it is now. */
export function joinsTable(): void {
  if (letterNow() && thingOf('toy'))
    hers('rest', 'has it on the letter already', { short: 'It’s the toy as it is now.' })
}
