// What can be done in the person's own space (store.ts), by the person or by whoever tells it what goes on (director.ts): she says what she
// is doing, asks, and is answered; what she made is opened and put away; and one turns back to what was said. All that happens is
// written down, with why where it didn't.
import { newKey, now, set, type Act, type Done, type HerIs, type Mode } from './store.ts'
import type { Thing, Who } from './types.ts'

export const note = (what: string, how: Done['how'] = 'ok'): void =>
  set({ did: [...now().did, { what, how, when: new Date() }] })

type More = Partial<Pick<HerIs, 'why' | 'acts' | 'at' | 'name'>> & { timed?: boolean }
export function hers(
  is: Mode,
  does: string,
  { why = '', acts = [], at = null, name = 'Sophia', timed = false }: More = {},
): void {
  set({ her: { is, name, says: does, why, acts, at, since: timed ? performance.now() : null } })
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
  if (now().talks) hers('listen', 'is listening to you')
  else set({ her: null })
}
const AT_WORK: ReadonlySet<Mode> = new Set<Mode>(['write', 'think', 'check', 'speak'])
export const busy = (): boolean => AT_WORK.has(now().her?.is ?? 'rest')

/** Until it was read, or put away. */
const READ = 9000
/** What was asked by hand can't be: said where everything is, with why. */
export function cant(what: string, why: string): void {
  note(`${what}. ${why}`, 'no')
  hers('stopped', '', { name: what, why, acts: [{ label: 'OK', quiet: true, run: rest }] })
  const mine = now().her
  setTimeout(() => {
    if (now().her === mine) rest()
  }, READ)
}

export function asks(choices: readonly Act[]): void {
  set({ choices })
  hers('wait', now().talks ? 'is listening for your answer' : 'waits for your answer')
}
/** What was pressed is what one said. */
export function answers(choice: Act): void {
  set({ choices: [] })
  note(`You answered: ${choice.label}`)
  says('you', choice.label, null, true)
  choice.run()
}

/** One more line of the talk, said aloud: its words are there, and none is seen yet, but where it is there `whole`. */
export function says(who: Who, text: string, line: string | null, whole = false): string {
  const words = text.split(' ')
  const key = newKey()
  const { live } = now()
  set({
    live: [...live, { key, who, words, line, shown: whole ? words.length : 0, at: new Date() }],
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

/** What was heard wrong is put right by the person, where it is; left empty, it stays as it was. */
export const fixes = (key: string | null): void => set({ fixing: key })
export function fixed(key: string, text: string): boolean {
  const words = text.trim().split(/\s+/u).filter(Boolean)
  set({ fixing: null })
  if (words.length === 0) return false
  set({ live: now().live.map((one) => (one.key === key ? { ...one, words, shown: words.length } : one)) })
  note('You put right what she heard')
  return true
}

export const thingOf = (id: string | null): Thing | undefined => now().things.find((one) => one.id === id)
export const adds = (thing: Thing): void => set({ things: [...now().things, thing] })
export function removes(id: string): void {
  const { things, open } = now()
  thingOf(id)?.el.remove()
  set({ things: things.filter((one) => one.id !== id), open: open === id ? null : open, part: null })
}

/** What is open can be changed by hand unless she is at it, or an earlier one of it is seen. */
const byHand = (thing: Thing) => !busy() && thing.at === thing.versions.length - 1
export function opens(id: string, looks = false): void {
  for (const one of now().things) one.open(one.id === id && byHand(one))
  const { reads } = now()
  set({ open: id, part: null, looks, held: null, back: null, up: null, reads: looks && reads })
}
export function closes(): void {
  const thing = thingOf(now().open)
  if (!thing || (busy() && thing.versions.length === 0)) return
  if (document.activeElement instanceof HTMLElement && thing.el.contains(document.activeElement))
    document.activeElement.blur()
  if (thing.at < thing.versions.length - 1 || thing.compares) thing.show(thing.versions.length - 1)
  thing.open(false)
  set({ open: null, part: null, looks: false, up: null })
}

export const readsBack = (): void => {
  closes()
  set({ reads: true, held: null, back: null })
}
export const toNow = (): void => set({ reads: false, held: null, back: null })
export const goesTo = (key: string): void => {
  closes()
  set({ reads: true, back: key })
}
/** What is seen of what is open is another. */
export const turned = (): void => set({ turn: now().turn + 1 })
