import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ICON_NAMES } from '../catalog.ts'
import { familyOf, GLYPHS, glyphOf } from './mark-view.ts'

describe('the mark in a sentence', () => {
  it('puts every icon of the catalog in one of three families', () => {
    const families = Object.fromEntries(ICON_NAMES.map((name) => [name, familyOf(name)]))
    assert.deepEqual(families, {
      decision: 'work',
      permission: 'work',
      guest: 'person',
      reply: 'sophia',
      mention: 'person',
      version: 'work',
      build: 'work',
      room: 'sophia',
    })
  })

  it('takes an unknown name, and a prototype name, as the work’s', () => {
    for (const name of ['', 'poll', 'constructor', 'toString', '__proto__']) assert.equal(familyOf(name), 'work', name)
  })

  it('draws a glyph for a person’s and the work’s marks, and none for Sophia’s own', () => {
    for (const name of ICON_NAMES) {
      const glyph = glyphOf(name)
      if (familyOf(name) === 'sophia') assert.equal(glyph, null, name)
      else assert.ok(glyph && glyph.length > 0 && glyph.every((d) => /^M[\d\s.,a-zA-Z-]+$/.test(d)), name)
    }
    assert.equal(Object.keys(GLYPHS).length, 6)
  })

  it('draws nothing for a name it does not know, even a prototype name', () => {
    for (const name of ['', 'poll', 'constructor', '__proto__']) assert.equal(glyphOf(name), null, name)
  })
})
