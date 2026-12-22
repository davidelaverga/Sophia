import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { askedOf, AS_PRESS, FORK, initialsOf, MOST_WAYS, ON_CARD, parts, waysOf } from './thing-view.ts'

const said = (text: string) => ({ sentence: [{ text }] })

describe('what is drawn on a thing', () => {
  it('forks into each way, and its line arrives level with it', () => {
    const { ways, h, more } = waysOf(['Send it by itself', 'Wait for the old admin'])
    assert.equal(h, 2 * ON_CARD.row + ON_CARD.between)
    assert.equal(more, 0)
    assert.deepEqual(
      ways.map((w) => w.d.split(' ').slice(-2)),
      [
        [String(FORK), String(ON_CARD.row / 2)],
        [String(FORK), String(ON_CARD.row * 1.5 + ON_CARD.between)],
      ],
    )
    assert.ok(
      ways.every((w) => w.d.startsWith(`M5 ${String(h / 2)}H`)),
      'all part from one place',
    )
  })

  it('says how many more there are than it draws, and draws all as presses', () => {
    const labels = ['a', 'b', 'c', 'd', 'e']
    assert.equal(waysOf(labels).ways.length, MOST_WAYS)
    assert.equal(waysOf(labels).more, 2)
    assert.equal(waysOf(labels, AS_PRESS, labels.length).more, 0)
    assert.deepEqual(waysOf([]), { ways: [], h: 0, more: 0 })
  })

  it('puts choices at the ends of a line only when each is said whole on one', () => {
    assert.equal(parts(['Yes', 'No']), true)
    assert.equal(parts(['Only one']), false)
    assert.equal(parts(['Yes', 'x'.repeat(49)]), false)
    assert.equal(parts(['a', 'b', 'c', 'd', 'e', 'f']), false)
  })

  it('tells what a tool would do from what it would run, and never cuts a command', () => {
    assert.deepEqual(askedOf('Run a shell command: pnpm test'), { does: 'Run a shell command', runs: 'pnpm test' })
    assert.deepEqual(askedOf('curl https://a.test'), { does: null, runs: 'curl https://a.test' })
    const long = `${'x'.repeat(60)}: y`
    assert.deepEqual(askedOf(long), { does: null, runs: long })
  })

  it('takes initials from the name a sentence begins with, and none where it begins with none', () => {
    assert.equal(initialsOf(said('Ana Ruiz is in the lobby')), 'AR')
    assert.equal(initialsOf(said('Marco mentioned you.')), 'M')
    assert.equal(initialsOf(said('Élodie is in the lobby')), 'É')
    assert.equal(initialsOf(said('someone is in the lobby')), null)
    assert.equal(initialsOf(said('')), null)
  })
})
