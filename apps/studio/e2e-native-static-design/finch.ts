// Fictional Finch wire data for normal Studio. Ready, queued and published are intercepted API states for UI checks.
import { createHash } from 'node:crypto'
import type {
  ArtifactVersion,
  MissionContext,
  NativeStaticDesignReceipt,
  NativeStaticDesignResource,
  NativeTaskDetail,
  ReportSource,
  ResearchProgress,
  SourceContent,
} from '@sophia/contracts'
import { expect, type Page, type Route } from '@playwright/test'
import { mockApi } from '../e2e-managed-explore/api-fixture.ts'
import { ME, PROJECT, mission } from '../fixtures/data.ts'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const at = '2026-12-08T10:00:00Z'
const root = id(101)
const child = id(102)
const artifact = id(103)
const latest = id(104)
const initial = id(105)
const request = id(106)
export const title = 'MV Example Finch · static workflow directions'
export const briefText =
  'Help a fleet team decide who acts first on a weekly energy exception. Show two visibly different workflow directions using only this synthetic example, then build the one I select.'
export const draft =
  'Only the chief engineer can submit the vessel explanation. Shore assignment must wait for a non-blank explanation.'
export const reviewPath = `/p/${PROJECT}/studio`
const base = `/api/v1/projects/${PROJECT}/native-static-designs`
export const oldTerms = '1'.repeat(64)
export const newTerms = '3'.repeat(64)

const brief = { revision: 3, decisionId: id(107), sourceId: id(108), sha256: sha(briefText) }
const ledger: MissionContext = {
  ...mission(3),
  mission: {
    ...brief,
    statement: briefText,
    purpose: null,
    destination: null,
    origin: null,
    acceptedBy: ME,
    acceptedAt: at,
  },
}

const replacement = {
  ...brief,
  revision: 4,
  decisionId: id(121),
  sourceId: id(122),
  sha256: sha('Fictional Finch replacement Brief'),
}

const resource = (updated: boolean): NativeStaticDesignResource => ({
  grantId: id(109),
  resourceId: id(110),
  label: 'Fictional Finch native resource',
  payerLabel: 'Fictional Sophia project allocation',
  routeId: 'research-sol-medium-v1',
  currency: 'USD',
  capUsd: updated ? '3.000000' : '1.000000',
})
const receipt = (updated: boolean): NativeStaticDesignReceipt => ({
  id: request,
  taskId: root,
  brief,
  termsId: updated ? newTerms : oldTerms,
  sourceDigest: sha('Fictional frozen source vector'),
  policies: { craft: 'static-workflow-directions-v1', review: 'static-workflow-review-v1' },
  resource: resource(updated),
})

