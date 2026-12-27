import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { comesFor, cameFor, asksForNotes, settles, takeNotesAsked, takeSettled } from './came.ts'
import { goesWithAccount, ownedBy, wordsOnlyOf } from './own-things.ts'

describe('what the page keeps of whoever is in', () => {
  it('goes as another comes, or nobody is in, and not before', () => {
    let gone = 0
    goesWithAccount(() => (gone += 1))
    ownedBy(null)
    ownedBy('ana')
    ownedBy('ana')
    assert.equal(gone, 0, 'whoever comes in finds nobody’s')
    ownedBy('bea')
    assert.equal(gone, 1, 'in place, with nobody signed out between them')
    ownedBy(null)
    ownedBy('ana')
    assert.equal(gone, 2)
  })
  it('has what someone came from their Home for, what they settled there, and their notes asked for', () => {
    ownedBy('ana')
    settles({ id: 'p1', words: 'Agreed: “Open on Saturdays”', done: 'Accepted' })
    comesFor({ projectId: 'p', lines: [] })
    asksForNotes()
    ownedBy(null)
    ownedBy('bea')
    assert.deepEqual([takeSettled(), cameFor('p'), takeNotesAsked()], [[], null, false])
  })
  it('leaves on the device the words of whoever is in, and of nobody once they are out', () => {
    const kept = new Map([
      ['sophia.next.studio.pins.v1.ana.p.s', '[]'],
      ['sophia.next.studio.pins.v1.bea.p.s', '[]'],
      ['sophia.home.met.v1.ana', '[]'],
      ['sophia.home.desk.v1.ana', '{}'],
    ])
    const store = {
      get length() {
        return kept.size
      },
      key: (i: number) => [...kept.keys()][i] ?? null,
      removeItem: (key: string) => void kept.delete(key),
    }
    wordsOnlyOf('ana', store)
    assert.deepEqual(
      [...kept.keys()],
      ['sophia.next.studio.pins.v1.ana.p.s', 'sophia.home.met.v1.ana', 'sophia.home.desk.v1.ana'],
    )
    wordsOnlyOf(null, store)
    assert.deepEqual([...kept.keys()], ['sophia.home.desk.v1.ana'], 'where one’s pieces stand says nothing of anyone')
  })
})
