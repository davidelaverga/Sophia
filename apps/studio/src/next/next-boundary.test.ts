// The import rules of the Violet pilot (03_ARCHITECTURE section 4), in the style of the Studio's own
// features/conversations/browser-imports.test.ts: what src/next may reach, and that nothing outside reaches it but the
// mount points. zod and @json-render/* are held by surface/boundary.test.ts.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, normalize, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { importsOf } from './surface/boundary.test.ts'

const SRC = fileURLToPath(new URL('../', import.meta.url))
const NEXT = join(SRC, 'next')

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(path) : [path]
  })

const isCode = (path: string) => /\.(ts|tsx)$/.test(path)
const isTest = (path: string) => /\.test\.tsx?$/.test(path)
const isStory = (path: string) => path.endsWith('.stories.tsx')
const under = (path: string) => relative(SRC, path).replaceAll('\\', '/')

/**
 * Feature modules the pilot may import: the ones the binding map names (docs/coordination/VIOLET-PILOT/BINDING_MAP.md),
 * and `personal/once.ts`, `personal/write-words.ts` and `personal/characters.ts`, the private send's own idempotency, failure words and count, which the
 * map does not list yet (VP-06 attempt 2 asks for them to be added). Pure modules and hooks only: no presentation
 * component but the ones section 4 lets the pilot embed whole, and no feature stylesheet.
 */
const FEATURES = new Set([
  'features/personal/lock.ts',
  'features/personal/places-view.ts',
  'features/personal/draft.ts',
  'features/personal/once.ts',
  'features/personal/write-words.ts',
  'features/personal/characters.ts',
  'features/personal/needs-you.ts',
  // The one gate today's Home uses to serve needs (NEEDS_SHOWN), so the pilot reads needs exactly where Home does.
  'features/personal/useNeeds.ts',
  'features/personal/dictation.ts',
  'features/studio/project-door.ts',
  'features/studio/useProjectFeed.ts',
  'features/studio/feed-loop.ts',
  'features/conversation/room-draft.ts',
  'features/conversation/useRoomChatSend.ts',
  'features/conversation/useTypedDelivery.ts',
  'features/conversation/pending-message.ts',
  'features/light/SophiaLight.tsx',
  'features/light/engine.ts',
  // Sophia herself, one in all of the app.
  'features/light/her/feels.ts',
  'features/light/her/orb.ts',
  'features/light/her/presence.ts',
  // What happens to her in all of the app, and what the page still has to read (docs/plans/one-sophia.md).
  'features/light/her/now.ts',
  'features/light/her/reads.ts',
  'features/explore/useNativeInteractive.ts',
  'features/explore/fixed-preview-frame.ts',
  'features/explore/preview-address.ts',
  'features/explore/preview-frame-proof.ts',
  'features/explore/useManagedPreviewFeedback.ts',
  'features/explore/preview-feedback-tab.ts',
  'features/explore/native-approval-intent.ts',
  // A decision answered on Home goes by the Work view's own rules and reads the same board (home/decision-view.ts).
  'features/work/planning/answers.ts',
  'features/work/planning/answer-said.ts',
  'features/work/planning/plan.ts',
  'features/work/planning/board-view.ts',
  'features/work/planning/project-board.ts',
  // The project's model under Home's cards (docs/plans/project-map.md): its own chunk, and only with VITE_SOPHIA_MAP.
  'features/home/HomeBoard.tsx',
  // The way in ends on that board, so it stands with its own pieces and moves as they do (docs/plans/one-moment.md).
  'features/home/Person.tsx',
  'features/home/Marks.tsx',
  'features/home/moves.ts',
  // What stands beside the way in is one of those pieces, by itself (docs/plans/old-look.md).
  'features/home/pieces.ts',
  // What Home says that the records already had (docs/plans/what-sophia-knows.md): read and worded as today's Studio does.
  'features/home/briefs.ts',
  'features/home/given.ts',
  // What a notice comes out of is one with the foot of a project (room-look/rise.ts).
  'features/voice/ledge.ts',
  'features/voice/ledge-parts.ts',
  'features/access/pending-invitations.ts',
  'features/access/pending-read.ts',
  'features/access/welcome.ts',
  'features/mission/mission-view.ts',
  'features/map/day.ts',
  // What Sophia speaks of in a project, and where it stands there (docs/plans/sophia-in-projects.md): what is told between her and the sections, the
  // pieces as the map reads them from the records, and what is found and held up of them. She leaves her place by her own light's rules.
  'features/map/hers.ts',
  'features/map/map-model.ts',
  'features/map/find.ts',
  'features/map/held-up.ts',
  'features/light/her/out.ts',
  'features/figure/studio.ts',
  // One's own figure on Home talks with one's own voice (docs/plans/figure-at-home.md).
  'features/figure/attending.ts',
  'features/voice/room-view.ts',
  'features/personal/online.ts',
  // What is written on Home goes with the space it was written in: an erasure is heard of where the space is read.
  'features/personal/usePersonal.ts',
  // The person's own space face to face (docs/plans/personal-face-to-face.md): the rows are the conversation's own, with all they
  // say and offer, and what it finds; the pilot only has them somewhere else on the page.
  'features/personal/Conversation.tsx',
  'features/personal/conversation-view.ts',
  'features/personal/Find.tsx',
  // What is written in the middle of a talk aloud is said in it (next/self/director.ts).
  'features/personal/face/in-talk.ts',
  'features/personal/face/making.ts',
  // What she answered on Home was read there: it isn't told as news from then on.
  'features/personal/face/answered.ts',
  'features/personal/face/now.ts',
  'features/personal/face/from-home.ts',
  'features/personal/face/self-props.ts',
  'features/personal/face/tells.ts',
  'features/personal/face/told.ts',
])

