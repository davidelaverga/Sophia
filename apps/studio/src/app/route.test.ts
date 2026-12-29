import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ALL_VIEWS,
  allAt,
  buildReviewPath,
  exploreResultPath,
  HOME,
  joinStands,
  opensJoinPage,
  parseRoute,
  pathIsFor,
  PLACES,
  routePath,
  shownView,
  VIEWS,
  viewsShown,
} from './route.ts'
import { NATIVE_RESOURCES } from './native-resources.ts'

/** Every view but the map, a prototype that only its own flag shows (app/map.ts). */
const SERVED = VIEWS.filter((v) => v !== 'map')
const P = '6f1f3a52-4b8e-4c62-9d7e-0a1b2c3d4e5f'
const project = (view: string) => ({ projectId: P, view, place: 'work' })

describe('route', () => {
  it('round-trips every view of a project, and every place outside one', () => {
    for (const view of VIEWS) assert.deepEqual(parseRoute(routePath({ projectId: P, view })), project(view))
    for (const place of PLACES) assert.deepEqual(parseRoute(routePath({ ...HOME, place })), { ...HOME, place })
    assert.equal(routePath(HOME), '/')
    assert.equal(routePath({ ...HOME, place: 'personal' }), '/personal')
  })

  it('keeps links shared before S1-04 and tolerates case and a trailing slash', () => {
    assert.deepEqual(parseRoute(`/projects/${P}`), project('studio'))
    assert.deepEqual(parseRoute(`/p/${P.toUpperCase()}/work/`), project('work'))
    assert.deepEqual(parseRoute('/work/'), { ...HOME, place: 'work' })
    // What is seen of all of them has an address of its own, by the name its section has; any other is nowhere.
    assert.equal(allAt('/work/tasks'), 'work')
    assert.equal(allAt('/work/knowledge/'), 'knowledge')
    assert.equal(allAt('/work/studio'), undefined)
    for (const all of ALL_VIEWS) assert.equal(allAt(routePath({ ...HOME, place: 'work', all })), all)
    assert.deepEqual(parseRoute('/work/studio'), HOME)
  })

  it('round-trips exact review links outside the project shell and closes malformed review links', () => {
    const address = { projectId: P, sessionId: P, approvalId: P, returnId: P }
    const link = buildReviewPath(address)
    assert.deepEqual(parseRoute(link.toUpperCase() + '/'), { ...HOME, buildReview: address })
    assert.equal(routePath(parseRoute(link)), link)
    assert.equal(pathIsFor(link, P), false)
    assert.deepEqual(parseRoute('/build-review/missing-return'), { ...HOME, buildReview: null })
    const full = { ...address, transferId: '00000000-0000-4000-8000-000000000086' }
    const fullLink = buildReviewPath(full)
    assert.deepEqual(parseRoute(fullLink.toUpperCase() + '/'), { ...HOME, buildReview: full })
    assert.equal(routePath(parseRoute(fullLink)), fullLink)
    assert.deepEqual(parseRoute(link + '/transfers/missing'), { ...HOME, buildReview: null })
  })

  it('round-trips the exact Explore result and keeps the address project-scoped', () => {
    const sessionId = '00000000-0000-4000-8000-000000000075'
    const versionId = '00000000-0000-4000-8000-000000000076'
    const address = { projectId: P, sessionId, versionId }
    const link = exploreResultPath(address)
    assert.equal(link, `/p/${P}/studio/explore/${sessionId}/versions/${versionId}`)
    const parsed = parseRoute(link.toUpperCase() + '/')
    assert.deepEqual(parsed, { ...project('studio'), exploreResult: address })
    assert.equal(routePath(parsed), link)
    assert.equal(pathIsFor(link, P), true)
    assert.equal(pathIsFor(link, sessionId), false)
    assert.equal(routePath({ ...parsed, view: 'work' }), `/p/${P}/work`)
  })

  it('keeps malformed nested Explore addresses withheld through normalization and reload', () => {
    const prefix = `/p/${P}/studio/explore`
    for (const found of [
      prefix,
      prefix + '/bad/versions/bad',
      `${prefix}/${P}/versions`,
      `${prefix}/${P}/versions/${P}/extra`,
    ]) {
      const parsed = parseRoute(found)
      assert.deepEqual(parsed, { ...project('studio'), exploreResult: null })
      assert.equal(routePath(parsed), prefix)
      assert.deepEqual(parseRoute(routePath(parsed)), parsed)
    }
    assert.deepEqual(parseRoute('/p/not-a-project/studio/explore'), HOME)
    assert.equal(
      routePath({
        projectId: P,
        view: 'studio',
        exploreResult: { projectId: 'another-project', sessionId: P, versionId: P },
      }),
      prefix,
    )
  })

  it('falls back instead of showing a blank page', () => {
    assert.deepEqual(parseRoute(`/p/${P}`), project('studio'))
    assert.deepEqual(parseRoute(`/p/${P}/settings`), project('studio'))
    assert.deepEqual(parseRoute('/p/not-a-project/studio'), HOME)
    assert.deepEqual(parseRoute('/anything'), HOME)
    assert.deepEqual(parseRoute('/personal/notes'), HOME)
  })
})

