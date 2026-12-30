// The Violet tokens' generated files are current (scripts/violet-tokens.mjs --check), and the check does fail when
// the tokens move without a regeneration: a check that cannot fail would say nothing.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const here = fileURLToPath(new URL('.', import.meta.url))
const script = fileURLToPath(new URL('../../../scripts/violet-tokens.mjs', import.meta.url))
const source = join(here, 'sophia-violet.tokens.json')

const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('the committed violet.css and tokens.ts match a fresh generation', () => {
  const { status, stderr } = run('--check')
  assert.equal(status, 0, stderr)
})

test('every generated property is scoped under [data-next], or the root wearing the room look, with the --vn- prefix', () => {
  const css = readFileSync(join(here, 'violet.css'), 'utf8')
  const lines = css.split('\n').filter((line) => line.trim().startsWith('--'))
  assert.ok(lines.length > 40)
  assert.ok(lines.every((line) => line.trim().startsWith('--vn-')))
  assert.equal(css.split(':root[data-next-room],\n[data-next] {').length, 2)
  assert.equal(css.split('{').length, 2)
  assert.doesNotMatch(css, /\{[a-zA-Z.]+\}/, 'an alias was left unresolved')
})

test('a token that moves without a regeneration fails the check', () => {
  const dir = mkdtempSync(join(tmpdir(), 'violet-'))
  try {
    cpSync(here, dir, { recursive: true })
    const moved = join(dir, 'sophia-violet.tokens.json')
    writeFileSync(moved, readFileSync(source, 'utf8').replace('#f3f0f9', '#f3f0fa'))
    const { status, stderr } = run('--tokens', moved, '--out', dir, '--check')
    assert.equal(status, 1)
    assert.match(stderr, /Out of date/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