/** Section 4: the Studio's own layers the pilot may read, besides features (above) and its own folder. */
const OTHER_LAYERS = ['api/', 'projectors/', 'app/']
/** The app files that may be embedded whole. */
const EMBED = new Set([
  'app/Mark.tsx',
  // The places one can go to, the same in every bar (docs/plans/navigation.md).
  'app/PlacesNav.tsx',
  'app/Toast.tsx',
  'app/Sheet.tsx',
  // Home has the palette and the index of keys that every other place has.
  'app/CommandsHost.tsx',
  // The way in asks of Auth what the Studio's own sign-in does, by the same presses.
  'app/ProviderButtons.tsx',
  'app/PasskeySignIn.tsx',
])

/** Where a relative import from `from` lands, as a path under src without its leading dots. */
const resolved = (from: string, spec: string) => under(normalize(join(from, '..', spec)))

const pilotSources = () =>
  filesUnder(NEXT)
    .filter((p) => isCode(p) && !isTest(p) && !isStory(p))
    .map((path) => ({ path, imports: importsOf(readFileSync(path, 'utf8')) }))

describe('what the pilot imports (03 section 4)', () => {
  it('finds the pilot’s sources', () => {
    const all = pilotSources()
    assert.ok(all.length > 20)
    assert.ok(all.some((s) => under(s.path) === 'next/home/NextHomeMount.tsx'))
  })

  it('reaches only api, projectors, app, the packages it may use, its own folder and the listed feature modules', () => {
    const outside: string[] = []
    for (const source of pilotSources()) {
      for (const spec of source.imports) {
        if (!spec.startsWith('.')) continue // packages: the dependency list is the lockfile's
        const target = resolved(source.path, spec)
        const ok =
          target.startsWith('next/') || OTHER_LAYERS.some((layer) => target.startsWith(layer)) || FEATURES.has(target)
        if (!ok) outside.push(`${under(source.path)} -> ${target}`)
      }
    }
    assert.deepEqual(outside, [])
  })

  it('imports no feature stylesheet and no presentation component of the Studio, but the ones it may embed whole', () => {
    const own: string[] = []
    for (const source of pilotSources()) {
      for (const spec of source.imports) {
        if (!spec.startsWith('.')) continue
        const target = resolved(source.path, spec)
        if (target.startsWith('features/') && target.endsWith('.css')) own.push(`${under(source.path)} -> ${target}`)
        if (target.startsWith('app/') && target.endsWith('.tsx') && !EMBED.has(target))
          own.push(`${under(source.path)} -> ${target}`)
        if (target.startsWith('features/') && target.endsWith('.tsx') && !FEATURES.has(target))
          own.push(`${under(source.path)} -> ${target}`)
      }
    }
    assert.deepEqual(own, [])
  })

  it('never reaches a fixture, and names no one of the team', () => {
    const own: string[] = []
    for (const source of pilotSources()) {
      const text = readFileSync(source.path, 'utf8')
      if (source.imports.some((spec) => spec.includes('/fixtures/')))
        own.push(`${under(source.path)} imports a fixture`)
      if (/\b(Luis|Davide)\b/.test(text)) own.push(`${under(source.path)} names a person`)
    }
    assert.deepEqual(own, [])
  })
})