describe('a join asked for on opening a project', () => {
  it('stands while that project is on screen', () => {
    assert.equal(joinStands('p1', 'p1'), 'p1')
  })

  it('is dropped once the person is anywhere else, so a later visit joins nothing on its own', () => {
    assert.equal(joinStands('p1', null), null)
    assert.equal(joinStands('p1', 'p2'), null)
    assert.equal(joinStands(null, 'p1'), null)
  })

  it('lets a sign-in link ask first, even when it lands on an invitation', () => {
    assert.equal(opensJoinPage('/join', 'link_offer'), false)
    assert.equal(opensJoinPage('/join/', 'signed_out'), true)
    assert.equal(opensJoinPage('/join', 'loading'), true)
    assert.equal(opensJoinPage('/join', 'signed_in'), true)
    assert.equal(opensJoinPage(`/p/${P}/studio`, 'signed_in'), false)
  })
})

describe('the native resources read flag (INC01-DES-002)', () => {
  it('is off unless the build sets it, so Resources stays hidden by default', () => {
    assert.equal(NATIVE_RESOURCES, false)
    assert.ok(!viewsShown(false).includes('resources'))
    assert.ok(!viewsShown(false, true, true).includes('resources'))
    assert.equal(shownView('resources', false), 'studio')
    assert.equal(shownView('resources', false, true, true), 'studio')
  })

  it('shows Resources, and only Resources, where the build reads the catalog', () => {
    assert.deepEqual(viewsShown(false, false, false, true), ['studio', 'goals', 'work', 'knowledge', 'resources'])
    assert.equal(shownView('resources', false, false, false, true), 'resources')
    assert.equal(shownView('updates', false, false, false, true), 'studio')
    assert.equal(shownView('conversations', false, false, false, true), 'studio')
    assert.deepEqual(viewsShown(false, true, true, true), [
      'studio',
      'conversations',
      'goals',
      'work',
      'knowledge',
      'updates',
      'resources',
    ])
  })

  it('never comes with the vision flag, nor turns it on: under vision every view shows as before', () => {
    assert.deepEqual(viewsShown(true, true, false, false), SERVED)
    assert.deepEqual(viewsShown(true), SERVED)
  })
})

describe('viewsShown (docs/plans/served-views.md)', () => {
  it('never shows the map without its own flag, whatever else is on', () => {
    assert.ok(VIEWS.includes('map'))
    assert.ok(!viewsShown(true, true, true, true).includes('map'))
  })

  it('shows only the served views without the vision flag, and all of them under it', () => {
    assert.deepEqual(viewsShown(false), ['studio', 'goals', 'work', 'knowledge'])
    assert.deepEqual(viewsShown(true), SERVED)
  })

  it('opens the Studio for an address to a view not shown', () => {
    assert.equal(shownView('knowledge', false), 'knowledge')
    assert.equal(shownView('updates', false), 'studio')
    assert.equal(shownView('resources', false), 'studio')
    assert.equal(shownView('updates', true), 'updates')
  })

  it('shows saved conversations where they are served, and nothing else unserved with them (CON-01, A33)', () => {
    assert.deepEqual(viewsShown(false, true), ['studio', 'conversations', 'goals', 'work', 'knowledge'])
    assert.equal(shownView('conversations', false, true), 'conversations')
    assert.equal(shownView('conversations', false), 'studio')
    assert.equal(shownView('updates', false, true), 'studio')
  })

  it('adds only Updates under the attention flag without the vision flag (A34)', () => {
    assert.deepEqual(viewsShown(false, false, false), ['studio', 'goals', 'work', 'knowledge'])
    assert.deepEqual(viewsShown(false, false, true), ['studio', 'goals', 'work', 'knowledge', 'updates'])
    assert.deepEqual(viewsShown(true, false, true), SERVED)
    assert.deepEqual(viewsShown(true, false, false), SERVED)
    assert.equal(shownView('updates', false, false, true), 'updates')
    assert.equal(shownView('conversations', false, false, true), 'studio')
    assert.equal(shownView('resources', false, false, true), 'studio')
    assert.equal(shownView('updates', false, false, false), 'studio')
  })

  it('shows saved conversations and Updates together where both are served, and still no resources', () => {
    assert.deepEqual(viewsShown(false, true, true), [
      'studio',
      'conversations',
      'goals',
      'work',
      'knowledge',
      'updates',
    ])
    assert.equal(shownView('resources', false, true, true), 'studio')
  })
})

describe('whose address it is (Codex on #242)', () => {
  it('is a project’s when its path names it, or names no project (a fixture page); another project’s is not', () => {
    assert.equal(pathIsFor(`/p/${P}/studio`, P), true)
    assert.equal(pathIsFor(`/p/${P.toUpperCase()}/work`, P), true)
    assert.equal(pathIsFor('/room.html', P), true)
    assert.equal(pathIsFor('/p/00000000-0000-4000-8000-0000000000ff/studio', P), false)
  })
})
