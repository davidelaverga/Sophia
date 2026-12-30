// One thing that is said in a line, and all of it behind that (docs/plans/real-results.md): so much of a long text is seen at once, and what one wants of it opens in its
// place. Where there is nothing behind it, it is only said.
import { make } from './thing.ts'

type Words = readonly (Node | string)[]
export interface FoldContent {
  says: Words
  why: Words
  rest: readonly HTMLElement[]
}
export function fold({ says, why, rest }: FoldContent): HTMLElement {
  const words = [make('strong', {}, ...says), make('span', {}, ...why)]
  if (rest.length === 0) return make('li', {}, ...words)
  const button = make('button', { type: 'button', class: 'self-opens', 'aria-expanded': 'false' }, ...words)
  const behind = make('div', { class: 'self-behind' }, make('div', {}, ...rest))
  button.addEventListener('click', () => {
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'))
  })
  return make('li', { class: 'self-fold' }, button, behind)
}