describe('what reaches the pilot', () => {
  const MOUNT_POINTS = new Set([
    'app/App.tsx',
    'app/SignedIn.tsx',
    'features/studio/ProjectShell.tsx',
    // The person's own space, face to face: read by itself, and only where the pilot is on.
    'features/personal/face/use-face.ts',
  ])

  it('is nothing outside src/next but the mount points’ own lazy imports', () => {
    const reaching: string[] = []
    for (const path of filesUnder(SRC)) {
      if (!isCode(path) || isTest(path) || path.startsWith(`${NEXT}/`) || path.startsWith(`${NEXT}\\`)) continue
      const from = under(path)
      for (const spec of importsOf(readFileSync(path, 'utf8'))) {
        if (!spec.startsWith('.')) continue
        if (resolved(path, spec).startsWith('next/') && !MOUNT_POINTS.has(from)) reaching.push(`${from} -> ${spec}`)
      }
    }
    assert.deepEqual(reaching, [])
  })

  it('is reached from the person’s own space only by a dynamic import, in a build that has the pilot', () => {
    const text = readFileSync(join(SRC, 'features/personal/face/use-face.ts'), 'utf8')
    assert.doesNotMatch(text, /^import[^;]*?from\s*['"][^'"]*\/next\//m)
    assert.match(text, /import\.meta\.env\.VITE_SOPHIA_MAP === '1' && NEXT\s*\? \(\) => import\(/)
  })

  it('is reached from SignedIn only by a dynamic import, never a static one', () => {
    const text = readFileSync(join(SRC, 'app/SignedIn.tsx'), 'utf8')
    const staticOnes = [...text.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm)].map(
      (m) => m[1] ?? '',
    )
    assert.deepEqual(
      staticOnes.filter((spec) => spec.includes('/next/')),
      [],
    )
    assert.match(text, /import\('\.\.\/next\/home\/NextHomeMount\.tsx'\)/)
  })

  it('has the pilot’s chunk guarded by the build’s own constant, so a build without the flag drops it', () => {
    const text = readFileSync(join(SRC, 'app/SignedIn.tsx'), 'utf8')
    assert.match(text, /import\.meta\.env\.VITE_SOPHIA_NEXT === '1'\s*\?\s*lazy\(/)
    // Every chunk of the pilot it asks for, not only the first: as many guards as imports, each import inside one.
    const guarded =
      text.match(/import\.meta\.env\.VITE_SOPHIA_NEXT === '1'\s*\?\s*lazy\(\(\) => import\('\.\.\/next\//g) ?? []
    const asked = text.match(/import\('\.\.\/next\//g) ?? []
    assert.ok(asked.length >= 2)
    assert.equal(guarded.length, asked.length)
  })

  it('is reached from the app’s root for its look and its way in: no static import, a chunk each, behind the build’s constant', () => {
    const text = readFileSync(join(SRC, 'app/App.tsx'), 'utf8')
    const staticOnes = [...text.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm)].map(
      (m) => m[1] ?? '',
    )
    assert.deepEqual(
      staticOnes.filter((spec) => spec.includes('/next/')),
      [],
    )
    const guarded =
      text.match(
        /import\.meta\.env\.VITE_SOPHIA_NEXT === '1'\s*\?\s*lazy(?:<[^(]+>)?\(\(\) =>\s*import\('\.\.\/next\//g,
      ) ?? []
    const asked = text.match(/import\('\.\.\/next\/[^']+'\)/g) ?? []
    // The sign-in page downloads the look and the way in, and nothing else of the pilot; a page beside it, what that stands on.
    assert.deepEqual(asked, [
      "import('../next/room-look/RoomLook.tsx')",
      "import('../next/way-in/WayIn.tsx')",
      "import('../next/way-in/Standing.tsx')",
      "import('../next/way-in/Paper.tsx')",
    ])
    assert.equal(guarded.length, asked.length)
  })

  it('is reached from ProjectShell the same way: no static import, and a chunk each, behind the build’s constant', () => {
    const text = readFileSync(join(SRC, 'features/studio/ProjectShell.tsx'), 'utf8')
    const staticOnes = [...text.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm)].map(
      (m) => m[1] ?? '',
    )
    assert.deepEqual(
      staticOnes.filter((spec) => spec.includes('/next/')),
      [],
    )
    const guarded =
      text.match(/import\.meta\.env\.VITE_SOPHIA_NEXT === '1'\s*\?\s*lazy\(\(\) =>\s*import\('\.\.\/\.\.\/next\//g) ??
      []
    const asked = text.match(/import\('\.\.\/\.\.\/next\/[^']+'\)/g) ?? []
    // The Studio's loop, and what she still says to one who comes from their own space.
    assert.deepEqual(asked, ["import('../../next/studio/NextStudioMount.tsx')", "import('../../next/room/InRoom.tsx')"])
    assert.equal(guarded.length, asked.length)
    assert.match(text, /\{InRoom && NEXT && !blocked && !shell\.background && \(/)
    // Drawn only where this person has the pilot on, and only by the shell the address names.
    assert.match(text, /if \(!NextStudio \|\| !NEXT \|\| background \|\| !routed\) return null/)
    // Told of a call as the shell itself means one: on its way in, live, reconnecting or rejoining, here or in
    // another project's room. The loop holds back what would end a call (its page load) on this word alone.
    assert.match(text, /inCall=\{callOn\(room, false\) \|\| room\.rejoining \|\| !!elsewhere\}/)
  })
})
