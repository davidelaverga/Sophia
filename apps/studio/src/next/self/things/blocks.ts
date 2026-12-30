// What a report's text is made of, as it stands on a sheet (read-report.ts): words said with weight, lists, tables and links. Each string is put in as text, and none as HTML.
import type { Block, Inline } from '@sophia/report/markdown'
import { make } from './thing.ts'

type Of<Kind extends string, One> = Extract<One, { kind: Kind }>
const INLINE: { readonly [Kind in Inline['kind']]: (is: Of<Kind, Inline>) => Node | string } = {
  text: ({ text }) => text,
  code: ({ text }) => make('code', {}, text),
  break: () => make('br'),
  strong: ({ children }) => make('b', {}, ...wordsIn(children)),
  em: ({ children }) => make('em', {}, ...wordsIn(children)),
  link: ({ href, children }) => make('a', { href, target: '_blank', rel: 'noreferrer noopener' }, ...wordsIn(children)),
  // What a report of the project cites by its number has its pages named under it.
  cite: ({ n }) => make('sup', {}, String(n)),
}
function wordIn<Kind extends Inline['kind']>(is: Of<Kind, Inline>): Node | string {
  const draws: (is: Of<Kind, Inline>) => Node | string = INLINE[is.kind]
  return draws(is)
}
export const wordsIn = (all: readonly Inline[]): (Node | string)[] => all.map((one) => wordIn(one))

function tableIn({ align, head, rows }: Of<'table', Block>): HTMLElement {
  const cells = (as: 'th' | 'td', all: Inline[][]) =>
    make('tr', {}, ...all.map((one, i) => make(as, { 'data-align': align[i] ?? null }, ...wordsIn(one))))
  const table = make(
    'table',
    {},
    make('thead', {}, cells('th', head)),
    make('tbody', {}, ...rows.map((row) => cells('td', row))),
  )
  // Where it has no room it is rolled by itself, and by the keyboard too.
  return make('div', { class: 'self-table', tabindex: 0, role: 'group', 'aria-label': 'Table' }, table)
}
const BLOCK: { readonly [Kind in Block['kind']]: (is: Of<Kind, Block>) => HTMLElement } = {
  paragraph: ({ children }) => make('p', {}, ...wordsIn(children)),
  heading: ({ children }) => make('h4', {}, ...wordsIn(children)),
  list: ({ ordered, start, items }) =>
    make(
      ordered ? 'ol' : 'ul',
      ordered ? { start } : {},
      ...items.map((one) => make('li', { 'data-in': one.depth }, ...wordsIn(one.children))),
    ),
  quote: ({ blocks }) => make('blockquote', {}, ...blocksIn(blocks)),
  code: ({ text }) => make('pre', {}, text),
  table: tableIn,
  rule: () => make('hr'),
}
function blockIn<Kind extends Block['kind']>(is: Of<Kind, Block>): HTMLElement {
  const draws: (is: Of<Kind, Block>) => HTMLElement = BLOCK[is.kind]
  return draws(is)
}
export const blocksIn = (all: readonly Block[]): HTMLElement[] => all.map((one) => blockIn(one))
