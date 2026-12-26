import { createHash } from 'node:crypto'
import { expect, test, type Page, type Route } from '@playwright/test'
import type {
  ArtifactVersion,
  MissionFrame,
  NativeInteractiveReceipt,
  ReportSource,
  SourcedExploreInput,
} from '@sophia/contracts'
import type { InteractiveQuote } from '../src/api/native-interactive.ts'
import { mockApi } from '../e2e-managed-explore/api-fixture.ts'
import { ME, PROJECT, mission } from '../fixtures/data.ts'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const path = `/api/v1/projects/${PROJECT}/native-interactive-runs`
const studio = `/p/${PROJECT}/studio?panel=brief`
const brief: MissionFrame = {
  revision: 3,
  decisionId: id(1),
  sourceId: id(2),
  sha256: 'a'.repeat(64),
  statement: [
    'Fictional Finch exception.',
    `Finch B1 direction B ${id(3)}`,
    'Finch B1 behavior SHA-256 1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506',
    'Finch B1 vectors SHA-256 2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86',
  ].join('\n'),
  purpose: null,
  destination: null,
  origin: null,
  acceptedBy: ME,
  acceptedAt: '2026-12-10T12:00:00Z',
}
const hash = `sha256:${'b'.repeat(64)}`
const quote: InteractiveQuote = {
  state: 'ready',
  termsId: 'c'.repeat(64),
  brief: {
    missionRevision: brief.revision,
    decisionId: brief.decisionId,
    decisionRevision: 2,
    sourceId: brief.sourceId,
    sha256: brief.sha256,
    sources: [{ sourceId: brief.sourceId, sha256: brief.sha256 }],
    sourceDigest: 'd'.repeat(64),
  },
  resource: {
    grantId: id(4),
    resourceId: id(5),
    resourceRevision: 1,
    runtimeUnitId: 'synthetic-unit',
    label: 'Synthetic B1 resource',
    payerLabel: 'Synthetic project payer',
    capUsd: '0.012345',
    currency: 'USD',
    routeId: 'native-interactive-v1',
    egress: 'model-only-v1',
    routeDigest: hash,
    toolDigest: 'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce',
    egressDigest: hash,
    sandboxDigest: hash,
  },
}
const receipt: NativeInteractiveReceipt = {
  id: id(6),
  projectId: PROJECT,
  actorId: ME,
  taskId: id(7),
  goalId: id(8),
  attemptId: id(9),
  stage: 'admitted',
  termsId: quote.termsId,
  brief: quote.brief,
  resource: quote.resource,
}
const replacement: MissionFrame = {
  ...brief,
  revision: 4,
  decisionId: id(15),
  sourceId: id(16),
  sha256: 'f'.repeat(64),
}
const replacementQuote: InteractiveQuote = {
  ...quote,
  termsId: 'e'.repeat(64),
  brief: {
    ...quote.brief,
    missionRevision: replacement.revision,
    decisionId: replacement.decisionId,
    sourceId: replacement.sourceId,
    sha256: replacement.sha256,
    sources: [{ sourceId: replacement.sourceId, sha256: replacement.sha256 }],
  },
  resource: { ...quote.resource, capUsd: '0.023456' },
}

async function fixture(page: Page) {
  await mockApi(page)
  let preflight: unknown = quote
  let status = 200
  let write = (route: Route) => route.fulfill({ status: 202, json: receipt })
  let viewedBrief = brief
  const reads: string[] = []
  const posts: { key: string | null; body: unknown }[] = []
  const readMission = (route: Route) =>
    route.fulfill({ json: { ...mission(viewedBrief.revision), mission: viewedBrief } })
  await page.route((url) => url.pathname.endsWith('/mission'), readMission)
  await page.route(
    (url) => url.pathname.startsWith(path),
    async (route) => {
      expect(await route.request().headerValue('authorization')).toBe('Bearer synthetic-founder')
      const url = new URL(route.request().url())
      if (route.request().method() === 'GET') {
        reads.push(url.pathname)
        return url.pathname.endsWith('/preflight')
          ? route.fulfill({ status, json: preflight })
          : route.fulfill({ json: receipt })
      }
      expect(url.pathname).toBe(path)
      posts.push({ key: await route.request().headerValue('idempotency-key'), body: route.request().postDataJSON() })
      return write(route)
    },
  )
  return {
    reads,
    posts,
    replaceBrief() {
      viewedBrief = replacement
      preflight = replacementQuote
    },
    answer(next: unknown, code = 200) {
      preflight = next
      status = code
    },
    willWrite(next: typeof write) {
      write = next
    },
  }
}

