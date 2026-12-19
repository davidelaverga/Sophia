import { expect, type Page, type Route } from '@playwright/test'
import { mission, membership, PROJECT, snapshot } from '../fixtures/data.ts'
import { goalNote } from '../fixtures/brief-data.ts'
import { heldKey } from '../src/app/held-in-tab.ts'
import { entryHash, prototype } from './preview.ts'
import type {
  ExploreAccountSnapshot,
  ExploreApproval,
  ExploreDirection,
  ExploreSession,
  ExploreTurn,
  ExploreVersion,
} from '../src/api/managed-explore.ts'

export const brief = 'Review a weekly energy exception. Compare a shore-first assignment with a vessel-first response.'
export const feedback = 'Require the chief engineer to give a non-blank explanation before shore can assign follow-up.'
const seedHash = 'a'.repeat(64)
const note = {
  ...goalNote(1, PROJECT, { kind: 'expectation', hours: 1, text: brief, sophia: true }),
  actorId: membership.actorId,
  ledgerRevision: 3,
  sha256: seedHash,
}
export const projectRoute = `/p/${PROJECT}/studio`
const explore = `/api/v1/projects/${PROJECT}/explore`
const session = '00000000-0000-4000-8000-000000000901'
export const fixtureSessionId = session
export const heldTurnKey = 'd83c5d40-704d-414b-80f0-98aae03501db'
export const heldInstruction = 'Keep the first screen focused on the weekly exception.'
const seed = { entryId: note.id, revision: note.ledgerRevision, text: brief, sha256: seedHash }
export function fixtureSeed(text: string) {
  return { ...seed, text }
}
const funding: ExploreSession['funding'] = { routeId: 'synthetic-funded-project', label: 'OpenAI API credits' }

export const shore: ExploreDirection = {
  id: '00000000-0000-4000-8000-000000000911',
  revision: 1,
  label: 'Shore assigns first',
  firstActor: 'Shore coordinator',
  nextStep: 'Assign follow-up immediately',
  rationale: 'The shore queue starts as soon as the exception arrives.',
  tradeoff: 'Some work starts before the vessel can explain.',
  steps: [
    { id: 'assign', label: 'Assign follow-up', lane: 'shore' },
    { id: 'review', label: 'Review exception', lane: 'vessel' },
  ],
  edges: [{ from: 'assign', to: 'review' }],
}
export const vessel: ExploreDirection = {
  id: '00000000-0000-4000-8000-000000000912',
  revision: 1,
  label: 'Vessel responds first',
  firstActor: 'Vessel engineer',
  nextStep: 'Acknowledge the exception',
  rationale: 'An acknowledgement opens the shore queue.',
  tradeoff: 'Shore waits for a vessel response.',
  steps: [
    { id: 'respond', label: 'Acknowledge', lane: 'vessel' },
    { id: 'queue', label: 'Open shore queue', lane: 'shore' },
    { id: 'assign', label: 'Assign follow-up', lane: 'shore' },
  ],
  edges: [
    { from: 'respond', to: 'queue' },
    { from: 'queue', to: 'assign' },
  ],
}
export const v1: ExploreVersion = {
  id: '00000000-0000-4000-8000-000000000921',
  number: 1,
  parentVersionId: null,
  directionId: vessel.id,
  entrySha256: entryHash(1),
  manifestSha256: 'c'.repeat(64),
  changeSummary: 'Vessel acknowledgement unlocks shore assignment.',
  acceptanceCriteria: ['Shore waits for acknowledgement.'],
  mockReplacements: ['Replace the demo vessel record with the weekly exceptions feed.'],
}
export const v2: ExploreVersion = {
  ...v1,
  id: '00000000-0000-4000-8000-000000000922',
  number: 2,
  parentVersionId: v1.id,
  entrySha256: entryHash(2),
  manifestSha256: 'e'.repeat(64),
  changeSummary: 'A non-blank chief engineer explanation unlocks shore assignment.',
  acceptanceCriteria: ['Whitespace cannot unlock shore assignment.'],
}
export const approval: ExploreApproval = {
  id: '00000000-0000-4000-8000-000000000931',
  versionId: v2.id,
  manifestSha256: v2.manifestSha256,
  approvedAt: '2026-11-22T19:00:00Z',
  acceptanceCriteria: v2.acceptanceCriteria,
}

