import { expect, type Locator, type Page, type Route } from '@playwright/test'
import { PROJECT } from '../fixtures/data.ts'
import type { ExploreSession, ExploreTurn, ExploreVersion } from '../src/api/managed-explore.ts'
import { fixtureSeed, fixtureSessionId, mockApi, projectRoute, shore, vessel } from './api-fixture.ts'
import { mockFinchFeedback, versionFeedbackPath, type FeedbackMode } from './finch-feedback.ts'
import { artifactPath, finchInputs, sha256, versions, type Producer, type Version } from './finch-input.ts'
import { watchFeedbackRecovery } from './finch-recovery.ts'
import { finchPreviewSource } from './preview.ts'

const studioOrigin = 'http://127.0.0.1:5276'
const previewOrigin = 'http://localhost:5277'
const api = `/api/v1/projects/${PROJECT}/explore`
const sessionApi = `${api}/sessions/${fixtureSessionId}`
const approvalId = '00000000-0000-4000-8000-000000000959'
const turnId = '00000000-0000-4000-8000-000000000958'
const fixture = finchInputs()
const summaries = {
  A: fixture.contract.directions.A.interaction,
  B1: fixture.contract.directions.B.interaction,
  B2: fixture.contract.revisionRequest,
  B3: 'Later version of the Finch handoff.',
}

const versionId = (version: Version) => `00000000-0000-4000-8000-00000000095${String(versions.indexOf(version) + 1)}`

function candidateVersion(producer: Producer, version: Version): ExploreVersion | undefined {
  const source = finchPreviewSource(producer, version)
  if (source === undefined) return undefined
  const id = versionId(version)
  const parentVersionId = version === 'B3' ? versionId('B2') : version === 'B2' ? versionId('B1') : null
  const entrySha256 = sha256(source)
  // This is a digest of fixture metadata. It is not retained producer provenance.
  const manifestSha256 = sha256(JSON.stringify({ id, parentVersionId, path: 'index.html', entrySha256 }))
  return {
    id,
    number: versions.indexOf(version) + 1,
    parentVersionId,
    directionId: version === 'A' ? shore.id : vessel.id,
    entrySha256,
    manifestSha256,
    changeSummary: summaries[version],
    acceptanceCriteria: [summaries[version]],
    mockReplacements: [],
  }
}

function pendingTurn(version: ExploreVersion, instruction: string): ExploreTurn {
  return {
    id: turnId,
    kind: 'revision',
    status: 'running',
    instruction,
    reply: null,
    resultVersionId: version.id,
    error: null,
  }
}

function acceptB2(route: Route, data: ExploreSession, b2: ExploreVersion, key: string | undefined, body: unknown) {
  expect(key).toBeTruthy()
  expect(body).toEqual({
    prototypeVersionId: b2.id,
    expectedManifestDigest: b2.manifestSha256,
    expectedSessionRevision: data.revision,
    acceptanceCriteria: b2.acceptanceCriteria,
  })
  const approval = {
    id: approvalId,
    versionId: b2.id,
    manifestSha256: b2.manifestSha256,
    approvedAt: new Date().toISOString(),
    acceptanceCriteria: b2.acceptanceCriteria,
  }
  data.approvals.push(approval)
  data.revision++
  return route.fulfill({ json: approval })
}

function setupWrites(
  producer: Producer,
  data: ExploreSession,
  all: ReadonlyMap<Version, ExploreVersion | undefined>,
  version: (key: Version) => ExploreVersion,
  feedback: ReturnType<typeof mockFinchFeedback> | undefined,
) {
  let permitCount = 0
  const approvals: Array<{ key: string | undefined; body: unknown }> = []
  const revisions: typeof approvals = []
  const permits: Array<{ versionId: string; request: unknown }> = []
  const unexpectedWrites: string[] = []
  const posts = (route: Route, path: string) => {
    const request = route.request()
    const body: unknown = request.postDataJSON()
    const key = request.headers()['idempotency-key']
    // No route in this harness reaches a provider or the production API.
    if (path === `${sessionApi}/turns`) {
      revisions.push({ body, key })
      return route.fulfill({ status: 503 })
    }
    if (path === `${sessionApi}/approvals`) {
      approvals.push({ body, key })
      return acceptB2(route, data, version('B2'), key, body)
    }
    const addressed = data.versions.find((candidate) => path === versionFeedbackPath(candidate))
    if (feedback && addressed) return feedback.post(route, addressed, version('B2'))
    const feedbackPermit = path.endsWith('/feedback/preview-permits')
    const mounted = [...all].find(
      ([, candidate]) =>
        candidate &&
        path === `${sessionApi}/versions/${candidate.id}${feedbackPermit ? '/feedback' : ''}/preview-permits`,
    )
    if (mounted?.[1] && data.versions.includes(mounted[1])) {
      const [name, candidate] = mounted
      permits.push({ versionId: candidate.id, request: body })
      const { id, entrySha256, manifestSha256 } = candidate
      expect(body).toEqual({ entrySha256, manifestSha256 })
      const lease = feedback ? `-${String(++permitCount)}` : ''
      const url = `${previewOrigin}${artifactPath(producer, name)}${lease}/index.html`
      const viewId = sha256(new URL(url).pathname.split('/').at(-2) ?? '')
      feedback?.grant(candidate, url, viewId, feedbackPermit)
      return route.fulfill({
        json: {
          url,
          ...(feedbackPermit ? { viewId } : {}),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          versionId: id,
          entrySha256,
          manifestSha256,
        },
      })
    }
    unexpectedWrites.push(path)
    return route.fulfill({ status: 503 })
  }
  return { posts, approvals, revisions, permits, unexpectedWrites }
}

