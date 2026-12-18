import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { at, FINCH, need, NOW, project } from './test-support.ts'
import {
  enterWords,
  entranceFor,
  isMenuKey,
  leadProjectId,
  MENU_LIMIT,
  menuLabel,
  movedTo,
} from './room-entrance-view.ts'

const OTHER = '00000000-0000-4000-8000-0000000000bb'
const THIRD = '00000000-0000-4000-8000-0000000000cc'
const finch = project()
const heron = project({ projectId: OTHER, title: 'Heron' })
const kestrel = project({ projectId: THIRD, title: 'Kestrel', room: { people: ['Mara'], sophia: true } })

describe('which room the entrance names', () => {
  it('is the leading card’s project', () => {
    const got = entranceFor([finch, heron, kestrel], OTHER)
    assert.equal(got?.main.title, 'Heron')
    assert.equal(got?.rule, 'lead')
    assert.deepEqual(
      got?.others.map((o) => o.title),
      ['Finch', 'Kestrel'],
    )
  })

  it('is the first project with a live room when the leading card has none', () => {
    const got = entranceFor([finch, heron, kestrel], null)
    assert.equal(got?.main.title, 'Kestrel')
    assert.equal(got?.rule, 'live')
  })

  it('is the first project listed when none has a live room, and the lead is ignored if it is not the person’s', () => {
    const got = entranceFor([finch, heron], 'not-theirs')
    assert.equal(got?.main.projectId, FINCH)
    assert.equal(got?.rule, 'first')
  })

  it('is none without projects, and has no menu with one', () => {
    assert.equal(entranceFor([], null), null)
    assert.deepEqual(entranceFor([finch], FINCH)?.others, [])
  })

  it('keeps the menu short', () => {
    const many = Array.from({ length: 12 }, (_, i) => project({ projectId: `p${String(i)}`, title: `P${String(i)}` }))
    assert.equal(entranceFor(many, 'p0')?.others.length, MENU_LIMIT)
  })

  it('says it in the pill’s words', () => {
    assert.equal(enterWords('Finch'), 'Enter the room · Finch')
    assert.match(menuLabel('Finch'), /Finch/)
  })
})

describe('moving in the menu', () => {
  it('wraps with the arrows and goes to the ends with Home and End', () => {
    assert.equal(movedTo('ArrowDown', 0, 3), 1)
    assert.equal(movedTo('ArrowDown', 2, 3), 0)
    assert.equal(movedTo('ArrowUp', 0, 3), 2)
    assert.equal(movedTo('Home', 2, 3), 0)
    assert.equal(movedTo('End', 0, 3), 2)
    assert.equal(movedTo('End', 0, 0), 0)
  })

  it('knows its keys', () => {
    assert.equal(isMenuKey('ArrowDown'), true)
    assert.equal(isMenuKey('Enter'), false)
  })
})

describe('the leading card’s project', () => {
  const decision = (id: string, projectId: string | null, minutes: number) =>
    need({
      id: `decision:${id}`,
      kind: 'decision',
      projectId,
      projectTitle: projectId === OTHER ? 'Heron' : 'Finch',
      expiresAt: at(minutes),
    })

  it('is the project of what leads Home', () => {
    const needs = [decision('a', FINCH, 600), decision('b', OTHER, 20)]
    assert.equal(leadProjectId(needs, [finch, heron], NOW), OTHER)
  })

  it('is null with nothing waiting', () => {
    assert.equal(leadProjectId([], [finch], NOW), null)
  })
})