type Write = { path: string; key: string; request: Record<string, unknown> }
type FundingWire = Omit<ExploreSession['funding'], 'accountSnapshot'> & {
  accountSnapshot?: ExploreAccountSnapshot | null
  paidWorkStatus?: string
}
interface Fixture {
  calls: {
    writes: Write[]
    preflights: number
    sessionReads: string[]
    receiptReads: string[]
    receiptAvailable: boolean
    rejectPermits: boolean
    preflightTemporary: boolean
  }
  data: Omit<ExploreSession, 'funding'> & { funding: FundingWire }
  options: {
    savedBrief?: string
    ineligible?: boolean
    fundingSnapshot?: ExploreAccountSnapshot | null
    fundingRouteMismatch?: boolean
    preflightUnavailable?: 'opaque' | 'temporary'
    initialTurn?: Pick<ExploreTurn, 'status' | 'error'>
    existingSession?: boolean
    hardSpendUnverified?: boolean
    heldTurn?: boolean
    unknownPaidWorkStatus?: boolean
    existingVersions?: boolean
    approvedVersion?: boolean
    previewPath?: 'missing-' | 'wrong-hash-'
  }
  started: boolean
}

const json = (route: Route, body: unknown) => route.fulfill({ json: body })
const notFound = (route: Route) => route.fulfill({ status: 404 })
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function roomRead(route: Route, path: string, savedBrief = brief) {
  if (path.endsWith('/membership')) return json(route, membership)
  if (path.endsWith('/snapshot')) return json(route, snapshot(3, false))
  if (path.endsWith('/mission')) return json(route, mission(3, [{ ...note, text: savedBrief }]))
  if (path.endsWith('/me/profile')) return json(route, { displayName: 'Founder', chosen: true, revision: 1 })
  if (path.endsWith('/events')) return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' })
  return notFound(route)
}

function readHeldReceipt(route: Route, fixture: Fixture) {
  const key = route.request().headers()['idempotency-key'] ?? ''
  fixture.calls.receiptReads.push(key)
  const turn = fixture.data.turns[0]
  return fixture.calls.receiptAvailable && key === heldTurnKey && turn
    ? json(route, { turnId: turn.id })
    : notFound(route)
}

function exploreRead(route: Route, url: URL, fixture: Fixture) {
  if (url.pathname.endsWith('/preflight')) {
    fixture.calls.preflights++
    expect(url.searchParams.get('seedEntryId')).toBe(note.id)
    expect(url.searchParams.get('expectedSeedRevision')).toBe(String(seed.revision))
    if (fixture.options.preflightUnavailable === 'opaque')
      return route.fulfill({
        status: 503,
        json: {
          code: 'unavailable',
          message: 'Managed Explore is unavailable',
          requestId: session,
          retry: 'safe_read',
        },
      })
    if (fixture.calls.preflightTemporary) return route.fulfill({ status: 503, body: 'Temporary gateway response' })
    return fixture.options.ineligible
      ? notFound(route)
      : json(route, { seed, funding: fixture.data.funding, sessionId: fixture.started ? session : null })
  }
  if (url.pathname.endsWith(`/handoff/${approval.id}`))
    return json(route, {
      approvalId: approval.id,
      versionId: approval.versionId,
      manifestSha256: approval.manifestSha256,
      seedText: brief,
      acceptanceCriteria: approval.acceptanceCriteria,
      mockReplacements: v2.mockReplacements,
      limitations: [],
      files: [
        {
          path: 'index.html',
          mime: 'text/html',
          byteCount: Buffer.byteLength(prototype(v2.number)),
          sha256: v2.entrySha256,
        },
      ],
    })
  if (url.pathname.endsWith('/turn-receipt')) return readHeldReceipt(route, fixture)
  if (url.pathname.endsWith(`/sessions/${session}`)) fixture.calls.sessionReads.push(session)
  return json(route, fixture.data)
}

function previewPermit({ path, request }: Write, { calls, options }: Fixture) {
  const version = path.includes(v2.id) ? v2 : v1
  expect(request).toEqual({ entrySha256: version.entrySha256, manifestSha256: version.manifestSha256 })
  return {
    url: `http://localhost:5277/v1/previews/synthetic-${options.previewPath ?? ''}v${String(version.number)}/index.html`,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    versionId: version.id,
    entrySha256: calls.rejectPermits ? 'f'.repeat(64) : version.entrySha256,
    manifestSha256: version.manifestSha256,
  }
}

