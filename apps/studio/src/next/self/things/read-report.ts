// What a report says, taken apart to be seen at a glance (docs/plans/real-results.md): its answer first, then each part of it by its heading with the first sentence of
// what it says, and the rest of that behind it. It is read by the product's own parser (@sophia/report), which gives no HTML. Pure.
import { parseMarkdown, type Block, type Inline } from '@sophia/report/markdown'
import type { FileIs, ReportTextIs, SourceIs } from './record.ts'

export interface ReportPoint {
  says: readonly Inline[]
  /** The first sentence of why. */
  why: readonly Inline[]
  /** All else that is said of it. */
  rest: readonly Block[]
}
export interface ReportSource {
  name: string
  of: string
  url?: string
  /** The number it is cited by in the text; left out where it isn’t. */
  n?: number
}
export interface ReportIs {
  /** What was asked. */
  title: string
  answer: readonly Inline[]
  /** What else is said before the first heading. */
  lead: readonly Block[]
  points: readonly ReportPoint[]
  sources: readonly ReportSource[]
  /** The same, laid out to be printed. */
  file?: FileIs | null
}
export const plainOf = (all: readonly Inline[]): string =>
  all
    .map((one) =>
      'children' in one ? plainOf(one.children) : 'text' in one ? one.text : one.kind === 'break' ? ' ' : '',
    )
    .join('')
export const said = (text: string): readonly Inline[] => [{ kind: 'text', text }]

/** An end of a sentence, and no point within a number, a short form or a name. */
const END = /(?<!\b(?:e\.g|i\.e|vs|no|St|Dr|Mr|Ms|Mrs|approx|U\.S|U\.K))[.!?](?=\s+["“‘(]?[\p{Lu}\p{N}])/u
/** Its first sentence, and what is left of it: a sentence ends where nothing is said with weight or linked. */
export function firstOf(all: readonly Inline[]): { first: readonly Inline[]; rest: readonly Inline[] } {
  for (const [i, one] of all.entries()) {
    const next = all[i + 1]
    // The next words may be said with weight: they begin another sentence as well.
    const at = one.kind === 'text' ? END.exec(next ? `${one.text}A` : one.text) : null
    if (one.kind !== 'text' || !at) continue
    const [is, left] = [one.text.slice(0, at.index + 1), one.text.slice(at.index + 1).trimStart()]
    const rest = [...(left === '' ? [] : said(left)), ...all.slice(i + 1)]
    if (rest.length > 0) return { first: [...all.slice(0, i), ...said(is)], rest }
  }
  return { first: all, rest: [] }
}
function opened(blocks: readonly Block[]): { first: readonly Inline[]; rest: readonly Block[] } {
  const [one, ...others] = blocks
  if (one?.kind !== 'paragraph') return { first: [], rest: blocks }
  const { first, rest } = firstOf(one.children)
  return { first, rest: rest.length > 0 ? [{ kind: 'paragraph', children: [...rest] }, ...others] : others }
}
/** What stands under each heading, and before the first of them. */
function partsOf(blocks: readonly Block[]): { before: Block[]; parts: { says: Inline[]; blocks: Block[] }[] } {
  const before: Block[] = []
  const parts: { says: Inline[]; blocks: Block[] }[] = []
  for (const block of blocks) {
    if (block.kind === 'rule') continue
    if (block.kind === 'heading' && block.level <= 2) parts.push({ says: block.children, blocks: [] })
    else (parts.at(-1)?.blocks ?? before).push(block)
  }
  return { before, parts }
}

const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./u, '')
/** What a page is called, where that is more than its address said once more. */
function calledAs(name: string, url: string): string {
  const host = hostOf(url)
  const own = name.startsWith(host) ? name.slice(host.length).replace(/^[\s/·|–-]+/u, '') : name
  if (own === '' || own === url) return ''
  // The end of an address: its words, without what kind of file it is.
  const isAddress = !own.includes(' ')
  return isAddress
    ? own
        .replace(/\.(?:html?|php|pdf|aspx?).*$/iu, '')
        .replaceAll(/[-_/]+/gu, ' ')
        .trim()
    : own
}
/** A page by whose it is; what is no page of the web by its name. */
export const sourceOf = ({ name, url }: SourceIs): ReportSource =>
  url === null ? { name, of: '' } : { name: hostOf(url), of: calledAs(name, url), url }
/** Those that are cited come first, each by its number; then whatever else was read. */
function inOrder(sources: readonly SourceIs[], cited: readonly string[]): ReportSource[] {
  const numbered = cited.flatMap((id, i) => {
    const one = sources.find((is) => is.id?.toLowerCase() === id.toLowerCase())
    return one ? [{ one, n: i + 1 }] : []
  })
  const others = sources.filter((is) => !numbered.some(({ one }) => one === is))
  return [...numbered.map(({ one, n }) => ({ ...sourceOf(one), n })), ...others.map(sourceOf)]
}

/** Without any heading there are no parts to tell apart: all but how it begins is one. */
function asOne(before: readonly Block[]): { lead: readonly Block[]; points: readonly ReportPoint[] } {
  const [first, ...others] = before
  if (!first || others.length === 0) return { lead: before, points: [] }
  // Seen of it is the first that is a sentence, and no line of a table that was written out; all of it is behind.
  const sentence = others.find(
    (one) => one.kind === 'paragraph' && /[.!?]\s*(?:\p{P}*)$|[.!?]\s/u.test(plainOf(one.children)),
  )
  const why = sentence?.kind === 'paragraph' ? firstOf(sentence.children).first : []
  return { lead: [first], points: [{ says: said('The rest of it'), why, rest: others }] }
}

export function readsReport({ asked, text, sources, file }: ReportTextIs): ReportIs {
  const { blocks, citations } = parseMarkdown(text)
  // Its own title is what was asked, and is over it already.
  const { before, parts } = partsOf(blocks.filter((one, i) => !(i === 0 && one.kind === 'heading' && one.level === 1)))
  const { first, rest } = opened(before)
  const points = parts.map((part) => {
    const { first: why, rest: more } = opened(part.blocks)
    return { says: part.says, why, rest: more }
  })
  return {
    title: asked,
    answer: first,
    ...(points.length > 0 ? { lead: rest, points } : asOne(rest)),
    sources: inOrder(sources, citations),
    file,
  }
}
