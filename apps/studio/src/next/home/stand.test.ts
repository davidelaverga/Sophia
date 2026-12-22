import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { standsAfter, STEM, tagsAt } from './stand.ts'
import type { Tag } from './stand.ts'

const AIR = { w: 1200, top: 300 }
const tag = (id: string, x: number, y: number, piece = true): Tag => ({ id, w: 200, h: 32, x, y, piece })

describe('the tags over the pieces', () => {
  it('stand straight over their pieces, on a stem that reaches them', () => {
    const put = tagsAt([tag('a', 600, 500)], AIR).get('a')
    assert.deepEqual(put, { left: 500, top: 500 - 32 - STEM, stem: STEM, at: 100 })
  })

  it('never cover one another: of two that would meet, the further one goes higher and its stem is longer', () => {
    const at = tagsAt([tag('far', 640, 470), tag('near', 600, 500)], AIR)
    const [far, near] = [at.get('far'), at.get('near')]
    assert.ok(far && near)
    assert.ok(far.top + 32 < near.top)
    assert.equal(far.top + 32 + far.stem, 470)
  })

  it('stay on the page, with the stem still over the piece', () => {
    const put = tagsAt([tag('a', 30, 500)], AIR).get('a')
    assert.deepEqual([put?.left, put?.at], [0, 30])
  })

  it('never go into the words', () => {
    const many = Array.from({ length: 6 }, (_, i) => tag(String(i), 600, 420))
    for (const { top } of tagsAt(many, AIR).values()) assert.ok(top >= AIR.top)
  })

  it('what has no piece stands at its place with no stem', () => {
    assert.deepEqual(tagsAt([tag('a', 600, 100, false)], AIR).get('a'), { left: 500, top: 68, stem: 0, at: 100 })
  })
})

describe('letting one go', () => {
  const order = ['a', 'b', 'c']
  it('brings a tag forward when it is let go by the words, and not when it is let go lower', () => {
    assert.equal(standsAfter({ id: 'b', stands: 'a', order }, { far: 200, middle: 310 }, 300), 'b')
    assert.equal(standsAfter({ id: 'b', stands: 'a', order }, { far: 200, middle: 460 }, 300), 'a')
  })
  it('the next stands when the standing one is thrown, round to the first', () => {
    assert.equal(standsAfter({ id: 'a', stands: 'a', order }, { far: 220, middle: 200 }, 300), 'b')
    assert.equal(standsAfter({ id: 'c', stands: 'c', order }, { far: 220, middle: 200 }, 300), 'a')
    assert.equal(standsAfter({ id: 'a', stands: 'a', order }, { far: 60, middle: 200 }, 300), 'a')
  })
})
