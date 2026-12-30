import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boxStyle, elementName, markerStyle, readElements } from './elements.ts'

const box = { id: 'note', label: 'Note field', x: 0.1, y: 0.4, w: 0.375, h: 0.2 }

test('a map is read defensively: only boxes inside the frame, each id once', () => {
  assert.deepEqual(readElements(null), [])
  assert.deepEqual(readElements({ elements: 'no' }), [])
  const read = readElements({
    elements: [box, box, { ...box, id: 'wide', w: 0.95 }, { ...box, id: 'flat', h: 0 }, { ...box, id: '' }, 7],
  })
  assert.deepEqual(read, [box])
})

test('a box and its marker sit where the element is', () => {
  assert.deepEqual(boxStyle(box), { left: '10%', top: '40%', width: '37.5%', height: '20%' })
  assert.deepEqual(markerStyle(box), { left: '47.5%', top: '40%' })
})

test('an element this render does not have is said so', () => {
  assert.equal(elementName([box], 'note'), 'Note field')
  assert.match(elementName([box], 'gone'), /does not have/)
})
