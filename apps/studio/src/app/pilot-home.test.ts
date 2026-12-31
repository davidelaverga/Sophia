import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { isPilots, type Now } from './pilot-home.ts'

const HOME: Now = { place: 'home', inCall: false, lock: { locked: false }, sheet: false }

describe('the pilot’s Home, while it is the only part of it there is', () => {
  it('is Home, and no other place', () => {
    assert.equal(isPilots(HOME), true)
    assert.equal(isPilots({ ...HOME, place: 'personal' }), false)
    assert.equal(isPilots({ ...HOME, place: 'work' }), false)
  })

  it('leaves to today’s Home what only that one has: the way back to a call, the padlock, and today’s sheets', () => {
    assert.equal(isPilots({ ...HOME, inCall: true }), false)
    assert.equal(isPilots({ ...HOME, sheet: true }), false)
    assert.equal(isPilots({ ...HOME, lock: { locked: true, by: 'you' } }), false)
    assert.equal(isPilots({ ...HOME, lock: { locked: true, by: 'screen' } }), false)
  })

  it('is there while a tab that has just opened asks the others whether one shares a screen: nothing is said of that yet', () => {
    assert.equal(isPilots({ ...HOME, lock: { locked: true, by: 'asking' } }), true)
  })

  it('is asked for only where the build sets both flags, so that without them the bundler has nothing of it', () => {
    const page = readFileSync(new URL('./PilotHome.tsx', import.meta.url), 'utf8')
    const both =
      /import\.meta\.env\.VITE_SOPHIA_NEXT === '1' && import\.meta\.env\.VITE_SOPHIA_MAP === '1'\s*\? lazy\(\(\) => import\('\.\.\/next\//g
    assert.equal([...page.matchAll(both)].length, 2)
    assert.equal([...page.matchAll(/import\('\.\.\/next\//g)].length, 2)
    // Of its own modules only types, and nothing at all from the file that mounts it.
    assert.doesNotMatch(page, /^import (?!type\b)[^\n]*from '\.\.\/next\//m)
    assert.doesNotMatch(readFileSync(new URL('./SignedIn.tsx', import.meta.url), 'utf8'), /\/next\//)
  })
})
