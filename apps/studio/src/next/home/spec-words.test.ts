import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { looksUnsafe } from '../surface/validate.ts'
import { cutText } from './sentence-view.ts'
import { fitted, neutral, safeParts, safeScope } from './spec-words.ts'

describe('neutral', () => {
  it('says a web address as its host in words', () => {
    assert.equal(neutral('see https://www.figma.com/file/abc?x=1 now'), 'see a link to figma.com now')
    assert.equal(neutral('http://user:pw@Evil.Example:8080/p'), 'a link to evil.example')
    assert.equal(neutral('(www.example.com/x)'), '(a link to example.com)')
    assert.equal(neutral('//cdn.example/x.js'), 'a link to cdn.example')
    assert.equal(neutral('“www.example.com/x”'), '“a link to example.com”')
    assert.equal(neutral('‘//cdn.example/x.js’ and «mailto:a@b.c»'), '‘a link to cdn.example’ and «an email address»')
    assert.equal(neutral('mail mailto:a@b.c please'), 'mail an email address please')
  })

  it('drops angle brackets and the colon of the other address schemes', () => {
    assert.equal(neutral('x <b>y</b>'), 'x b y /b')
    assert.equal(neutral('update data: ok'), 'update data ok')
    assert.equal(neutral('call tel:+1555'), 'call tel +1555')
  })

  it('always answers something the validator accepts', () => {
    for (const text of ['<>www.x.com', 'a<//b.c', '://x', 'https://', '<<<>>>', 'javascript:data:file:']) {
      assert.equal(looksUnsafe(neutral(text)), false, text)
    }
  })
})

describe('what is cut', () => {
  it('is cut between characters, never inside an emoji or after its base letter, and ends in an ellipsis', () => {
    const family = '👨‍👩‍👧‍👦'
    const cut = cutText(family.repeat(10), 20)
    assert.ok(cut.endsWith('…') && cut.length <= 20 && cut.isWellFormed())
    assert.ok(cut.slice(0, -1).split(family).join('') === '')
    const accents = cutText('e\u0301'.repeat(30), 11)
    assert.ok(accents.length <= 11 && accents.slice(0, -1).split('e\u0301').join('') === '')
    assert.equal(cutText('😀😀😀', 4), '😀…')
    assert.equal(cutText('abc', 3), 'abc')
  })

  it('fits a label to its limit, or says the fallback when nothing is left', () => {
    assert.equal(fitted('<>', 40, 'Open'), 'Open')
    assert.ok(fitted('x'.repeat(100), 40, 'Open').length <= 40)
  })

  it('keeps a sentence within 160 characters in total, strong marks kept, never empty', () => {
    const parts = safeParts([{ text: 'a'.repeat(100) }, { text: 'b'.repeat(100), strong: true }], 'Nothing')
    assert.ok(parts.map((p) => p.text).join('').length <= 160)
    assert.equal(parts[1]?.strong, true)
    assert.deepEqual(safeParts([{ text: '<>' }], 'Nothing'), [{ text: 'Nothing' }])
  })

  it('keeps a scope’s title within its limit and its count within the schema’s', () => {
    const scope = safeScope({ kind: 'project', title: 'T'.repeat(200), sharedWith: 50_000 })
    assert.ok(scope.kind === 'project' && scope.title.length <= 80 && scope.sharedWith === 10_000)
    assert.deepEqual(safeScope({ kind: 'private' }), { kind: 'private' })
  })
})

describe('the spaces between a sentence’s parts', () => {
  it('are kept, so a quoted title does not run into the words before it', () => {
    const parts = safeParts([{ text: 'Permission is asked: ' }, { text: '“run the tests”', strong: true }], 'x')
    assert.equal(parts.map((part) => part.text).join(''), 'Permission is asked: “run the tests”')
  })
})