export async function finchHost(
  page: Page,
  producer: Producer,
  initial: readonly Version[],
  pending?: Version,
  feedbackMode?: FeedbackMode,
) {
  await page.context().route('**/*', (route) => {
    const origin = new URL(route.request().url()).origin
    return origin === studioOrigin || origin === previewOrigin ? route.continue() : route.abort('blockedbyclient')
  })
  const all = new Map(versions.map((version) => [version, candidateVersion(producer, version)]))
  const version = (key: Version) => {
    const result = all.get(key)
    if (!result) throw new Error(`No package for ${key}`)
    return result
  }
  const available = initial.filter((key) => all.get(key)).map(version)
  const data: ExploreSession = {
    id: fixtureSessionId,
    revision: 1,
    seed: fixtureSeed(fixture.contract.brief),
    funding: { routeId: 'finch-fixture-route', label: 'OpenAI API credits' },
    turns: pending ? [pendingTurn(version(pending), fixture.contract.revisionRequest)] : [],
    directions: [
      { ...shore, label: fixture.contract.directions.A.title, firstActor: fixture.contract.directions.A.firstActor },
      { ...vessel, label: fixture.contract.directions.B.title, firstActor: fixture.contract.directions.B.firstActor },
    ],
    selectedDirectionId: vessel.id,
    versions: available,
    approvals: [],
  }
  const publish = (key: Version) => {
    if (!data.versions.includes(version(key))) data.versions.push(version(key))
    data.turns = data.turns.map((turn) => ({ ...turn, status: 'completed' }))
    data.revision++
  }
  await mockApi(page, { existingSession: true, savedBrief: fixture.contract.brief })
  const recovery =
    feedbackMode === 'recover' ? await watchFeedbackRecovery(page, versionFeedbackPath(version('B1'))) : undefined
  const feedback = feedbackMode ? mockFinchFeedback(page, feedbackMode, recovery) : undefined
  const { posts, ...calls } = setupWrites(producer, data, all, version, feedback)
  await page.route(
    (url) => url.pathname.startsWith(api),
    (route) => {
      const request = route.request()
      expect(request.headers()['authorization']).toBe('Bearer synthetic-founder')
      const { pathname } = new URL(request.url())
      if (request.method() !== 'GET') return posts(route, pathname)
      if (pathname === `${api}/preflight`)
        return route.fulfill({ json: { seed: data.seed, funding: data.funding, sessionId: data.id } })
      if (pathname === sessionApi) return route.fulfill({ json: data })
      const addressed = data.versions.find((candidate) => pathname === versionFeedbackPath(candidate))
      if (addressed) return feedback ? feedback.read(route, addressed) : route.fulfill({ json: [] })
      return route.fallback()
    },
  )
  return { ...calls, version, publish, feedback }
}

export async function enterExplore(page: Page) {
  await page.locator('.panel-toggles [data-panel="brief"]').click()
  await expect(page.getByText(fixture.contract.brief, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Explore with Codex' }).click()
  await page.getByRole('button', { name: 'Resume Explore' }).click()
  return page.getByRole('complementary', { name: 'Explore workspace' })
}

export async function startExplore(page: Page) {
  await page.goto(projectRoute)
  return enterExplore(page)
}

export const reviewOf = (workspace: Locator, version: ExploreVersion) =>
  workspace.getByRole('region', { name: `Prototype version ${String(version.number)}`, exact: true })

export const historyOf = (workspace: Locator) =>
  workspace.getByRole('navigation', { name: 'Prototype version history' })

export async function discussion(workspace: Locator, isMobile: boolean) {
  if (isMobile) await workspace.getByRole('button', { name: 'Back to discussion' }).click()
}

export async function openVersion(workspace: Locator, version: ExploreVersion) {
  const number = String(version.number)
  await historyOf(workspace)
    .getByRole('button', { name: new RegExp(`^(Open|Viewing) v${number}( ·.*)?$`, 'u') })
    .click()
  return reviewOf(workspace, version)
}

export const innerFrame = (review: Locator) =>
  review.locator('iframe').contentFrame().locator('iframe[title="Retained interactive prototype"]')

export async function provenFrame(review: Locator) {
  const frame = innerFrame(review)
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
  await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
  return frame.contentFrame()
}
