// What can be done in the person's own space (store.ts), by the person or by whoever tells it what goes on (director.ts): she says what she
// is doing, asks, and is answered; what she made is opened and put away; and one turns back to what was said. All that happens is
// written down, with why where it didn't.
import { newKey, now, set, type Act, type Done, type HerIs, type Mode } from './store.ts'
import { madeOf, makes, makingNow } from '../../features/personal/face/making.ts'
import { pictureOf } from './copies.ts'
import type { Thing, Who } from './types.ts'

export const note = (what: string, how: Done['how'] = 'ok'): void =>
  set({ did: [...now().did, { what, how, when: new Date() }] })

/** Something went well that she had a hand in: she is seen to be glad of it. */
export const glad = (): void => set({ glad: now().glad + 1 })

type More = Partial<Omit<HerIs, 'is' | 'says'>>
const PLAIN = { name: 'Sophia', short: '', why: '', acts: [], at: null, allows: false } as const
export function hers(is: Mode, does: string, more: More = {}): void {
  set({ her: { ...PLAIN, near: is === 'offline' ? 'far' : 'here', ...more, is, says: does } })
  const at = thingOf(now().open)
  makes(
    madeOf(makingNow(), { at: at?.name ?? null, mode: is, says: does, ...(at && { picture: () => pictureOf(at) }) }),
  )
}
/** She goes to something as she says what of it. */
export function herTo(at: HerIs['at']): void {
  const { her } = now()
  if (her) set({ her: { ...her, at } })
}
/** Still at it, and more is known of how. */
export function nowSays(does: string): void {
  const { her } = now()
  if (her) set({ her: { ...her, says: does } })
}
/** Nothing goes on: the talk says how she is, or that she listens. */
export const rest = (): void => {
  if (now().talks) hers('listen', 'is listening')
  else set({ her: null })
}
const AT_WORK: ReadonlySet<Mode> = new Set<Mode>(['write', 'think', 'check', 'speak'])
export const busy = (): boolean => AT_WORK.has(now().her?.is ?? 'rest')

/** Until it was read, or put away. */
const READ = 9000
/** What was asked by hand can't be: said where everything is, with why. */
export function cant(what: string, why: string): void {
  note(`${what}. ${why}`, 'no')
  hers('stopped', '', { name: what, short: why, acts: [{ label: 'OK', quiet: true, run: rest }] })
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, READ)
}

export function asks(choices: readonly Act[]): void {
  set({ choices, spreads: false })
  hers('wait', now().talks ? 'is listening for your answer' : 'waits for your answer')
}
/** What was pressed is what one said. */
export function answers(choice: Act): void {
  set({ choices: [] })
  note(`You answered: ${choice.label}`)
  if (!choice.aside) says('you', choice.label, null, true)
  choice.run()
}

/** One more line of the talk, said aloud: its words are there, and none is seen yet, but where it is there `whole`. */
export function says(who: Who, text: string, line: string | null, whole = false): string {
  const words = text.split(' ')
  const key = newKey()
  const { live, open } = now()
  const shown = whole ? words.length : 0
  set({
    live: [...live, { key, who, words, line, shown, at: new Date(), doubt: null, put: null, with: open }],
    reads: false,
    held: null,
    back: null,
    looks: false,
  })
  return key
}
export function shows(key: string, shown: number): void {
  set({ live: now().live.map((one) => (one.key === key ? { ...one, shown: Math.max(one.shown, shown) } : one)) })
}

/** What was heard wrong is put right by the person, where it is, from that word or from its end; left empty, it stays as it was. */
export const fixes = (key: string | null, word: number | null = null): void => set({ fixing: key, word })
/** Whether that word is the one that was said is asked, or known. */
export const doubts = (key: string, doubt: number | null): void =>
  set({ live: now().live.map((one) => (one.key === key ? { ...one, doubt } : one)) })