function decide(route: Route, fixture: Fixture, write: Write) {
  const { data } = fixture
  const { path, request } = write
  if (path.endsWith('/direction-selection')) {
    const direction = data.directions.find(({ id }) => id === request['directionId'])
    if (!direction) throw new Error('The saved direction should exist')
    expect(request).toEqual({
      directionId: direction.id,
      expectedDirectionRevision: direction.revision,
      expectedSessionRevision: data.revision - 1,
    })
    data.selectedDirectionId = direction.id
    return json(route, { revision: data.revision })
  }
  if (path.endsWith('/approvals')) {
    expect(request).toEqual({
      prototypeVersionId: v2.id,
      expectedManifestDigest: v2.manifestSha256,
      expectedSessionRevision: data.revision - 1,
      acceptanceCriteria: v2.acceptanceCriteria,
    })
    data.approvals.push(approval)
    return json(route, approval)
  }
  throw new Error('Unexpected Explore write')
}

function firstTurn(status: Pick<ExploreTurn, 'status' | 'error'>): ExploreTurn {
  return {
    id: '00000000-0000-4000-8000-000000000902',
    kind: 'text',
    instruction: brief,
    reply: null,
    resultVersionId: null,
    ...status,
  }
}

function exploreWrite(route: Route, path: string, fixture: Fixture) {
  const request: unknown = route.request().postDataJSON()
  if (!isRecord(request)) throw new Error('A Studio write must carry a JSON object')
  const key = route.request().headers()['idempotency-key'] ?? ''
  expect(key).toBeTruthy()
  const write = { path, key, request }
  fixture.calls.writes.push(write)
  if (path.endsWith('/sessions') || path.endsWith('/turns')) {
    return route.fulfill({ status: 503 })
  }
  if (path.endsWith('/preview-permits')) return json(route, previewPermit(write, fixture))
  expect(request['expectedSessionRevision']).toBe(fixture.data.revision)
  fixture.data.revision++
  return decide(route, fixture, write)
}

function fundingFor(options: Fixture['options']): FundingWire {
  const { fundingSnapshot, fundingRouteMismatch } = options
  return {
    ...funding,
    ...(fundingSnapshot === undefined || fundingRouteMismatch ? {} : { accountSnapshot: fundingSnapshot }),
    ...(options.hardSpendUnverified ? { paidWorkStatus: 'hard_spend_boundary_unverified' } : {}),
    ...(options.unknownPaidWorkStatus ? { paidWorkStatus: 'unfamiliar_future_status' } : {}),
  }
}

function existingTurns(options: Fixture['options']): ExploreTurn[] {
  if (options.heldTurn) {
    return [
      {
        ...firstTurn({ status: 'completed', error: null }),
        instruction: heldInstruction,
        reply: 'Saved historical reply.',
      },
    ]
  }
  return options.existingSession && options.initialTurn ? [firstTurn(options.initialTurn)] : []
}

async function seedHeldTurn(page: Page) {
  await page.addInitScript(
    ({ storageKey, key, instruction }) => {
      if (!sessionStorage.getItem('held-fixture-seeded')) {
        sessionStorage.setItem('held-fixture-seeded', 'true')
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            key,
            args: { type: 'turn', body: { kind: 'text', expectedSessionRevision: 1, instruction } },
          }),
        )
      }
    },
    {
      storageKey: heldKey({
        account: 'Founder',
        part: 'managed-explore',
        project: JSON.stringify([PROJECT, 'session', session]),
      }),
      key: heldTurnKey,
      instruction: heldInstruction,
    },
  )
}

export async function mockApi(page: Page, options: Fixture['options'] = {}) {
  const fixture: Fixture = {
    calls: {
      writes: [],
      preflights: 0,
      sessionReads: [],
      receiptReads: [],
      receiptAvailable: false,
      rejectPermits: false,
      preflightTemporary: options.preflightUnavailable === 'temporary',
    },
    data: {
      id: session,
      revision: 1,
      seed,
      funding: fundingFor(options),
      turns: existingTurns(options),
      directions: options.existingVersions ? [shore, vessel] : [],
      selectedDirectionId: options.existingVersions ? vessel.id : null,
      versions: options.existingVersions ? [v1, v2] : [],
      approvals: options.approvedVersion ? [approval] : [],
    },
    options,
    started: (options.existingVersions ?? false) || (options.existingSession ?? false),
  }
  await page.addInitScript(() => sessionStorage.setItem('sophia.dev.identity', 'Founder'))
  if (options.heldTurn) await seedHeldTurn(page)
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (!url.pathname.startsWith(explore)) return roomRead(route, url.pathname, options.savedBrief)
      expect(request.headers()['authorization']).toBe('Bearer synthetic-founder')
      return request.method() === 'GET' ? exploreRead(route, url, fixture) : exploreWrite(route, url.pathname, fixture)
    },
  )
  return fixture.calls
}
