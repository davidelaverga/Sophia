// What Mara asks Sophia of Home itself (docs/plans/talk-on-home.md): her day, her notes, and to answer one of the things that wait. She goes to the piece that
// has it, which comes first, and says it from there, line by line; and what she is asked to do she does by the button Mara would press herself, once Mara said
// yes. Aloud (`fx=self=day`) it is told in Kokoro's voices; written, in any of the evenings. Made up, and nothing leaves the page.
import { asks, glad, hers, note, rest } from '../src/next/self/acts.ts'
import { looksAt, type Looks } from '../src/next/self/elsewhere.ts'
import { set } from '../src/next/self/store.ts'
import { at, goesOn, HOME, isHome, stays } from './self-home-at.ts'
import { doesOnHome, marks, opensProject, undoes } from './self-home-does.ts'
import { asksInProject } from './self-in-project.ts'
import { act, hears, nudge, pause, tells, thinks, type Cues, type Going } from './self-act.ts'

const to =
  (piece: Looks['piece'], item: string): (() => void) =>
  () =>
    at(piece, item)
async function reads(piece: 'today' | 'notes', a: Going, line: 'd2' | 'd4', cues: Cues): Promise<void> {
  await thinks(a, 520)
  at(piece)
  // It comes first, and she with it, before she says a word of it.
  await pause(900, a)
  await tells(line, a, cues)
  await pause(420, a)
  stays(piece)
}
const DAY: Cues = {
  weekly: to('today', 'meets:0'),
  rollout: to('today', 'meets:1'),
  five: to('today', 'task:0'),
  invoices: to('today', 'task:1'),
  writing: to('today', 'task:2'),
}
const NOTES: Cues = { moving: to('notes', 'note:0') }

/* ── What she is asked to do ── */
const ABOUT = 'Should the checklist go to a new admin by itself'
const WAY = 'Send it by itself'
const button = () =>
  [...document.querySelectorAll<HTMLElement>(`${HOME} .hb-lead button`)].find((one) => one.textContent.trim() === WAY)
const waits = (by: boolean, item: string | null = null): void => looksAt({ piece: 'waits', item, by, about: ABOUT })
/** What became of what was pressed, as the board itself tells it: she says nothing that isn't said there. */
async function becomes(a: Going): Promise<'sent' | 'refused' | 'unsure'> {
  for (;;) {
    if (document.querySelector(`${HOME} .hb-receipt, ${HOME} .hb-lead .vd-said[data-phase='done']`)) return 'sent'
    // Not got, or got and its answer lost: then it still stands as chosen.
    if (document.querySelector(`${HOME} .hb-lead .vd-said[data-phase='refused']`))
      return document.querySelector(`${HOME} .hb-lead .vd-choice[data-chosen]`) ? 'unsure' : 'refused'
    await pause(120, a)
  }
}
const AMISS = { refused: 'couldn’t send it', unsure: 'couldn’t confirm it was sent' } as const
const presses = act(async (a) => {
  const way = button()
  if (!way) return rest()
  waits(true, `act:${WAY}`)
  await pause(420, a)
  nudge(way)
  way.click()
  hers('check', 'is sending it')
  const is = await becomes(a)
  waits(false)
  if (is !== 'sent') return hers('stuck', AMISS[is], { short: 'It says why under your question.' })
  note('Sent your answer, because you said yes')
  glad()
  await tells('d8', a)
  goesOn()
})
const not = act(async (a) => {
  note('Not sent: you said no')
  waits(false)
  await pause(200, a)
  goesOn()
})
const YES = 'Yes, send it'
/** It can't be taken back, and others see it: she says so, and waits by it for a yes. */
async function offers(a: Going): Promise<void> {
  await thinks(a, 520)
  waits(false)
  await pause(900, a)
  waits(true, `act:${WAY}`)
  await pause(480, a)
  await tells('d6', a)
  asks([
    { label: YES, run: presses },
    { label: 'Not now', run: not },
  ])
}

/* ── Aloud ── */
/** Said as she asks, it is the same as pressed. */
async function saysYes(a: Going): Promise<void> {
  await pause(700, a)
  await hears('d7', a)
  set({ choices: [] })
  presses()
}
type Step = (a: Going) => Promise<void>
const asked =
  (line: Parameters<typeof hears>[0], then: Step): Step =>
  async (a) => {
    await hears(line, a)
    await then(a)
  }
/** Into the project, and there. */
const GOES: readonly Step[] = [asked('k5', (a) => opensProject('Onboarding pilot', a)), asksInProject]
/** What she is asked aloud, one after another: of her day (`self=day`), or to do (`self=do`), of which only the last part is to go into a project (`self=goes`). */
const SCRIPTS: Readonly<Record<'day' | 'do' | 'goes', readonly Step[]>> = {
  day: [
    asked('d1', (a) => reads('today', a, 'd2', DAY)),
    asked('d3', (a) => reads('notes', a, 'd4', NOTES)),
    asked('d5', async (a) => {
      await offers(a)
      await saysYes(a)
    }),
  ],
  do: [asked('k1', (a) => marks('Send Ana the two contracts', a)), asked('k3', undoes), ...GOES],
  goes: GOES,
}
let said = 0
export const talksOfHome = (which: keyof typeof SCRIPTS): (() => void) =>
  act(async (a) => {
    for (let next = SCRIPTS[which][said]; next; next = SCRIPTS[which][said]) {
      said += 1
      await next(a)
      goesOn()
      await pause(900, a)
    }
  })

/* ── Written ── */
const written = (run: (a: Going) => Promise<void>, then: () => void = goesOn) =>
  act(async (a) => {
    await run(a)
    then()
  })
const READS: readonly (readonly [RegExp, () => void])[] = [
  [/schedule|my day|agenda|calendar|today|meetings?/iu, written((a) => reads('today', a, 'd2', DAY))],
  [/notes?\b/iu, written((a) => reads('notes', a, 'd4', NOTES))],
  [/send it by itself|checklist/iu, written(offers, () => undefined)],
]
/** What was written is of what Home has; null where it isn't, or one isn't there. */
export function ofHome(text: string): (() => void) | null {
  if (!isHome()) return null
  const does = doesOnHome(text) ?? READS.find(([is]) => is.test(text))?.[1] ?? null
  // Of anything else, nothing on the board comes first.
  if (!does) looksAt(null)
  return does
}
