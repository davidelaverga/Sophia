import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPill, lightOf } from './drops.ts'

test('a pill is told by its shape: no card, no round one, no line of words', () => {
  assert.equal(isPill({ width: 160, height: 46 }, 23), true)
  assert.equal(isPill({ width: 90, height: 34 }, 17), true)
  assert.equal(isPill({ width: 300, height: 180 }, 22), false)
  assert.equal(isPill({ width: 40, height: 40 }, 20), false)
  assert.equal(isPill({ width: 60, height: 30 }, 0), false)
})

test('whether it is light or dark is seen from its colour, and of none nothing is known', () => {
  assert.ok((lightOf('rgb(255, 255, 255)') ?? 0) > 0.99)
  assert.ok((lightOf('rgb(23, 22, 28)') ?? 1) < 0.1)
  assert.equal(lightOf('rgba(0, 0, 0, 0)'), null)
  assert.equal(lightOf('transparent'), null)
})