const opening = 'MV Example Finch · fictional +8% weekly energy exception'
function pageText(updated: boolean) {
  const rule = updated
    ? `B2: ${draft}`
    : 'B1: A vessel team member acknowledges first. The shore analyst can then assign a follow-up.'
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><main><h1>${opening}</h1><section data-section="shore-first"><h2>A · Shore queue first</h2><p>The shore analyst can assign immediately and add vessel context afterwards.</p></section><section data-section="handover"><h2>Vessel handover</h2><p>${rule}</p></section></main></html>`
}

const content = (sourceId: string, text: string, mime: string): SourceContent => ({
  sourceId,
  byteLength: Buffer.byteLength(text),
  downloadUrl: null,
  expiresAt: null,
  text,
  sha256: sha(text),
  mime,
  filename: 'finch',
  disposition: 'inline',
})
const markdown = (updated: boolean) =>
  `# ${title}\n\n## Vessel handover\n\n${updated ? draft : 'Vessel acknowledgement comes before shore assignment.'}\n`

export function version(updated: boolean): ArtifactVersion {
  const sourceId = updated ? id(111) : id(112)
  const htmlId = updated ? id(113) : id(114)
  const html = pageText(updated)
  return {
    id: updated ? latest : initial,
    artifactId: artifact,
    projectId: PROJECT,
    parentId: updated ? initial : null,
    sourceId,
    sourceHash: sha(markdown(updated)),
    state: updated ? 'stable' : 'superseded',
    previewId: null,
    format: 'markdown',
    exportEditability: 'source_editable',
    title,
    versionNumber: updated ? 3 : 2,
    createdAt: at,
    trigger: { kind: 'design', taskId: updated ? id(115) : child },
    renditions: [
      {
        format: 'html',
        mime: 'text/html',
        pageCount: null,
        sourceId: htmlId,
        sha256: sha(html),
        byteLength: Buffer.byteLength(html),
        limitations: [],
        reviewState: 'self_review_only',
      },
    ],
  }
}

function task(kind: 'research' | 'design', published: boolean): NativeTaskDetail['task'] {
  return {
    id: kind === 'research' ? root : child,
    kind,
    goalId: id(116),
    attemptId: id(117),
    commandId: id(118),
    actorId: ME,
    state: published ? 'succeeded' : 'pending',
    phase: published ? 'result_ready' : 'queued',
    createdAt: at,
    contextSourceId: id(119),
    inputSourceIds: [brief.sourceId],
    resultSourceId: published ? version(false).sourceId : null,
    reason: null,
    ...(published ? { artifactId: artifact } : {}),
  }
}

export function research(published: boolean, html?: ResearchProgress['html']): NativeTaskDetail {
  return {
    task: task('research', published),
    instruction: briefText,
    result: null,
    research: {
      question: briefText,
      specialist: 'sophia-research-v1',
      outputs: ['markdown', 'html'],
      rootTaskId: root,
      capUsd: 3,
      committedUsd: 0,
      spentUsd: 0,
      searches: { used: 0, max: 0 },
      reads: { used: 0, max: 0 },
      html: html ?? (published ? { state: 'published', designTaskId: child } : { state: 'requested' }),
    },
  }
}

export function designed(): NativeTaskDetail {
  return {
    task: task('design', true),
    instruction: briefText,
    result: null,
    design: {
      researchTaskId: root,
      artifactId: artifact,
      baseVersionId: id(120),
      publishedVersionId: initial,
      state: 'published',
      targets: ['w390-light', 'w1280-light'],
      revisions: 0,
      renders: 1,
      candidates: [],
      maxRepairs: 1,
    },
  }
}

function source(path: string): SourceContent | undefined {
  for (const updated of [false, true]) {
    const item = version(updated)
    if (path.endsWith(`/${item.sourceId}/content`)) return content(item.sourceId, markdown(updated), 'text/markdown')
    const html = item.renditions?.[0]
    if (html && path.endsWith(`/${html.sourceId}/content`))
      return content(html.sourceId, pageText(updated), 'text/html')
  }
  return undefined
}

interface Fixture {
  unavailable: boolean
  replacementBrief: boolean
  receiptFailure: 'withdrawn' | 'temporary' | 'forbidden' | 'missing' | 'other-invalid' | null
  preflights: number
  mismatchedBrief: boolean
  updated: boolean
  published: boolean
  html?: ResearchProgress['html']
  laterVisible: boolean
  denyTaskRead: boolean
  loseReply: boolean
  attempts: { key: string | undefined; body: unknown }[]
  saved: NativeStaticDesignReceipt | null
  sourceLists: Readonly<Record<string, readonly ReportSource[]>>
}

function start(route: Route, fixture: Fixture) {
  const key = route.request().headers()['idempotency-key']
  const body: unknown = route.request().postDataJSON()
  fixture.attempts.push({ key, body })
  const current = fixture.updated ? newTerms : oldTerms
  if (typeof body !== 'object' || body === null || Reflect.get(body, 'termsId') !== current) {
    return route.fulfill({
      status: 409,
      json: { code: 'native_design_terms_changed', message: 'Terms changed', requestId: request, retry: 'never' },
    })
  }
  fixture.saved ??= receipt(fixture.updated)
  if (fixture.loseReply) {
    fixture.loseReply = false
    return route.abort()
  }
  return route.fulfill({ status: 202, json: fixture.saved })
}

const retainedVersions = (laterVisible: boolean) => (laterVisible ? [version(true), version(false)] : [version(false)])

function nativeRead(path: string, fixture: Fixture): unknown {
  if (path === `${base}/preflight`) {
    fixture.preflights++
    if (fixture.unavailable) return { state: 'unavailable' }
    const shown = fixture.mismatchedBrief ? { ...brief, revision: 2 } : fixture.replacementBrief ? replacement : brief
    return {
      state: 'ready',
      termsId: fixture.updated ? newTerms : oldTerms,
      brief: shown,
      resource: resource(fixture.updated),
    }
  }
  if (path === `${base}/${request}`) return fixture.saved ?? undefined
  if (path.endsWith(`/native-tasks/${root}`)) return research(fixture.published, fixture.html)
  if (path.endsWith(`/native-tasks/${child}`)) return designed()
  if (path.endsWith(`/artifacts/${artifact}/versions`)) return retainedVersions(fixture.laterVisible)
  return versionSources(path, fixture.sourceLists) ?? source(path)
}

function versionSources(path: string, lists: Fixture['sourceLists']) {
  if (!path.endsWith('/sources')) return undefined
  const prefix = `/api/v1/artifacts/${artifact}/versions/`
  const versionId = path.startsWith(prefix) ? path.slice(prefix.length, -'/sources'.length) : ''
  return { sources: lists[versionId] ?? [] }
}

const receiptErrors = {
  withdrawn: { status: 422, code: 'not_found' },
  temporary: { status: 503, code: 'unavailable' },
  forbidden: { status: 403, code: 'forbidden' },
  missing: { status: 404, code: 'not_found' },
  'other-invalid': { status: 422, code: 'invalid' },
} as const

function missionAt(fixture: Fixture): MissionContext {
  if (!fixture.replacementBrief || !ledger.mission) return ledger
  return {
    ...ledger,
    missionRevision: replacement.revision,
    ledgerRevision: replacement.revision,
    mission: { ...ledger.mission, ...replacement, statement: 'Fictional Finch replacement Brief' },
  }
}

export async function finch(page: Page, options: Partial<Fixture> = {}) {
  await mockApi(page)
  const fixture: Fixture = {
    unavailable: false,
    replacementBrief: false,
    receiptFailure: null,
    preflights: 0,
    mismatchedBrief: false,
    updated: false,
    published: false,
    laterVisible: true,
    denyTaskRead: false,
    loseReply: false,
    attempts: [],
    saved: null,
    sourceLists: {},
    ...options,
  }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname
      if (path.endsWith('/mission')) return route.fulfill({ json: missionAt(fixture) })
      if (path === `${base}/${request}` && fixture.receiptFailure) {
        const { status, code } = receiptErrors[fixture.receiptFailure]
        return route.fulfill({
          status,
          json: { code, message: 'Receipt unavailable', requestId: request, retry: 'never' },
        })
      }
      if (fixture.denyTaskRead && path.endsWith(`/native-tasks/${root}`)) {
        return route.fulfill({
          status: 403,
          json: { code: 'forbidden', message: 'Task read refused', requestId: request, retry: 'never' },
        })
      }
      if (path === base && route.request().method() === 'POST') {
        expect(route.request().headers()['authorization']).toBe('Bearer synthetic-founder')
        return start(route, fixture)
      }
      const result = nativeRead(path, fixture)
      return result === undefined ? route.fallback() : route.fulfill({ json: result })
    },
  )
  return fixture
}
