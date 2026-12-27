// zod may be imported only by surface/catalog.ts, and @json-render/* only under surface/ (architecture 03 section 6).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const NEXT = new URL('../', import.meta.url)
const IMPORT =
  /(?:^|[\s;])(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|[\s;])import\s*['"]([^'"]+)['"]|\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/g

/** Every module a source text imports, statically, by side effect, dynamically or by require. */
export const importsOf = (source: string): string[] =>
  [...source.matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? m[3] ?? '')

const sources = () =>
  readdirSync(NEXT, { recursive: true, encoding: 'utf8' })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => /\.(ts|tsx)$/.test(path))
    .map((path) => ({ path, imports: importsOf(readFileSync(new URL(path, NEXT), 'utf8')) }))

const isZod = (spec: string) => spec === 'zod' || spec.startsWith('zod/')
const isJsonRender = (spec: string) => spec.startsWith('@json-render/')

describe('the import boundary of the surface', () => {
  it('reads imports of every form (so the scan below can fail)', () => {
    const kw = ['im', 'port'].join('')
    const text = [
      `${kw} { z } from 'zod'`,
      `${kw} {\n  a,\n} from "zod/v4"`,
      `${kw} type { Spec } from '@json-render/core'`,
      `${['ex', 'port'].join('')} { x } from '@json-render/react'`,
      `${kw} '@json-render/react/schema'`,
      `const m = await ${kw}('zod')`,
      `const r = ${['re', 'quire'].join('')}('@json-render/core')`,
    ].join('\n')
    assert.deepEqual(importsOf(text), [
      'zod',
      'zod/v4',
      '@json-render/core',
      '@json-render/react',
      '@json-render/react/schema',
      'zod',
      '@json-render/core',
    ])
    assert.deepEqual(importsOf("const s = 'zod'; // from 'zod'"), [])
  })

  it('finds the sources it is to scan, and catalog.ts imports zod', () => {
    const all = sources()
    assert.ok(all.length > 10)
    assert.ok(all.some((s) => s.path === 'surface/catalog.ts' && s.imports.some(isZod)))
    assert.ok(all.some((s) => s.path.startsWith('surface/') && s.imports.some(isJsonRender)))
  })

  it('imports zod nowhere but surface/catalog.ts, and where it is told to write no code', () => {
    const own = sources()
      .filter((s) => s.imports.some(isZod))
      .map((s) => s.path)
    assert.deepEqual(own.toSorted(), ['surface/catalog.ts', 'surface/no-eval.ts'])
  })

  it('imports @json-render/* nowhere outside surface/', () => {
    const own = sources()
      .filter((s) => s.imports.some(isJsonRender) && !s.path.startsWith('surface/'))
      .map((s) => s.path)
    assert.deepEqual(own, [])
  })
})
