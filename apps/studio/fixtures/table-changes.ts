// The toy is changed as Sophia is told (table-does.ts): she goes to what she means and changes it there. Every change is one more version of it, and what
// was made from it follows (table-knows.ts).
import { hers, herTo, note, opens, rest } from '../src/next/self/acts.ts'
import { ONBOARD } from './gears/figure.ts'
import type { PartId } from './gears/finish.ts'
import { written, type Look } from './gears/finish.ts'
import { pause, tale, tells, writes, type Cues, type Going } from './self-act.ts'
import type { LineId } from './self-lines.ts'
import { takenFrom } from './table-brings.ts'
import { broughtNow, gears, isTurning, makesToy, turnsOn } from './table-made.ts'
import type { Colour, Which } from './table-says.ts'
import { on, quietly, follows } from './table-talk.ts'
import { toy } from './table-toy.ts'

const partsOf = (which: Which): readonly PartId[] => (which === 'both' ? ['small', 'big'] : [which])
const NAMED = { small: 'the small one', big: 'the big one', both: 'both of them' } as const
/** Its look, but for that. */
export const puts = (next: Partial<Look>) => makesToy().isMadeOf(written({ ...toy.look, ...next }))
/** One more version, as it is said beside it. */
export function kept(what: string): void {
  makesToy().keep('sophia', what.charAt(0).toUpperCase() + what.slice(1))
  note(`Changed the toy: ${what}`)
}

/** It can’t be changed just now: it is as it was, and can be asked again. */
export function cantChange(again: (a: Going) => Promise<void>): void {
  tale.unchanged = false
  note('Couldn’t change the toy: the service she makes it with didn’t answer', 'no')
  hers('stuck', 'couldn’t change it', {
    short: 'It’s just as it was.',
    why: 'The service she makes it with didn’t answer.',
    acts: [{ label: 'Try again', run: follows('y5', again) }, quietly('Leave it', rest)],
  })
}

/* ── Its colour ── */
const middle = () => {
  const r = broughtNow()?.picture.getBoundingClientRect()
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
}
interface Painted {
  which: Which
  colour: Colour | null
}
const FLOWS = 1100
/** She is at each as its paint goes on, from its middle outwards. */
async function paint(which: Which, hex: string | null, a: Going): Promise<void> {
  const parts = partsOf(which)
  herTo(on(gears.toy, parts[0] ?? 'small'))
  puts(Object.fromEntries(parts.map((part) => [part, hex])))
  await pause(FLOWS, a)
}
const says = ({ which, colour }: Painted): string => {
  if (colour === null) return `no paint on ${NAMED[which]}`
  if ('hex' in colour) return `${NAMED[which]} in ${colour.name}`
  return `${NAMED[which]} from the picture`
}
/** All of them from one picture are said by its name, and what is the same of both is said once. */
function saysAll(all: readonly Painted[]): string {
  if (all.length > 1 && all.every(({ colour }) => isLike(colour)))
    return `the colours of ${broughtNow()?.name ?? 'your picture'}`
  const names = new Set(all.map(({ colour }) => (colour && 'hex' in colour ? colour.name : null)))
  const [name] = names
  return all.length > 1 && names.size === 1 && name ? `${NAMED.both} in ${name}` : all.map(says).join(', and ')
}

