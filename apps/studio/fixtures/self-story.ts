// A simulated evening of Mara's with Sophia, one to one (`fx=map,self=tonight` or `self=first`, next-personal.ts): they talk, and she writes a
// letter, plans a weekend, paints its sea and makes a card of two of them, saying all along what she is doing and, where she can't, why. It
// is what would tell the space of it in the app (next/self/director.ts), where nobody does yet. All of it is made up, and nothing leaves
// the page.
import { adds, asks, busy, glad, hers, note, opens, rest, says, shows, thingOf } from '../src/next/self/acts.ts'
import { direct, type Can, type Director } from '../src/next/self/director.ts'
import { space } from '../src/next/self/made.ts'
import { now, set } from '../src/next/self/store.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import {
  act,
  cutsIn,
  doing,
  hears,
  isGoing,
  mutes,
  stops,
  tale,
  tells,
  thinks,
  writesInstead,
  wrong,
  type Going,
} from './self-act.ts'
import { FLAT } from './self-content.ts'
import { ofHome, talksOfHome } from './self-home.ts'
import { startMany } from './self-many.ts'
import { changesPart, letterNow, offerLetter, partAloud, takesOut, writeLetter } from './self-letter.ts'
import { LINES, type LineId } from './self-lines.ts'
import { savesAgain, throwsAway } from './self-fails.ts'
import { goesOn } from './self-next.ts'
import { brings } from './table-brings.ts'
import { drives } from '../src/next/browser/driver.ts'
import { webOf } from './table-stay.ts'
import { joinsTable, TABLE_GOES, tableCorrected, tableHints, takesOfTable, talksOfTable } from './table-story.ts'
import { dressed, startTaste } from './self-taste.ts'
import { joinsCard, offersSea, paintsSea } from './self-sea.ts'
import { hush, loudness, sayLine } from './self-voice.ts'
import { checksTrain, plansWeekend, weekendNow } from './self-weekend.ts'
import { answered, nextWords, understands } from './self-words.ts'

const TALK: readonly (readonly [LineId, LineId])[] = [
  ['m1', 's1'],
  ['m2', 's2'],
  ['m3', 's3'],
]
const nextLine = () => TALK[tale.talked]
let can: Can | null = null
/** The talk is of what Home has, of what is to be done there, or of what is on the table, and not of her sister. */
let ofHomes: (() => void) | null = null

/* ── What she asks to keep, for another day ── */
const KEEPS = 'Asking Inés to the sea in January'
let asked = false
const offersKeep = act(async (a) => {
  if (asked) return rest()
  asked = true
  await tells('s9', a)
  const keeps = act(async (b) => {
    const kept = (await can?.keep(KEEPS)) === true
    if (!kept) return hers('stuck', 'couldn’t keep it', { short: 'You can write it there yourself.' })
    note('Kept, because you said so: it’s in your notes')
    glad()
    await tells('s10y', b)
    rest()
  })
  const not = act(async (b) => {
    note('Not kept: you said no')
    await tells('s10n', b)
    rest()
  })
  asks([
    { label: 'Remember it', run: keeps },
    { label: 'Don’t remember it', run: not },
  ])
})

/* ── The talk ── */
const talks = act(async (a) => {
  if (now().part !== null && now().open === 'letter') return partAloud(a)
  await goesOnTalking(a)
})
/** What was heard was put right: she answers that, and the talk goes on. */
const corrected = (key: string): void =>
  doing(async (a) => {
    set({ deaf: null })
    const line = now().live.find((one) => one.key === key)?.line
    const at = TALK.findIndex(([mine]) => mine === line)
    const heard = TALK[at]
    if (heard) {
      await thinks(a)
      tale.talked = at + 1
      await tells(heard[1], a)
    }
    await goesOnTalking(a)
  })
