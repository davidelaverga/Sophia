import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

// The carry package (docs/plans/carry-package-served.md) uses only served writes, each note its own carry and
// take-back, so Personal offers it without the vision flag. Read from the source: the space no longer reads the flag,
// and hands the package its writes.
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')

describe('the carry package, served', () => {
  it('is offered without the vision flag', () => {
    const space = read('./PersonalSpace.tsx')
    assert.doesNotMatch(space, /\bVISION\b/)
    assert.match(space, /pack=\{\{\s*carry: props\.writes\.carry,\s*takeBack: props\.writes\.takeBack,/)
  })

  it('uses the served writes only', () => {
    const api = read('../../api/personal.ts')
    assert.match(api, /\/api\/v1\/personal\/notes\/\$\{[^}]+\}\/carry/)
    assert.match(api, /\/api\/v1\/personal\/releases\/\$\{[^}]+\}\/take-back/)
  })
})