export function fixed(key: string, text: string): boolean {
  const words = text.trim().split(/\s+/u).filter(Boolean)
  const was = now().live.find((one) => one.key === key)
  set({ fixing: null, word: null })
  if (!was || words.length === 0) return false
  const put = words.findIndex((word, i) => word !== was.words[i])
  const is = { words, shown: words.length, doubt: null, put: put === -1 ? null : put }
  set({ live: now().live.map((one) => (one.key === key ? { ...one, ...is } : one)) })
  if (put !== -1) note(`You put right what she heard: “${words[put] ?? ''}”`)
  return true
}

export const thingOf = (id: string | null): Thing | undefined => now().things.find((one) => one.id === id)
export const adds = (thing: Thing): void => set({ things: [...now().things, thing] })
export function removes(id: string): void {
  const { things, open } = now()
  thingOf(id)?.el.remove()
  set({ things: things.filter((one) => one.id !== id), open: open === id ? null : open, also: null, part: null })
}

/** What is open can be changed by hand unless she is at it, or an earlier one of it is seen. */
const byHand = (thing: Thing) => !busy() && thing.at === thing.versions.length - 1
/** Put away it is as it is now, whichever of its versions was looked at. */
function isAsNow(id: string | null): void {
  const thing = thingOf(id)
  if (thing && (thing.at < thing.versions.length - 1 || thing.compares)) thing.show(thing.versions.length - 1)
}
export function opens(id: string, looks = false): void {
  if (now().open !== id) isAsNow(now().open)
  for (const one of now().things) one.open(one.id === id && byHand(one))
  const { reads } = now()
  set({
    open: id,
    also: null,
    part: null,
    looks,
    held: null,
    back: null,
    up: null,
    spreads: false,
    reads: looks && reads,
  })
}
/** Narrower than this, one is looked at at a time (views.ts). */
export const TWO = 1000
/** Two of them are looked at together: the one that is open, and that one beside it; where there is no room for both, that one. */
export function opensWith(id: string): void {
  if (window.innerWidth < TWO) {
    opens(id)
    return
  }
  thingOf(id)?.open(!busy())
  set({ also: id === now().open ? null : id, reads: false, spreads: false, up: null })
}
/** Of the two, that one is what is at hand now: each stays where it is. */
export function turnsTo(id: string): void {
  const { open, also } = now()
  if (also !== id || open === null) return
  set({ open: id, also: open, part: null })
}
export function closes(): void {
  const thing = thingOf(now().open)
  if (!thing || (busy() && thing.versions.length === 0)) return
  // Whoever was in it by the keyboard is at the field again, and not at the top of the page; a finger gets no keyboard for it.
  if (document.activeElement instanceof HTMLElement && thing.el.contains(document.activeElement)) {
    document.activeElement.blur()
    if (window.matchMedia('(pointer: fine)').matches) document.getElementById('c-input')?.focus({ preventScroll: true })
  }
  isAsNow(thing.id)
  thing.open(false)
  thingOf(now().also)?.open(false)
  set({ open: null, also: null, part: null, looks: false, up: null })
}

export const readsBack = (): void => {
  closes()
  set({ reads: true, spreads: false, held: null, back: null })
}
/** All that is put away, seen at once: one is opened by a press, and it all goes back to its place. */
export const spreads = (): void => {
  closes()
  if (now().open === null) set({ spreads: true, up: null })
}
export const toNow = (): void => set({ reads: false, spreads: false, held: null, back: null })
export const goesTo = (key: string): void => {
  closes()
  set({ reads: true, back: key })
}
/** So long they are seen to be another. */
const FRESH = 3200
/** What was made from something that changed has changed with it: put away, each of those comes up for a while. */
export function comeUp(ids: readonly string[]): void {
  const fresh = ids.filter((id) => thingOf(id) !== undefined)
  set({ fresh })
  setTimeout(() => {
    if (now().fresh === fresh) set({ fresh: [] })
  }, FRESH)
}
/** What is seen of what is open is another. */
export const turned = (): void => set({ turn: now().turn + 1 })
