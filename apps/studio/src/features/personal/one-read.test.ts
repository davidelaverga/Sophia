// A person's space is read in one place (usePersonal.ts), under the one key the padlock and an erasure let go
// (forgetPersonalReads, readAfresh). A second read under a key of its own outlived both: Home showed notes that had been
// deleted (Codex P1 on #680). So whoever shows a line of the space takes it from there, and nobody else asks the API for it.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import * as personal from '../../api/personal.ts'

const SRC = fileURLToPath(new URL('../../', import.meta.url))
const THE_PLACE = 'features/personal/usePersonal.ts'
/** What reads the space itself: its conversation and its notes. */
const READS = [
  'getPersonalSpace',
  'readPersonalSpace',
  'getPersonalTurns',
  'getEarlierPersonalTurns',
  'readControlledWindow',
] as const

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(join(SRC, path), 'utf8') }))
const readers = sources
  .filter(({ path }) => !path.startsWith('api/'))
  .filter(({ text }) => READS.some((read) => new RegExp(`\\b${read}\\b`).test(text)))
  .map(({ path }) => path)

describe('the person’s space has one read', () => {
  it('these are the API’s reads of it, by the names it gives them', () => {
    const served = new Set(Object.keys(personal))
    assert.deepEqual(
      READS.filter((read) => !served.has(read)),
      [],
    )
  })

  it('and only the hooks of the space ask for them', () => {
    assert.ok(sources.length > 500, `looked at ${String(sources.length)} files`)
    assert.deepEqual(readers, [THE_PLACE])
  })
})
