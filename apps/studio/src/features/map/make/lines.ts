// What Sophia makes, among all the room knows (set/knows.ts): a line of the board each, by what it is to whoever reads it. Pure.
import type { Known, Why } from '../set/knows.ts'
import { atWhat, type Making, type Standing } from './making.ts'

export const madeKey = (id: string) => `made:${id}`
export const madeOf = (key: string): string | null => (key.startsWith('made:') ? key.slice(5) : null)

const WHY: Readonly<Record<Standing, Why>> = {
  asked: 'new',
  waiting: 'moving',
  making: 'moving',
  unknown: 'moving',
  ready: 'done',
  failed: 'held',
  stopped: 'held',
  replaced: 'moving',
}
const SAYS: Readonly<Record<Exclude<Standing, 'making'>, string>> = {
  asked: 'Ready to be made',
  waiting: 'Waiting its turn',
  unknown: 'No answer yet',
  ready: 'Ready to see',
  failed: 'It stopped',
  stopped: 'Stopped',
  replaced: 'A newer one is being made',
}
const KEPT = 'Kept in Knowledge'
export function shortOf(m: Pick<Making, 'kind' | 'standing' | 'step' | 'kept' | 'leaves'>): string {
  if (m.standing === 'ready' && m.kept !== null) return KEPT
  return m.standing === 'making' ? atWhat(m) : SAYS[m.standing]
}

export const lineOf = (m: Making): Known => ({
  key: madeKey(m.id),
  text: m.title,
  says: shortOf(m),
  why: WHY[m.standing],
  about: false,
  taskId: null,
  artifactId: null,
  decisionId: null,
})

/** With less room than there is to say, the first of what she makes takes the last line: it is reached from the board alone. Once it is kept
 * the project has it elsewhere, and it takes nobody's. */
export function withMade(shown: readonly Known[], all: readonly Known[]): readonly Known[] {
  const lives = (k: Known) => madeOf(k.key) !== null && k.says !== KEPT
  const [has, more] = [shown.some(lives), all.filter(lives)]
  const [first] = more
  const some = has || !first || shown.length < 2 ? shown : [...shown.slice(0, -1), first]
  // From the last of them that is there one goes to the rest.
  const left = more.length - some.filter(lives).length
  const last = some.findLastIndex(lives)
  return left === 0 || last < 0
    ? some
    : some.map((k, i) => (i === last ? { ...k, text: `${k.text}, and ${String(left)} more` } : k))
}
