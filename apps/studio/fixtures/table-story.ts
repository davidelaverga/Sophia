// The evening at the table (`fx=map,self=table`, docs/plans/one-table.md): Mara wants to make her nephew something that turns, and everything Sophia can
// do comes of it in one talk. The same two gears are explained, tried, painted three ways, built, used, changed, put in a letter and in the
// week, and drawn again to be cut out. Any of it can be asked for aloud, in writing or by hand, in any order. Simulated: what is said is
// written here (table-lines.ts), and nothing leaves the page.
import { hers, thingOf, toNow } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { act, check, doing, hears, pause, points, tells, thinks, withHer, writes, type Going } from './self-act.ts'
import { LINES, type LineId } from './self-lines.ts'
import { broughtNow, letterNow, toyNow, WAYS, weekNow, type WayId } from './table-made.ts'
import { after, follows, isHeld, talk, untilIs, went, type Part } from './table-talk.ts'
import { assembles, builds, showsWays } from './table-builds.ts'
import { cuts, paints, turnsAt } from './table-changes.ts'
import { can, does, thereNow } from './table-does.ts'
import { pointedNow } from './table-hands.ts'
import { follow, settles } from './table-knows.ts'
import { wants } from './table-says.ts'
import { clean } from './table-words.ts'
import { explains, tries } from './table-explains.ts'
import { goesThere, looksAtWeek, wayAsked } from './table-away.ts'
import { makesCard, postNow, readiesMail } from './table-card.ts'
import { talkOf } from './table-chat.ts'
import { besideABelt, threeInARow } from './table-grows.ts'
import { showsInRoom } from './table-room.ts'
import { booksStay, browses, findsStay, stayAsked } from './table-stay.ts'
import { pageAt } from './web/places.ts'
import { linkIn } from './table-addresses.ts'
import { brings, linkNow, readsLink } from './table-link.ts'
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
/** The one like his kite, and the one the hand is on like what is behind it: the big one, where it is on neither. */
const likeHisKite = (a: Going): Promise<void> => {
  const other = pointedNow() === 'small' ? 'small' : 'big'
  const both = [
    { which: 'small', colour: { like: 'thing' } },
    { which: other, colour: { like: 'behind' } },
  ] as const
  return paints(both, a, { id: 'z10', at: ['kite', 'sky'] })
}
const tab = (id: string) => () => points(document.querySelector(`.self-tab[data-of='${id}']`), -20)
/** She does it, and what was made from it follows; then she says what that was. */
async function cutsAgain(a: Going): Promise<void> {
  follow.quiet = true
  await cuts(8, a).finally(() => (follow.quiet = false))
  settles()
  await tells('z18', a, { sheet: tab('ready'), half: tab('week') })
}
/** She answers, and nothing on the table is another by it. */
const onlyTalks = async (a: Going): Promise<void> => {
  await tells('z28', a)
}
const NOTHING = /(?!)/u
const STEPS: readonly Step[] = [
  { says: 'y1', is: /\bexplain\b|\bhow .*gears?.* (?:work|turn)|something that turns|turns seven/iu, run: explains },
  { says: 'y2', is: /\btry (?:it|that|this)?\s?(?:for )?myself|\blet me try|\bin 3d\b|\bteach me/iu, run: tries },
  { says: 'y12', is: /\bthree (?:gears|of them)\b|\b(?:a )?third (?:gear|one)\b/iu, run: threeInARow },
  { says: 'y13', is: /\b(?:belt|chain|pulleys?)\b/iu, run: besideABelt },
  { says: 'y3', is: /\bways\b(?! there)|could look|designs?\b|directions?\b/iu, run: showsWays },
  {
    says: 'y4',
    is: /\bbuild (?:me|it|the|a)\b|\bprototype\b|\bmake (?:me )?(?:the|a) toy\b/iu,
    run: (a, said) => builds(named(said))(a),
  },
  {
    says: 'y14',
    is: /\b(?:will he|he.?ll) like\b/iu,
    run: onlyTalks,
    waits: { for: () => broughtNow() !== null, most: 8000 },
  },
  { says: 'y5', is: NOTHING, run: likeHisKite, waits: { for: hasLookedBack, most: 5200 } },
  {
    says: 'y10',
    is: NOTHING,
    run: (a) => turnsAt(2, a),
    // A page is brought by hand, for an address isn’t said aloud.
    waits: { for: () => !brings.link || linkNow() !== null, most: 16_000 },
  },
  { says: 'y6', is: /\bwhich paint|\bsafe\b.*\bpaint|\bpaint\b.*\bsafe|look up|\breport\b/iu, run: tellsPaint },
  {
    says: 'y7',
    is: /\btell in[eé]s|\bwrite (?:to|a letter)|\bfind (?:me )?a day|\bwhen (?:can|do|should) i\b/iu,
    run: tellsInes,
    waits: { for: () => (weekNow()?.versions.length ?? 0) > 1, most: 4200 },
  },
  {
    says: 'y15',
    is: /\bhow (?:do|can|should) (?:i|we) (?:get|go)\b|\bways there\b|\btrain or\b/iu,
    run: async (a) => {
      await goesThere(a)
      await looksAtWeek(a)
    },
  },
  {
    says: 'y20',
    is: /\b(?:somewhere|a place|a room|a hotel|hotels?|a bed)\b(?!.*\bletter\b)|\bwhere (?:can|do|will|should) i (?:stay|sleep)\b/iu,
    run: findsStay,
  },
  { says: 'y22', is: /\bbook (?:it|me|that|the)\b|\btake (?:it|that one)\b/iu, run: (a) => booksStay(a) },
  {
    says: 'y16',
    is: /\b(?:post|birthday )?card\b.*\b(?:letter|front|name|picture)\b|\bletter\b.*\bcard\b|\bpostcard\b/iu,
    run: makesCard,
  },
  {
    says: 'y17',
    is: /\bsend\b|\be-?mail\b/iu,
    run: readiesMail,
    waits: { for: () => postNow()?.goes === 'gone', most: 6500 },
  },
  { says: 'y8', is: /\bready\b|\bpackage\b|\b(?:draw|make|print) .*sheets?\b|\bprepare it\b|claude/iu, run: readies },
  { says: 'y11', is: NOTHING, run: cutsAgain },
  { says: 'y9', is: NOTHING, run: finds, waits: { for: () => false, most: 2600 } },
  {
    says: 'y18',
    is: /\b(?:in|to|into) the (?:room|project)\b|\bshow (?:it to )?(?:tom[aá]s|the team|everyone|the others)\b/iu,
    run: showsInRoom,
  },
]
/** What is said may have a word of several: the one it can only be comes first. */
const FIRST: readonly LineId[] = [
  'y22',
  'y20',
  'y18',
  'y17',
  'y16',
  'y15',
  'y12',
  'y13',
  'y14',
  'y7',
  'y8',
  'y6',
  'y3',
  'y4',
  'y2',
  'y1',
]
/** One of its lines, however it ends. */
const exactly = (text: string): Step | undefined => STEPS.find(({ says }) => clean(LINES[says].text) === clean(text))
const begun = (text: string): Step | undefined =>
  FIRST.flatMap((id) => STEPS.filter(({ says }) => says === id)).find(({ is }) => is.test(text))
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
/**
 * What is written is followed as what is said is, whatever its place in the evening: a line of it; or what is meant by what is there; or one
 * of its parts begun. Where it is none of that she doesn’t do something else: she says what she can.
 */
export function takesOfTable(text: string): (() => void) | null {
  // What goes out to others is asked before anything else, or it would only be opened.
  const line = exactly(text) ?? STEPS.find(({ says, is }) => says === 'y18' && is.test(text))
  const said = line ? null : wants(text, thereNow())
  // What isn’t there yet is begun where it is asked for, and only then said not to be there.
  const step = line ?? (said === null || said[0]?.does === 'missing' ? begun(text) : undefined)
  const meant = step ? null : said
  const [link, chat] = [linkIn(text), talkOf(clean(text))]
  // An address of this web is where one wants to go, and no page she is brought.
  if (link && pageAt(link).id !== 'nowhere') return browses(link)
  const way = line ? null : (stayAsked(clean(text)) ?? wayAsked(clean(text)))
  return act(async (a) => {
    await thinks(a, 420)
    if (link) await readsLink(link, a)
    else if (way) await way(a)
    else if (step) {
      went.add(step.says)
      await step.run(a, text)
    } else if (meant) await does(meant, a)
    else if (chat) await chat(a)
    else {
      // With all of it spread out, what she says would be under it.
      toNow()
      await writes(can(), a)
    }
    if (meant && follow.last.length > 0 && now().choices.length === 0) await pause(2600, a)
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