async function goesOnTalking(a: Going): Promise<void> {
  for (let next = nextLine(); next; next = nextLine()) {
    const [mine, hersNext] = next
    await hears(mine, a)
    await thinks(a)
    tale.talked += 1
    await tells(hersNext, a)
    if (nextLine()) hers('listen', 'is listening')
  }
  if (!tale.offered) return offerLetter()
  hers('listen', 'is listening', {
    short:
      'In this simulation she only hears Mara’s story. Write to her what you’d like: “plan the weekend”, “paint the sea”.',
  })
}
function deaf(): void {
  note('Your browser is blocking the microphone', 'no')
  const again = () => {
    tale.deaf = false
    note('The microphone works again')
    begins()
  }
  hers('yours', '', {
    name: 'Your browser is blocking the microphone',
    short: 'Allow it in the address bar.',
    why: 'Browsers ask you before a page may listen. Until you allow it Sophia can’t hear you, and you can write to her.',
    allows: true,
    acts: [
      { label: 'Try again', run: again },
      { label: 'Write instead', quiet: true, run: writesInstead },
    ],
  })
}
function begins(): void {
  if (tale.offline) return offlineSays()
  if (tale.deaf) return deaf()
  set({ talks: true, muted: false })
  note('You began to talk')
  if (now().choices.length > 0) return hers('listen', 'is listening for your answer')
  if (!busy()) (ofHomes ?? talks)()
}
function ends(): void {
  const { choices, her } = now()
  set({ talks: false, muted: false })
  note('You ended the talk. No recording was kept')
  if (choices.length > 0) return asks(choices)
  if (her?.is === 'listen' || her?.is === 'speak' || her?.is === 'think') {
    stops()
    if (!nextLine() && !letterNow()) return offerLetter()
  }
  if (!busy() || !isGoing()) rest()
}

/* ── No connection ── */
const offlineSays = () =>
  hers('offline', 'Sophia goes on when you’re back', {
    name: 'You’re offline.',
  })
let before = now().her
/** Tried again by itself, and seen to be: the ends of the line look for each other. */
const TRIES = 3000
let tries: ReturnType<typeof setInterval> | undefined
export function goesOffline(on: boolean): void {
  tale.offline = on
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !on })
  window.dispatchEvent(new Event(on ? 'offline' : 'online'))
  clearInterval(tries)
  if (on) {
    before = now().her
    hush()
    note('The connection dropped', 'no')
    tries = setInterval(() => set({ tried: now().tried + 1 }), TRIES)
    return offlineSays()
  }
  note('The connection is back')
  if (now().choices.length > 0) return asks(now().choices)
  if (!isGoing() || !before) return rest()
  const was = before
  if (now().talks) void saysBack().then(() => set({ her: was }))
  else set({ her: was })
}
/** Whoever was talking may not be looking: she says that they are back, and that nothing was lost, and what went on waits for her. */
async function saysBack(): Promise<void> {
  tale.offline = true
  hers('speak', 'is speaking')
  const { live } = now()
  const key = says('sophia', LINES.q5.text, 'q5')
  await sayLine('q5', (nth) => shows(key, nth + 1))
  set({ live })
  tale.offline = false
}

/* ── What one writes ── */
/** Followed, or null: then she answers it as she answers any words. */
export function takes(text: string): (() => void) | null {
  const answers = answered(text) ?? ofHome(text)
  if (answers) return answers
  const next = nextLine()
  const isNext = next !== undefined && LINES[next[0]].text === text
  const does = isNext ? null : understands(text)
  if (does)
    return act(async (a) => {
      await thinks(a, 420)
      does()
    })
  if (!next || !(isNext || /write|sister|letter/iu.test(text))) return null
  return act(async (a) => {
    await thinks(a, 700)
    tale.talked += 1
    await tells(next[1], a)
    if (nextLine()) rest()
    else offerLetter()
  })
}

/** What each of them is gone on with by. */
const GOES: Readonly<Record<string, () => void>> = { letter: writeLetter, sea: paintsSea, weekend: plansWeekend }
const NAMES: Readonly<Record<string, string>> = { letter: 'letter', sea: 'picture', weekend: 'weekend' }
const story: Director = {
  begins: (is) => (can = is),
  talks: begins,
  ends,
  mutes,
  cutsIn,
  wrong,
  corrected,
  loud: loudness,
  hints: () => {
    const next = nextLine()
    return next && now().open === null ? [LINES[next[0]].text] : nextWords()
  },
  changes: (part, how) => {
    const letter = letterNow()
    if (how !== 'out') return changesPart(how)
    if (letter)
      doing(async (a) => {
        await takesOut(letter, part, a)
        rest()
      })
  },
  joins: () => joinsCard(),
  goesOn: (id) => {
    if (thingOf(id)?.rests === 'unsaved') return savesAgain(id)
    GOES[id]?.()
  },
  dressed: (id) => dressed(id, `the ${NAMES[id] ?? 'paper'}`),
  throws: (id) => throwsAway(id, `the ${NAMES[id] ?? 'paper'}`),
  from: (part) => {
    const line = TALK.find(([mine]) => mine === letterNow()?.from(part))
    return line ? LINES[line[0]].text : null
  },
}

