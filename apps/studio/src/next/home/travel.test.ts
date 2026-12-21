import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { found, landing, LAND_MS, TRAVEL } from './travel.ts'

describe('waiting for the page a card opens', () => {
  it('has it at once when it is there', async () => {
    assert.equal(await found(() => 'page', LAND_MS), 'page')
  })

  it('has it as soon as it stands, within the time', async () => {
    let looks = 0
    const page = await found(() => {
      looks += 1
      return looks >= 3 ? 'page' : null
    }, LAND_MS)
    assert.equal(page, 'page')
    assert.equal(looks, 3)
  })

  it('goes on without it once the time is up: the journey is never held for good', async () => {
    let at = 0
    const page = await found(
      () => null,
      LAND_MS,
      () => {
        at += 200
        return at
      },
    )
    assert.equal(page, null)
    assert.ok(at <= LAND_MS + 600, 'it stopped looking')
  })

  it('names the journey with a valid CSS identifier', () => {
    assert.match(TRAVEL, /^[a-z][\w-]*$/)
  })
})

const main = (name: string, drawn: boolean) => ({ name, getClientRects: () => (drawn ? [{}] : []) })
const doc = (...mains: ReturnType<typeof main>[]) => ({ querySelectorAll: () => mains })

describe('the page a card lands on', () => {
  it('is the main that is drawn, not the first in the document (Codex P2 on #669)', () => {
    assert.equal(landing(doc(main('today’s Home, hidden', false), main('Personal', true)))?.name, 'Personal')
  })

  it('is none while nothing is drawn yet, or there is no main', () => {
    assert.equal(landing(doc(main('hidden', false))), null)
    assert.equal(landing(doc()), null)
  })

  it('asks only for mains that are not Home’s own', () => {
    let asked = ''
    landing({
      querySelectorAll: (selector: string) => {
        asked = selector
        return []
      },
    })
    assert.equal(asked, 'main:not([data-next])')
  })
})
