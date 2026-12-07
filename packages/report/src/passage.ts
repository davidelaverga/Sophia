// Reconstructs Studio's Markdown block and whole-word coordinates from the canonical bytes and cited source IDs.
import { parseMarkdown, type Block, type Inline } from './markdown.ts'

interface PassageCoordinates {
  block: number
  word: number
  count: number
}

function addInlineText(parts: readonly Inline[], initial = ''): string {
  let text = initial
  for (const part of parts) {
    if ('text' in part) text += part.text
    else if ('children' in part) text = addInlineText(part.children, text)
    else if (!text.endsWith(' ')) text += ' '
  }
  return text
}

/** DOM preorder for the viewer's selectable blocks. Headings and quote containers count as blocks but their dynamic
 * labels and nested block boundaries keep them outside the synthetic pilot's exact passage subset. */
function blocksOf(blocks: readonly Block[]): (string | null)[] {
  return blocks.flatMap((block): (string | null)[] => {
    switch (block.kind) {
      case 'heading':
        return [null]
      case 'paragraph':
        return [addInlineText(block.children)]
      case 'code':
        return [block.text]
      case 'list':
        return block.items.map(({ children }) => addInlineText(children))
      case 'table':
        return [...block.head, ...block.rows.flat()].map((cell) => addInlineText(cell))
      case 'quote':
        return [null, ...blocksOf(block.blocks)]
      case 'rule':
        return []
      default:
        return []
    }
  })
}

/** Only an exact representable range in the canonical rendered text can go to the local answerer. */
export function resolveMarkdownPassage(
  markdown: string,
  locator: PassageCoordinates,
  citable: readonly string[],
): string | null {
  const { block, word, count } = locator
  if (![block, word, count].every(Number.isSafeInteger) || block < 0 || word < 0 || count < 1 || count > 60) return null
  const text = blocksOf(parseMarkdown(markdown, { citable }).blocks)[block]
  if (!text) return null
  const range = Array.from(text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)).slice(word, word + count)
  const first = range[0]
  const last = range.at(-1)
  if (range.length !== count || !first || !last) return null
  return text.slice(first.index, last.index + last[0].length)
}
