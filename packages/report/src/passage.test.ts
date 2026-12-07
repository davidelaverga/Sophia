import assert from 'node:assert/strict'
import { it } from 'node:test'
import { resolveMarkdownPassage } from './passage.ts'

it('uses the pinned block and whole-word coordinates through Markdown formatting', () => {
  const first = '# Report\n\n## Turnaround\n\nA Studio request becomes a **rendered** report in two days.'
  const selected = { block: 2, word: 6, count: 4 }
  assert.equal(resolveMarkdownPassage(first, selected, []), 'report in two days')
  assert.equal(resolveMarkdownPassage(first.replace('two', 'five'), selected, []), 'report in five days')
  assert.equal(resolveMarkdownPassage(first, { ...selected, count: 5 }, []), null)
})

it('counts lists, table cells and nested quote paragraphs in viewer order', () => {
  const markdown = '- First item\n- Second item\n\n> Quoted words\n\n| Key | Value |\n| --- | --- |\n| One | Two |'
  assert.equal(resolveMarkdownPassage(markdown, { block: 1, word: 0, count: 2 }, []), 'Second item')
  assert.equal(resolveMarkdownPassage(markdown, { block: 3, word: 1, count: 1 }, []), 'words')
  assert.equal(resolveMarkdownPassage(markdown, { block: 7, word: 0, count: 1 }, []), 'Two')
})

it('treats a known citation and hard break as separators', () => {
  const id = '00000000-0000-4000-8000-000000000033'
  const markdown = `Two[${id}]three  \nfour`
  assert.equal(resolveMarkdownPassage(markdown, { block: 0, word: 0, count: 3 }, [id]), 'Two three four')
})
