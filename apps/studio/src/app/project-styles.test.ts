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

const classesOf = (text: string) => [...text.matchAll(/\.([a-z][\w-]*)/gi)].map(([, name = '']) => name)

/** A list of selectors, one by one: a comma within brackets is not between two of them. */
const listed = (text: string) => text.split(/,(?![^(]*\))/).map((one) => one.trim())
/** Each way a selector can be met: one for each of what `:is`, `:where` and `:has` list, the innermost first. */
function waysOf(selector: string): string[] {
  const inner = /:(?:is|where|has)\(([^()]*)\)/.exec(selector)
  if (!inner) return listed(selector)
  return listed(inner[1] ?? '').flatMap((one) => waysOf(selector.replace(inner[0], ` ${one}`)))
}
const headsOf = (css: string) =>
  [...css.matchAll(/([^{};]+)\{/g)]
    .map(([, head = '']) => head.trim())
    .filter((head) => !/^(?:@|from$|to$|\d)/.test(head))

// The pilot shares the room and its dock with today's app, and its sheets come with the parts of both, whether the pilot is on or not. What they say of a
// piece today's app has too is then said to today's app: a phone's dock lost its names so (voice/foot-more.css).
describe('the pilot’s own sheets, in today’s app', () => {
  /** The sheets today's app had before the pilot. Any other that comes with it is the pilot's, and is looked at. */
  const TODAYS = [
    'app/theme.css',
    'features/personal/personal.css',
    'features/artifacts/artifacts.css',
    'features/explore/managed-explore.css',
    'features/explore/native-interactive-work-question.css',
    'features/explore/native-brief-design.css',
    'features/explore/native-precision-review.css',
    'features/work/workspace-tasks.css',
    'features/connections/connections.css',
    'features/conversations/retained-b2.css',
    'features/conversations/conversations.css',
    'features/explore/native-finch-comparison.css',
    'features/resources/resources.css',
    'features/work/planning/plan.css',
    'features/work/planning/board.css',
  ]
  /** What only the pilot puts on the page: on its root, and on the room's stage. */
  const MARK = /\[data-(?:next-room|ledge|folds)(?=[\]=~])|\.room-stage\[data-(?:more|door|goes-on|pressed)(?=[\]=])/
  const read = (sheet: string) => readFileSync(new URL(sheet, SRC), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//g, '')

  const known = new Set(TODAYS.flatMap((sheet) => classesOf(read(sheet))))
  /** What of a sheet is said to today's app as well: some way to meet it needs nothing that is the pilot's alone. */
  const reaches = (css: string) =>
    headsOf(css).filter((head) =>
      waysOf(head.replaceAll(/:nth-[\w-]+\([^()]*\)/g, '').replaceAll(/:not\((?:[^()]|\([^()]*\))*\)/g, '')).some(
        (way) => !MARK.test(way) && classesOf(way).every((name) => known.has(name)),
      ),
    )
  const its = sheetsOf('app/SignedIn.tsx').filter((sheet) => !TODAYS.includes(sheet))

  it('are there to be looked at, and one that reaches it is told', () => {
    assert.ok(its.includes('features/voice/foot-more.css') && its.length > 4, its.join(' '))
    assert.ok(its.flatMap((sheet) => headsOf(read(sheet))).length > 100)
    assert.equal(reaches('.room-stage .dock.dock .leave { order: 8 }').length, 1)
    assert.equal(reaches('.room-stage .dock.dock :is(.dock-state, .dock-word) { display: none }').length, 1)
    assert.equal(reaches('.dock:not(.ledge, :has(.ledge)) > :is(.tip, .round:nth-of-type(2)) { opacity: 0 }').length, 1)
    assert.equal(reaches('.dock:has(.dock-under, .dock-word) { opacity: 0 }').length, 1)
    assert.equal(reaches('.room-stage:where([data-ledge]) .dock.dock .leave { order: 8 }').length, 0)
  })

  it('say nothing of what today’s app has, but where the pilot is on', () => {
    assert.deepEqual(
      its.flatMap((sheet) => reaches(read(sheet)).map((head) => `${sheet}: ${head}`)),
      [],
    )
  })
})
