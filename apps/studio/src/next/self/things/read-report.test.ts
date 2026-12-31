// How a report is taken apart: the answer, each part by its heading, and what is behind it (docs/plans/real-results.md).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { firstOf, plainOf, readsReport, said, sourceOf } from './read-report.ts'

const TEXT = `Tea keeps for about **two years** where it is dry. Light and air take its taste. Cold does not help.

## Air is what it loses most to

Every time a tin is opened some of it goes. A **small tin** loses less.

| Kind | Months |
| --- | --- |
| Green | 12 |
| Black | 24 |

## Not settled

Nobody measured it at home.`

const of = (name: string, url: string) => sourceOf({ id: null, name, url, at: null })
describe('a report', () => {
  it('has its answer first, and each part by its heading with one sentence', () => {
    const is = readsReport({ asked: 'How long does tea keep?', text: TEXT, sources: [], file: null })
    assert.equal(is.title, 'How long does tea keep?')
    assert.equal(plainOf(is.answer), 'Tea keeps for about two years where it is dry.')
    assert.deepEqual(is.lead, [
      { kind: 'paragraph', children: said('Light and air take its taste. Cold does not help.') },
    ])
    assert.deepEqual(
      is.points.map(({ says, why, rest }) => [plainOf(says), plainOf(why), rest.map(({ kind }) => kind)]),
      [
        ['Air is what it loses most to', 'Every time a tin is opened some of it goes.', ['paragraph', 'table']],
        ['Not settled', 'Nobody measured it at home.', []],
      ],
    )
  })
  it('doesn’t break a sentence at a number, a short form or a name', () => {
    for (const text of ['It is 2.5 m high, e.g. Boston. ', 'The U.S. Coast Guard keeps it.', 'Is it? Yes.'])
      assert.equal(plainOf(firstOf(said(text)).first), text.startsWith('Is') ? 'Is it?' : text)
    const { first, rest } = firstOf([
      ...said('It opens. '),
      { kind: 'strong', children: [...said('Then')] },
      ...said(' it shuts.'),
    ])
    assert.deepEqual([plainOf(first), plainOf(rest)], ['It opens.', 'Then it shuts.'])
  })
  it('leaves out its own title, and has one without any heading as its answer alone', () => {
    const is = readsReport({ asked: 'Tea', text: '# Tea\n\nIt keeps.', sources: [], file: null })
    assert.deepEqual([plainOf(is.answer), is.lead, is.points], ['It keeps.', [], []])
  })
  it('without any heading is its beginning, and all else as one', () => {
    const text = 'Half of it was late. The rest was not.\n\nLate 12\n\nIn time 12\n\nMeasure it again. Then decide.'
    const { answer, lead, points } = readsReport({ asked: 'Was it late?', text, sources: [], file: null })
    assert.deepEqual([plainOf(answer), lead.length], ['Half of it was late.', 1])
    // Seen of the rest is a sentence, and all of it is behind.
    assert.deepEqual(
      points.map(({ says, why, rest }) => [plainOf(says), plainOf(why), rest.length]),
      [['The rest of it', 'Measure it again.', 3]],
    )
  })
  it('numbers what is cited, puts that first, and names what is no page of the web', () => {
    const [a, b] = ['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2']
    const { answer, sources } = readsReport({
      asked: 'Is it so?',
      text: `It is so [${b}]`,
      sources: [
        { id: a, name: 'Read, and not cited', url: 'https://example.org/a', at: null },
        { id: b, name: 'The register', url: null, at: null },
      ],
      file: null,
    })
    assert.equal(answer.at(-1)?.kind, 'cite')
    assert.deepEqual(sources, [
      { name: 'The register', of: '', n: 1 },
      { name: 'example.org', of: 'Read, and not cited', url: 'https://example.org/a' },
    ])
  })
  it('says of each page whose it is, and what it is called', () => {
    assert.deepEqual(of('example.org / keeping-tea_dry.html', 'https://www.example.org/a/keeping-tea_dry.html'), {
      name: 'example.org',
      of: 'keeping tea dry',
      url: 'https://www.example.org/a/keeping-tea_dry.html',
    })
    assert.equal(of('Keeping tea', 'https://example.org/x').of, 'Keeping tea')
    assert.equal(of('https://example.org/x', 'https://example.org/x').of, '')
  })
})