const entry = (page: Page) => page.getByRole('region', { name: 'Interactive prototype' })
const start = (page: Page) => entry(page).getByRole('button', { name: 'Start interactive prototype' })
const disclosure = (page: Page, name = 'Prototype from Brief') => entry(page).getByRole('button', { name, exact: true })
const check = (page: Page) => entry(page).getByRole('button', { name: 'Check prototype terms' })
async function confirm(page: Page) {
  await entry(page).getByRole('checkbox', { name: 'Use these terms for one run' }).focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  await expect(start(page)).toBeFocused()
  await page.keyboard.press('Enter')
}

test('withholds starts from API failures, absent terms, a different Brief and a legacy resource', async ({ page }) => {
  const state = await fixture(page)
  state.answer({}, 503)
  await page.goto(studio)
  await expect(disclosure(page)).toBeVisible()
  expect(state.reads).toEqual([])
  await disclosure(page).click()
  await expect(entry(page).getByRole('status')).toContainText('service couldn’t be reached or checked')
  state.answer({ state: 'unavailable' })
  await check(page).click()
  await expect(entry(page).getByRole('status')).toContainText('offering no prototype terms')
  state.answer({ ...quote, brief: { ...quote.brief, sourceId: id(10) } })
  await check(page).click()
  await expect(entry(page).getByRole('status')).toContainText('different Brief')
  state.answer({ ...quote, resource: { ...quote.resource, toolDigest: hash } })
  await check(page).click()
  await expect(entry(page).getByRole('status')).toContainText('resource isn’t qualified')
  await expect(start(page)).toHaveCount(0)
  expect(state.posts).toEqual([])
})

