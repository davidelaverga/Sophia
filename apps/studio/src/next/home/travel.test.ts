import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { found, LAND_MS, TRAVEL } from './travel.ts'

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
