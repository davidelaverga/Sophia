import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { MissionContext, PendingInvitation } from '@sophia/contracts'
import type { Waits } from '../../features/home/given.ts'
import { among, acceptWithin, invitationOf, proposedIn, shortened } from './asked.ts'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const HOUR = 3_600_000
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString()
const invitation = (more: Partial<PendingInvitation> = {}): PendingInvitation => ({
  id: 'i1',
  projectId: 'p1',
  projectTitle: 'Brand refresh',
  inviter: 'noor@company.com',
  role: 'editor',
  expiresAt: at(6 * 24 + 5),
  ...more,
})

const proposal = (more: object = {}) => ({
  id: 'd1',
  revision: 2,
  kind: 'mission',
  statement: 'Say it in one page',
  stale: false,
  proposedBy: 'lucia',
  proposedByName: 'Lucía Ortega',
  supportingEntryIds: ['n1'],
  ...more,
})
const brief = (more: object = {}): MissionContext =>
  ({
    pending: [proposal()],
    entries: [{ id: 'n1', text: 'They asked for less' }],
    history: [],
    mission: { statement: 'Say all of it' },
    capabilities: { decide: { available: true, reason: null } },
    ...more,
  }) as unknown as MissionContext
const PROJECT = { projectId: 'p1', title: 'Spring launch' }

describe('an invitation that waits', () => {
  it('says who asks one in, to what, and for how long', () => {
    const { words, state, until, about } = invitationOf(invitation(), NOW)
    assert.equal(words, 'Noor invited you to “Brand refresh”')
    assert.equal(state?.words, 'Accept within 6 days')
    assert.equal(until, at(6 * 24 + 5))
    // The project isn't one of theirs yet.
    assert.equal(about, null)
    assert.equal(invitationOf(invitation({ inviter: null }), NOW).words, 'You’re invited to “Brand refresh”')
  })

  it('never says more time than there is', () => {
    assert.deepEqual(
      [50, 47, 24, 23.9, 1, 0.5].map((h) => acceptWithin(at(h), NOW)),
      [
        'Accept within 2 days',
        'Accept by tomorrow',
        'Accept by tomorrow',
        'Accept within 23 h',
        'Accept within 1 h',
        'Accept within the hour',
      ],
    )
  })
})

describe('what is proposed for a brief', () => {
  it('says what it is, whose, and is accepted where it stands', () => {
    const is = proposedIn(PROJECT, brief(), 'me')
    assert.equal(is?.waits.words, 'Proposed brief: “Say it in one page”')
    assert.equal(is?.waits.state?.words, 'Proposed by Lucía')
    assert.equal(is?.may, 'accept')
    const own = proposedIn(PROJECT, brief({ pending: [proposal({ proposedBy: 'me' })] }), 'me')
    assert.equal(own?.waits.state?.words, 'Proposed by you')
  })

  it('is only for whoever may decide it', () => {
    assert.equal(
      proposedIn(PROJECT, brief({ capabilities: { decide: { available: false, reason: null } } }), 'me'),
      null,
    )
    assert.equal(proposedIn(PROJECT, brief({ pending: [] }), 'me'), null)
    assert.equal(proposedIn(PROJECT, undefined, 'me'), null)
  })

  it('is read in the brief first where the brief itself asks for that', () => {
    const stale = proposedIn(PROJECT, brief({ pending: [proposal({ stale: true })] }), 'me')
    assert.equal(stale?.may, 'stale')
    const room = brief({ entries: [{ id: 'n1', roomOrigin: { contributionId: 'c1' } }] })
    assert.equal(proposedIn(PROJECT, room, 'me')?.may, 'sources')
  })

  it('says what it takes the place of and what it is based on, so it is answered there', () => {
    const facts = (more: object) => proposedIn(PROJECT, brief({ pending: [proposal(more)] }), 'me')?.facts
    const rests = 'Rests on a note: “They asked for less”'
    assert.deepEqual(facts({}), ['It replaces: “Say all of it”', rests])
    assert.deepEqual(facts({ stale: true }), ['The brief says now: “Say all of it”', rests])
    // A limit is beside the brief, and takes the place of nothing.
    assert.deepEqual(facts({ kind: 'constraint', supportingEntryIds: [] }), [])
  })

  it('has the newest, and says there are others', () => {
    const is = proposedIn(PROJECT, brief({ pending: [proposal({ id: 'd0' }), proposal()] }), 'me')
    assert.equal(is?.proposal.id, 'd1')
    assert.equal(is?.waits.state?.words, 'Proposed by Lucía, 1 of 2')
  })

  it('is cut at a word where it is long', () => {
    assert.equal(shortened('One two three four', 12), 'One two…')
    assert.equal(shortened('  One \n two ', 12), 'One two')
  })
})

const waits = (id: string, until: string | null, state: Waits['state'] = null) => ({ id, until, state }) as Waits
describe('where they stand among the rest', () => {
  it('is after what runs out and whoever waits now, and before what only waits to be read', () => {
    const all = [
      waits('decision', at(1)),
      waits('guest', null, { tone: 'wait', words: 'Waiting 2 min' }),
      waits('reply', null),
    ]
    assert.deepEqual(
      among(all, [waits('asked', null)]).map(({ id }) => id),
      ['decision', 'guest', 'asked', 'reply'],
    )
    assert.deepEqual(
      among([waits('reply', null)], [waits('asked', null)]).map(({ id }) => id),
      ['asked', 'reply'],
    )
  })
})