/** What a picture says of them, once it was looked at. */
type Taken = Awaited<ReturnType<typeof takenFrom>>
const isLike = (colour: Colour | null): colour is { like: 'thing' | 'behind' } => colour !== null && 'like' in colour
function hexOf(colour: Colour | null, taken: Taken): string | null {
  if (colour === null) return null
  if (!isLike(colour)) return colour.hex
  return (colour.like === 'thing' ? taken?.thing.color : taken?.behind?.color) ?? null
}
/** She looks at the picture where it is meant, and otherwise goes to the piece. */
async function looksFor(all: readonly Painted[], a: Going): Promise<Taken> {
  if (!all.some(({ colour }) => isLike(colour))) {
    const which = all[0]?.which ?? 'both'
    hers('write', `is painting ${NAMED[which]}`, { at: on(gears.toy, partsOf(which)[0] ?? 'small') })
    return null
  }
  hers('check', 'is looking at your picture', { at: middle })
  const taken = await takenFrom()
  await pause(700, a)
  return taken
}
/** From where its colour is to the piece it is for. */
async function paintsOne({ which, colour }: Painted, taken: Taken, a: Going): Promise<void> {
  if (isLike(colour)) {
    herTo((colour.like === 'thing' ? taken?.at : taken?.atBehind) ?? null)
    await pause(420, a)
  }
  await paint(which, hexOf(colour, taken), a)
}
/** One after the other, as they were said; `line`: how she says it, with what is done at which word. */
export async function paints(
  all: readonly Painted[],
  a: Going,
  line?: { id: LineId; at: readonly string[] },
): Promise<void> {
  opens('toy')
  if (tale.unchanged) return cantChange((b) => paints(all, b, line))
  const taken = await looksFor(all, a)
  // One of them is nothing one can tell from it: it is asked, and not guessed.
  if (all.some(({ colour }) => isLike(colour) && hexOf(colour, taken) === null)) {
    await writes('I can’t tell that colour from the picture. Which one is it?', a)
    return
  }
  // On a phone there is one thing at a time: it is seen as it is painted.
  if (!gears.toy.el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) opens('toy')
  if (line) {
    const one = (i: number) => () => {
      const part = all[i]
      if (part) paintsOne(part, taken, a).catch(() => undefined)
    }
    const cues: Cues = Object.fromEntries(line.at.map((word, i) => [word, one(i)]))
    await tells(line.id, a, cues)
    await pause(FLOWS, a)
  } else for (const one of all) await paintsOne(one, taken, a)
  // It is put down again: what was meant is done.
  gears.toy.points = null
  // Whatever was said over, it is as it was asked.
  for (const { which, colour } of all)
    puts(Object.fromEntries(partsOf(which).map((part) => [part, hexOf(colour, taken)])))
  opens('toy')
  kept(saysAll(all))
}

/* ── How fast it goes ── */
/** She moves it there, and it does so as it goes. */
async function moves(id: string, to: number, ms: number, a: Going): Promise<void> {
  const works = makesToy()
  const from = works.amount(id)
  herTo(() => works.knob(id))
  await pause(620, a)
  const [began, version] = [performance.now(), works.at]
  // Moved by hand meanwhile, or looked at as it was before, it is theirs: she lets go of it.
  let was = works.amount(id)
  const isHers = () => works.at === version && works.amount(id) === was
  try {
    for (let k = 0; k < 1 && isHers(); k = Math.min(1, (performance.now() - began) / ms)) {
      was = Math.round((from + (to - from) * k * k * (3 - 2 * k)) * 10) / 10
      works.uses(id, was)
      await pause(32, a)
    }
  } finally {
    // Whatever cuts in, it is as it was asked.
    if (isHers()) works.uses(id, to)
  }
}
export async function turnsAt(to: number, a: Going): Promise<void> {
  const works = makesToy()
  opens('toy')
  const isMore = to > works.amount('speed')
  if (!isTurning()) turnsOn()
  hers('write', isMore ? 'is turning it faster' : 'is turning it slower', { at: () => works.knob('speed') })
  await moves('speed', to, 1000, a)
  await pause(500, a)
}

/* ── How many teeth ── */
export async function cuts(teeth: number, a: Going): Promise<void> {
  const works = makesToy()
  opens('toy')
  if (toy.teeth === teeth) return writes(`It has ${String(teeth)} already.`, a)
  hers('write', `is cutting it with ${String(teeth)} teeth`, { at: () => works.knob('teeth', teeth) })
  await pause(620, a)
  works.uses('teeth', teeth)
  herTo(on(gears.toy, 'small'))
  await pause(900, a)
  kept(`${String(teeth)} teeth`)
}

/* ── What it is made of ── */
export async function makesIn(base: Look['base'], a: Going): Promise<void> {
  opens('toy')
  if (toy.look.base === base && toy.look.small === null && toy.look.big === null)
    return writes(`It’s in ${base === 'clear' ? 'clear plastic' : base} already.`, a)
  hers('write', `is making it in ${base === 'clear' ? 'clear plastic' : base}`, { at: on(gears.toy, 'big') })
  gears.toy.goes(ONBOARD)
  await pause(420, a)
  puts({ base, small: null, big: null })
  await pause(1300, a)
  kept(base === 'clear' ? 'in clear plastic' : `in ${base}`)
}
/** No paint on its teeth, now and whatever it is painted later: what was found out about it goes on into it. */
export function baresTeeth(): boolean {
  const { small, big, bare } = toy.look
  if (bare) return false
  puts({ bare: true })
  return small !== null || big !== null
}
