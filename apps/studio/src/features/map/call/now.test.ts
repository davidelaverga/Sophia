import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DiscussionEntry } from '@sophia/contracts'
import { callsFor, facesNow, lineOf, momentOf, names } from './now.ts'
import type { RoomParticipant } from '../../voice/room-view.ts'

const person = (identity: string, more: Partial<RoomParticipant> = {}): RoomParticipant => ({
  identity,
  name: identity,
  speaking: false,
  micOn: true,
  cameraOn: false,
  screenOn: false,
  local: false,
  standing: 'editor',
  ...more,
})
const MARA = person('mara', { local: true })
const ALL = [MARA, person('marco'), person('noor'), person('ana.ruiz')]

describe('what the foot says of the call', () => {
  it('says who is heard before anything else, and this person last of them', () => {
    assert.equal(lineOf(ALL, ['marco'], false, null).says, 'Marco is speaking')
    assert.equal(lineOf(ALL, ['mara'], false, null).says, 'You’re speaking')
    assert.equal(lineOf(ALL, ['mara', 'noor'], false, null).says, '2 are speaking')
    assert.equal(lineOf(ALL, ['mara', 'noor', 'marco'], false, null).says, '3 are speaking')
    assert.equal(lineOf(ALL, ['marco'], true, null).says, 'Sophia is speaking')
  })
  it('then who asks for a turn, then who came or went, then how many there are', () => {
    const asks = ALL.map((p) => (p.identity === 'noor' ? { ...p, handRaised: true } : p))
    const left = { is: 'left', id: 'x', name: 'Diego Paz' } as const
    assert.equal(lineOf(asks, [], false, left).says, 'Noor has a hand up')
    assert.equal(lineOf(ALL, [], false, left).says, 'Diego left')
    assert.equal(lineOf(ALL, [], false, null).says, '4 in the room')
    assert.equal(lineOf([MARA], [], false, null).says, 'Only you here')
  })
  it('does not tell this person of their own hand', () => {
    assert.equal(lineOf([{ ...MARA, handRaised: true }, person('marco')], [], false, null).says, '2 in the room')
  })
})

describe('what was a moment ago', () => {
  const shares = ALL.map((p) => (p.identity === 'marco' ? { ...p, screenOn: true } : p))
  it('tells who came, who left and who stopped sharing', () => {
    assert.equal(momentOf(ALL.slice(0, 2), ALL.slice(0, 3))?.is, 'came')
    assert.equal(momentOf(ALL, ALL.slice(0, 3))?.id, 'ana.ruiz')
    assert.deepEqual(momentOf(shares, ALL), { is: 'stopped', id: 'marco', name: 'marco' })
    assert.equal(
      momentOf(
        shares,
        shares.filter((p) => p.identity !== 'marco'),
      )?.is,
      'left',
    )
  })
  it('tells nothing of what is so already, nor of a whole room that is joined or left', () => {
    assert.equal(momentOf(ALL, shares), null)
    assert.equal(momentOf([], ALL), null)
    assert.equal(momentOf(ALL, []), null)
  })
})

describe('whose places are kept', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  it('keeps who is there where they are while others come', () => {
    assert.deepEqual(facesNow(['a', 'b'], ['b', 'a', 'c'], new Map(), 3), ['a', 'b', 'c'])
  })
  it('gives who is heard the place of who has been quiet for longest', () => {
    const spoke = new Map([
      ['a', 1],
      ['c', 3],
      ['e', 4],
    ])
    assert.deepEqual(facesNow(['a', 'b', 'c'], ids, spoke, 3), ['a', 'e', 'c'])
  })
  it('never takes the place of who always has one, and gives them one at once', () => {
    assert.deepEqual(
      facesNow(
        ['a', 'b', 'c'],
        ids,
        new Map([
          ['b', 1],
          ['c', 2],
          ['e', 9],
        ]),
        3,
        ['a'],
      ),
      ['a', 'e', 'c'],
    )
    assert.deepEqual(
      facesNow(
        ['b', 'c', 'd'],
        ids,
        new Map([
          ['b', 1],
          ['c', 2],
        ]),
        3,
        ['a'],
      ),
      ['b', 'c', 'a'],
    )
  })
  it('lets go of who left', () => {
    assert.deepEqual(facesNow(['a', 'b', 'c'], ['a', 'c', 'd'], new Map(), 3), ['a', 'c', 'd'])
  })
})

const wrote = (id: string, at: number, mentions: string[], actorId = 'marco'): DiscussionEntry => ({
  id,
  actorId,
  intent: 'discuss',
  origin: 'composer',
  text: 'Can you look at this?',
  sourceId: id,
  sha256: '',
  createdAt: new Date(at).toISOString(),
  mentions,
})

describe('who asks for this person', () => {
  it('is told by a message of this call that names them, by someone else', () => {
    const all = [wrote('1', 5, ['mara']), wrote('2', 20, ['noor']), wrote('3', 30, ['mara'], 'mara')]
    assert.equal(callsFor(MARA, 0, all, [])?.id, '1')
    assert.equal(callsFor(MARA, 10, all, []), null)
    assert.equal(callsFor(undefined, 0, all, []), null)
  })
  it('is told by their name said aloud, as a word of its own', () => {
    assert.ok(names('Mára, what do you think?', 'Mara'))
    assert.ok(!names('We ran a marathon', 'Mara'))
    const said = {
      id: 'c',
      exchangeId: 'x',
      speaker: 'member',
      actorId: 'marco',
      parts: [{ sequence: 1, text: 'And Mara?' }],
      state: 'final',
      end: 1,
      at: 1,
    } as const
    assert.deepEqual(callsFor(MARA, 0, [], [said]), { id: 'c', by: 'marco', text: 'And Mara?' })
    assert.equal(callsFor(MARA, 0, [], [{ ...said, actorId: 'mara' }]), null)
  })
})
