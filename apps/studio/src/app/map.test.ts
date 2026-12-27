// The map is part of the pilot: `?next=off`, or a browser that never asked for the pilot, has today's Studio whole. A place
// that looked only at the build's map flag kept the new sections without the room behind them (Codex P1 on #680).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../', import.meta.url))
/** Drawn only where the pilot's own mount is (SignedIn's NextHomeMount), which asks whether it is on. */
const INSIDE_THE_PILOT = /^next[\\/]/

const asks = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !/\.(test|d)\.tsx?$/.test(path) && !INSIDE_THE_PILOT.test(path))
  .flatMap((path) =>
    readFileSync(join(SRC, path), 'utf8')
      .split('\n')
      .filter((line) => /\bVITE_SOPHIA_MAP === '1'/.test(line))
      .map((line) => ({ path: path.replaceAll('\\', '/'), line: line.trim() })),
  )

describe('the map’s flag is never asked alone', () => {
  it('every place that asks for it asks whether this person has the pilot on', () => {
    assert.ok(asks.length >= 6, `found ${String(asks.length)} places`)
    assert.deepEqual(
      asks.filter(({ line }) => !/\bNEXT\b/.test(line)),
      [],
    )
  })
})
