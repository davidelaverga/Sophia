// What Sophia makes, among all the room knows (set/knows.ts): a line of the board each, by what it is to whoever reads it. Pure.
import type { Known, Why } from '../set/knows.ts'
import type { Making, Standing } from './making.ts'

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
const SAYS: Readonly<Record<Standing, string>> = {
  asked: 'Ready to be made',
  waiting: 'Waiting its turn',
  making: 'Sophia is designing it',
  unknown: 'No answer yet',
  ready: 'Ready to see',
  failed: 'It stopped',
  stopped: 'Stopped',
  replaced: 'A newer one is being made',
}
export const shortOf = ({ standing, step }: Pick<Making, 'standing' | 'step'>): string =>
  standing === 'making' && step === 'check' ? 'Being checked' : SAYS[standing]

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
