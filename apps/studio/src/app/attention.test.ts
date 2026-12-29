import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ATTENTION } from './attention.ts'

// The attention flag (app/attention.ts) shows what A15 and A34 serve, Home's needs and a project's Updates (and, on
// Home, what changed since you last looked), without the vision flag; nothing else. Read from the source: which files
// read it, and where.
const src = fileURLToPath(new URL('../', import.meta.url))
const read = (path: string) => readFileSync(`${src}${path}`, 'utf8')
/** The places a file reads the flag, its import aside. */
const uses = (path: string) =>
  read(path)
    .split('\n')
    .filter((line) => /\bATTENTION\b/.test(line) && !line.startsWith('import'))
    .map((line) => line.trim())
/** Every file the Studio builds from that imports the flag, tests aside. */
const readers = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return readers(path)
    const built = /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
    return built && /from '[./]*(app\/)?attention\.ts'/.test(readFileSync(path, 'utf8')) ? [relative(src, path)] : []
  })

describe('the attention flag (A15, A34)', () => {
  it('is off unless the build sets it', () => {
    assert.equal(ATTENTION, false)
  })

  it('is read only where Home’s needs, the Updates view and Home’s word of it are shown', () => {
    assert.deepEqual(readers(src).toSorted(), [
      'app/SignedIn.tsx',
      'features/map/use-all.ts',
      'features/map/use-digest.ts',
      'features/personal/useNeeds.ts',
      'features/personal/useSinceNews.ts',
      'features/studio/ProjectShell.tsx',
      'features/studio/ViewNav.tsx',
    ])
  })

  it('opens Home’s needs, by default beside the vision flag', () => {
    assert.deepEqual(uses('features/personal/useNeeds.ts'), ['export const NEEDS_SHOWN = VISION || ATTENTION'])
    assert.match(read('features/personal/useNeeds.ts'), /const \{ enabled = NEEDS_SHOWN, locked = false \} = options/)
  })

  it('reads what changed since you last looked for Home where Updates is shown, by default beside the vision flag', () => {
    assert.deepEqual(uses('features/personal/useSinceNews.ts'), ['const SINCE_SHOWN = VISION || ATTENTION'])
    const since = read('features/personal/useSinceNews.ts')
    assert.match(since, /\{ here, inCall, covered, theirs, enabled = SINCE_SHOWN \}: SinceOptions/)
    // And a call's project once the call ends, wherever the person is (SignedIn), under the same flags.
    assert.match(since, /useCallSeen\(identity: Account, call: string \| null, enabled = SINCE_SHOWN\)/)
    // And a project's own window as the person arrives in it, under the same flags (project-arrival-since.md).
    assert.match(since, /\{ drawn, inCall, atUpdates, welcomed, enabled = SINCE_SHOWN \}: ArrivalOptions/)
  })

  it('reads what changed for Updates on the project’s canvas, only while that section or Map is open, under the same flags', () => {
    assert.deepEqual(uses('features/map/use-digest.ts'), ['const serves = VISION || ATTENTION'])
    assert.match(read('features/map/use-digest.ts'), /enabled: shows && serves,/)
    assert.match(
      read('features/map/ProjectMap.tsx'),
      /const shows = !all && \(order === 'updates' \|\| order === 'map'\)/,
    )
    // And of all of the projects together, only while that is open.
    assert.deepEqual(uses('features/map/use-all.ts'), ['const SERVES = VISION || ATTENTION'])
    assert.match(read('features/map/use-all.ts'), /enabled: shows && SERVES,/)
  })

  it('opens the Updates view, in the nav, the commands and the address, and nothing else of the project', () => {
    assert.deepEqual(uses('features/studio/ViewNav.tsx'), [
      'const SHOWN = viewsShown(VISION, CONVERSATIONS, ATTENTION)',
    ])
    assert.deepEqual(uses('app/SignedIn.tsx'), [
      "view={id === route.projectId ? shownView(route.view, VISION, CONVERSATIONS, ATTENTION) : 'studio'}",
    ])
    assert.deepEqual(uses('features/studio/ProjectShell.tsx'), [
      'viewsShown(VISION, CONVERSATIONS, ATTENTION)',
      "if (view === 'updates' && (VISION || ATTENTION)) {",
    ])
  })

  it('keeps the meetings and their recaps (A12) under the vision flag', () => {
    assert.match(read('features/studio/ProjectShell.tsx'), /<UpdatesView \{\.\.\.\{[^}]*\}\} meetings=\{VISION\} \/>/)
    assert.doesNotMatch(read('features/updates/UpdatesView.tsx'), /\b(VISION|ATTENTION)\b/)
  })
})