test('requires a new confirmation after stale terms and holds a mismatched receipt across reload', async ({ page }) => {
  const state = await fixture(page)
  await page.goto(studio)
  await disclosure(page).click()
  await expect(entry(page).getByText('USD 0.012345')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  state.willWrite((route) =>
    route.fulfill({
      status: 409,
      json: { code: 'stale_revision', message: 'Stale qualification', requestId: id(12), retry: 'never' },
    }),
  )
  const next = { ...quote, termsId: 'e'.repeat(64), resource: { ...quote.resource, capUsd: '0.023456' } }
  state.answer(next)
  await confirm(page)
  await expect(entry(page).getByRole('alert')).toContainText('resource terms changed')
  await expect(entry(page).getByText('USD 0.023456')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  expect(state.posts).toHaveLength(1)
  state.willWrite((route) =>
    route.fulfill({
      status: 202,
      json: { ...receipt, termsId: next.termsId, resource: next.resource, actorId: id(11) },
    }),
  )
  await confirm(page)
  await expect(entry(page).getByRole('status')).toContainText('Not confirmed. Prototype request from Brief 3.')
  await page.reload()
  await disclosure(page, 'Prototype request').click()
  await expect(start(page)).toHaveCount(0)
  expect(state.posts).toHaveLength(2)
  state.willWrite((route) =>
    route.fulfill({
      status: 202,
      json: { ...receipt, termsId: next.termsId, resource: { ...next.resource, resourceRevision: 9 } },
    }),
  )
  await entry(page).getByRole('button', { name: 'Resend original start' }).click()
  await expect(entry(page).getByRole('status')).toContainText('Not confirmed. Prototype request from Brief 3.')
  expect(state.posts[2]).toEqual(state.posts[1])
  expect(state.posts[1]?.key).not.toEqual(state.posts[0]?.key)
  await expect(entry(page).getByRole('link', { name: /Finch B1 task/ })).toHaveCount(0)
})

test('makes the capped resend explicit and frees the successor Brief after a definitive stale replay', async ({
  page,
}) => {
  const state = await fixture(page)
  await page.goto(studio)
  await disclosure(page).click()
  await expect(start(page)).toBeDisabled()
  state.willWrite((route) => route.abort('failed'))
  await confirm(page)

  const status = entry(page).getByRole('status')
  await expect(status).toContainText('Resending can start the original Finch B1 run if it hasn’t started.')
  await expect(status).toContainText('The agreed maximum stays USD 0.012345, paid by Synthetic project payer.')
  await expect(check(page)).toHaveCount(0)
  const back = entry(page).getByRole('button', { name: 'Back to Brief' })
  await back.click()
  await expect(disclosure(page, 'Prototype request')).toBeFocused()
  expect(state.posts).toHaveLength(1)
  state.replaceBrief()
  await page.reload()
  await disclosure(page, 'Prototype request').click()
  const resend = entry(page).getByRole('button', { name: 'Resend original start' })
  await expect(status).toContainText('Not confirmed. Prototype request from Brief 3.')
  state.willWrite((route) =>
    route.fulfill({
      status: 422,
      json: { code: 'not_found', message: 'Receipt withheld', requestId: id(13), retry: 'never' },
    }),
  )
  await resend.click()
  await expect(status).toContainText('Not confirmed. Prototype request from Brief 3.')
  expect(state.posts[1]).toEqual(state.posts[0])

  state.willWrite((route) =>
    route.fulfill({
      status: 409,
      json: { code: 'stale_revision', message: 'Stale qualification', requestId: id(14), retry: 'never' },
    }),
  )
  await resend.focus()
  await page.keyboard.press('Enter')
  await expect(entry(page).getByRole('alert')).toContainText('The original request didn’t start a run.')
  await expect(entry(page).getByText('USD 0.023456')).toBeVisible()
  await expect(entry(page).getByText('Accepted Brief 4', { exact: false })).toBeVisible()
  await expect(start(page)).toBeDisabled()
  expect(state.posts).toHaveLength(3)
  expect(state.posts[2]).toEqual(state.posts[0])
})

test('retains the recovered Brief 3 task alongside an independent Brief 4 confirmation', async ({ page }) => {
  const state = await fixture(page)
  await page.goto(studio)
  await disclosure(page).click()
  await expect(start(page)).toBeDisabled()
  state.willWrite((route) => route.abort('failed'))
  await confirm(page)
  await expect(entry(page).getByRole('status')).toContainText('Not confirmed. Prototype request from Brief 3.')

  state.replaceBrief()
  await page.reload()
  await disclosure(page, 'Prototype request').click()
  state.willWrite((route) => route.fulfill({ status: 202, json: receipt }))
  const resend = entry(page).getByRole('button', { name: 'Resend original start' })
  await resend.focus()
  await page.keyboard.press('Enter')
  await expect(entry(page).getByText('USD 0.023456')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  expect(state.posts[1]).toEqual(state.posts[0])
  expect(state.posts).toHaveLength(2)

  await page.reload()
  const earlier = entry(page).getByRole('link', { name: 'Finch B1 task · Brief 3' })
  await expect(earlier).toHaveAttribute('href', `/p/${PROJECT}/work#task-${receipt.taskId}`)
  await expect(disclosure(page)).toHaveAttribute('aria-expanded', 'false')
  await earlier.focus()
  await expect(earlier).toBeFocused()
  await disclosure(page).click()
  await expect(start(page)).toBeDisabled()
  await expect(earlier).toBeVisible()
  expect(state.posts).toHaveLength(2)
})

test('holds the confirmation when the original request cannot be stored', async ({ page }) => {
  const state = await fixture(page)
  await page.addInitScript(() => {
    const save: unknown = Reflect.get(Storage.prototype, 'setItem')
    if (typeof save !== 'function') throw new Error('Storage unavailable')
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('sophia.held.v1:') && key.endsWith(',"interactive"]'))
        throw new DOMException('Storage blocked')
      Reflect.apply(save, this, [key, value])
    }
  })
  await page.goto(studio)
  await disclosure(page).click()
  await expect(start(page)).toBeDisabled()
  await confirm(page)
  await expect(entry(page).getByRole('alert')).toContainText('Starting work is held')
  expect(state.posts).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: 'Project room' })).toBeVisible()
})

test('ships with the prototype entry off by default', async ({ page }) => {
  const state = await fixture(page)
  await page.goto(`http://127.0.0.1:5369${studio}`)
  await expect(page.getByRole('button', { name: 'Design from Brief', exact: true })).toBeVisible()
  await expect(entry(page)).toHaveCount(0)
  expect(state.reads).toEqual([])
  expect(state.posts).toEqual([])
})

const researchId = id(101)
const researchText = `# Fictional Finch evidence\n\nShore can assign the handoff [${id(104)}]. The vessel can acknowledge it [${id(105)}].\n`
const sourcedInput: SourcedExploreInput = {
  versionId: id(102),
  sourceId: id(103),
  sha256: createHash('sha256').update(researchText).digest('hex'),
  citationA: id(104),
  citationB: id(105),
}

