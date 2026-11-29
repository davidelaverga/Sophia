import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

// What was carried in from Personal (docs/plans/carried-in-served.md) is read from the served project list (each
// project's releases), so Knowledge shows it without the vision flag. Read from the source.
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')

describe('carried in from Personal, served', () => {
  it('shows in Knowledge without the vision flag', () => {
    const shell = read('../studio/ProjectShell.tsx')
    assert.match(shell, /carriedIn=\{<CarriedIn projectId=\{projectId\} identity=\{identity\}/)
    assert.doesNotMatch(shell, /carriedIn=\{VISION/)
  })

  it('reads the served project list only', () => {
    assert.match(read('./CarriedIn.tsx'), /queryFn: \(\{ signal \}\) => listProjects\(identity\.token, signal\)/)
    assert.match(read('../../api/personal.ts'), /'\/api\/v1\/projects'/)
  })
})