/** The evening at the table is told by its own story; how one talks, and what can go wrong with that, is the same. */
const table: Director = {
  ...story,
  corrected: tableCorrected,
  hints: tableHints,
  joins: joinsTable,
  brings: (file, at) => void brings(file, at),
  goesOn: (id) => (thingOf(id)?.rests === 'unsaved' ? savesAgain(id) : TABLE_GOES[id]?.()),
  throws: (id) => throwsAway(id, thingOf(id)?.name.toLowerCase() ?? 'it'),
}
/** What is written is followed by whichever story it is. */
export function startStory(which: string): (text: string) => (() => void) | null {
  if (which === 'table') {
    ofHomes = talksOfTable
    adds(new Checklist(space, FLAT))
    direct(table)
    drives(
      webOf((text) => {
        says('you', text, null, true)
        ;(answered(text) ?? takesOfTable(text))?.()
      }),
    )
    // A real browser beside this page is driven from outside it (web/live.ts).
    if (`${location.search} ${sessionStorage.getItem('fixture.next.fx') ?? ''}`.includes('out=live'))
      void import('./web/live.ts').then(({ outside }) => Object.assign(window, { outside }))
    return (text) => answered(text) ?? takesOfTable(text)
  }
  if (which === 'taste') startTaste()
  ofHomes = which === 'day' || which === 'do' || which === 'goes' ? talksOfHome(which) : null
  Object.assign(goesOn, { weekend: plansWeekend, sea: offersSea, keep: offersKeep, train: checksTrain })
  if (which === 'many') startMany(space)
  if (which !== 'first') adds(new Checklist(space, FLAT))
  direct(story)
  return takes
}

/* ── The day after ── */
const LEFT = ['No', 'One', 'Two', 'Three', 'Four', 'Five']
const notToday = () => {
  note('Not today: she won’t bring it up again until you do')
  rest()
}
const opensList = () => {
  opens('flat', true)
  rest()
}
/** She takes up what was left, by what there is of it: she brings nothing up that isn't on her side of the page. */
export function nextDay(): string {
  stops()
  set({ choices: [], talks: false, muted: false, open: null, part: null, reads: false, held: null })
  rest()
  const [letter, weekend, list] = [letterNow(), weekendNow(), thingOf('flat')]
  const left = list instanceof Checklist ? list.items.filter(({ done }) => !done).length : 0
  if (!letter?.written) return leavesList(left)
  const checked = weekend?.blocks.find(({ id }) => id === 'train')?.sure === true
  const train = weekend
    ? checked
      ? ', and you haven’t booked the 10:30 yet'
      : ', and the train still isn’t checked'
    : ''
  const open = () => {
    opens('letter', true)
    letter.turnTo('letter')
    rest()
  }
  asks([
    { label: letter.two ? 'Open the card' : 'Open the letter', run: open },
    ...(weekend && !checked ? [{ label: 'Check the train', run: checksTrain }] : []),
    { label: 'Not today', run: notToday },
  ])
  return `${letter.two ? 'The card for Inés' : 'The letter to Inés'} is finished, and only you have it${train}. Is today a good day for it?`
}
function leavesList(left: number): string {
  if (left === 0) return 'Nothing is left from last night. What is it today?'
  asks([
    { label: 'Open the list', run: opensList },
    { label: 'Not today', run: rest },
  ])
  const many = left === 1 ? 'thing is' : 'things are'
  return `${LEFT[left] ?? String(left)} ${many} left for the flat. Shall we take one of them today?`
}
