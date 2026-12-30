// The parts that come later than the signed-in app bring no sheet of their own that isn't there already, in its order (project-styles.ts).
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const SRC = new URL('../', import.meta.url)
const IMPORT = /(?:^|\n)[ \t]*(?:import|export)\s+(?!type\b)(?:([^'";]*?)from\s*)?['"]([^'"]+)['"]/g
/** Every name in it is only a type: nothing of that module is brought. */
const ONLY_TYPES = /^\{\s*(?:type\s+\w+(?:\s+as\s+\w+)?\s*,?\s*)+\}\s*$/

/** The sheets a module brings by its static imports, in the order they are applied. */
function sheetsOf(entry: string): string[] {
  const seen = new Set<string>()
  const sheets: string[] = []
  const go = (at: URL) => {
    if (seen.has(at.href) || !existsSync(at)) return
    seen.add(at.href)
    if (at.pathname.endsWith('.css')) sheets.push(at.href.slice(SRC.href.length))
    if (!/\.tsx?$/.test(at.pathname)) return
    for (const [, names, from = ''] of readFileSync(at, 'utf8').matchAll(IMPORT))
      if (from.startsWith('.') && !ONLY_TYPES.test(names ?? '')) go(new URL(from.split('?')[0] ?? '', at))
  }
  go(new URL(entry, SRC))
  return sheets
}

describe('the sheets of what comes later than Home', () => {
  const here = sheetsOf('app/SignedIn.tsx')
  for (const part of ['features/studio/ProjectShell.tsx', 'features/resources/ProjectResources.tsx'])
    it(`${part} brings none that isn’t there, in another order`, () => {
      const its = sheetsOf(part)
      assert.ok(its.length > 1, 'it has sheets to look for')
      assert.deepEqual(
        its.filter((sheet) => !here.includes(sheet)),
        [],
      )
    })

  it('the cards’ are Home’s own already', () => {
    const home = sheetsOf('next/home/NextHomeMount.tsx')
    assert.deepEqual(
      sheetsOf('next/surface/SurfaceHost.tsx').filter((sheet) => !home.includes(sheet)),
      [],
    )
  })
})