async function serveSourcedReport(page: Page) {
  const version: ArtifactVersion = {
    id: sourcedInput.versionId,
    artifactId: researchId,
    projectId: PROJECT,
    parentId: null,
    sourceId: sourcedInput.sourceId,
    sourceHash: sourcedInput.sha256,
    versionNumber: 2,
    state: 'stable',
    previewId: null,
    format: 'markdown',
    exportEditability: 'source_editable',
    title: 'Saved Finch Research',
    trigger: { kind: 'research', taskId: id(106) },
  }
  const sources: ReportSource[] = [sourcedInput.citationA, sourcedInput.citationB].map((sourceId, index) => ({
    sourceId,
    title: index === 0 ? 'Shore assignment' : 'Vessel acknowledgement',
    kind: 'input',
    provider: null,
    url: null,
    coverage: null,
    originHttpStatus: null,
    limitations: [],
    mime: 'text/markdown',
    retrievedAt: null,
  }))
  const versions = `/api/v1/artifacts/${researchId}/versions`
  await page.route(`**${versions}`, (route) => route.fulfill({ json: [version] }))
  await page.route(`**${versions}/${version.id}/sources`, (route) => route.fulfill({ json: { sources } }))
  await page.route(`**/api/v1/sources/${version.sourceId}/content?*`, (route) =>
    route.fulfill({
      json: {
        sourceId: version.sourceId,
        sha256: version.sourceHash,
        mime: 'text/markdown',
        byteLength: Buffer.byteLength(researchText),
        filename: 'finch-research.md',
        disposition: 'inline',
        text: researchText,
        downloadUrl: null,
        expiresAt: null,
      },
    }),
  )
}

async function sourcedReport(page: Page) {
  await serveSourcedReport(page)
  const expected = { grantId: quote.resource.grantId, sourcedInput }
  let eligible = false
  const checks: unknown[] = []
  await page.route(`**${path}/sourced-eligibility`, async (route) => {
    expect(await route.request().headerValue('authorization')).toBe('Bearer synthetic-founder')
    const body: unknown = route.request().postDataJSON()
    expect(body).toEqual(expected)
    checks.push(body)
    return route.fulfill({ json: { eligible } })
  })
  return {
    checks,
    allow: (allowed: boolean) => {
      eligible = allowed
    },
  }
}

test('carries exact saved Research into B1, holds denial, and replays the same sourced start after reload', async ({
  page,
}) => {
  const state = await fixture(page)
  const research = await sourcedReport(page)
  await page.goto(`/p/${PROJECT}/work?report=${researchId}&version=${sourcedInput.versionId}`)
  const reportPane = page.getByRole('complementary', { name: 'Saved Finch Research' })
  await reportPane.getByRole('tab', { name: /Sources/ }).click()
  await reportPane.getByLabel('Direction A citation').selectOption({ label: 'Citation 1 · Shore assignment' })
  await reportPane.getByLabel('Direction B citation').selectOption({ label: 'Citation 2 · Vessel acknowledgement' })
  await reportPane.getByRole('button', { name: 'Use this Research in B1' }).click()
  await disclosure(page).click()
  await expect(entry(page).getByText('Saved Finch Research · v2')).toBeVisible()
  await expect(entry(page).getByText('Research is unavailable for these terms.')).toBeVisible()
  await entry(page).getByRole('checkbox').check()
  await expect(start(page)).toBeDisabled()
  expect(state.posts).toEqual([])
  expect(research.checks).toHaveLength(1)

  research.allow(true)
  const checkResearch = entry(page).getByRole('button', { name: 'Check Research again' })
  await checkResearch.click()
  await expect(start(page)).toBeEnabled()
  research.allow(false)
  await start(page).click()
  await expect(entry(page).getByRole('alert')).toContainText('Research and citations couldn’t be confirmed')
  expect(state.posts).toEqual([])
  await expect(checkResearch).toBeVisible()

  research.allow(true)
  await checkResearch.click()
  state.willWrite((route) => route.abort('failed'))
  await expect(entry(page).getByText('Research is eligible for these terms.')).toBeVisible()
  await expect(start(page)).toBeDisabled()
  await confirm(page)
  await expect(entry(page).getByText(/Resending keeps the original Research version and citations/)).toBeVisible()
  expect(state.posts).toHaveLength(1)
  expect(state.posts[0]?.body).toMatchObject({ grantId: quote.resource.grantId, sourcedInput })
  await page.reload()
  await disclosure(page, 'Prototype request').click()
  const previousChecks = research.checks.length
  state.willWrite((route) => route.fulfill({ status: 202, json: receipt }))
  await entry(page).getByRole('button', { name: 'Resend original start' }).click()
  await expect(entry(page).getByRole('link', { name: 'Finch B1 task · Brief 3' })).toBeVisible()
  expect(state.posts).toHaveLength(2)
  expect(state.posts[1]).toEqual(state.posts[0])
  expect(research.checks).toHaveLength(previousChecks)
})
