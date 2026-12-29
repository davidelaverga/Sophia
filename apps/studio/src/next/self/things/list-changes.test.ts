import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changesOf } from './list-changes.ts'

const BEACH = ['Swimwear for both', 'Two beach towels', 'SPF 50 sunscreen', 'Beach umbrella', 'Water and snacks']

describe('what is another in a list', () => {
  it('has each line that stays as the same one, wherever it is by then', () => {
    const is = ['Swimwear for both', 'SPF 50 sunscreen', 'Beach umbrella', 'Water and snacks', 'His red kite']
    assert.deepEqual(changesOf(BEACH, is), { from: [0, 2, 3, 4, null], gone: [1] })
  })
  it('has a line that says it another way as that line, and not as one that went and one that came', () => {
    const is = [
      'Swimwear for both',
      'One big beach towel',
      'SPF 50 sunscreen',
      'Beach umbrella',
      'Water, snacks and fruit',
    ]
    assert.deepEqual(changesOf(BEACH, is), { from: [0, 1, 2, 3, 4], gone: [] })
  })
  it('knows a line by its words, however it is written', () => {
    assert.deepEqual(changesOf(['Sun hats'], ['sun  hats.']), { from: [0], gone: [] })
  })
  it('takes no line twice', () => {
    assert.deepEqual(changesOf(['Milk', 'Milk'], ['Milk', 'Milk', 'Milk']), { from: [0, 1, null], gone: [] })
  })
  it('has all of them new in a list that was empty, and none of them where another is written', () => {
    assert.deepEqual(changesOf([], ['Milk']), { from: [null], gone: [] })
    assert.deepEqual(changesOf(['Milk'], ['Screws']), { from: [null], gone: [0] })
  })
})
