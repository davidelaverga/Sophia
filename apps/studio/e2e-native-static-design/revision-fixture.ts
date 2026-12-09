import { createHash } from 'node:crypto'
import { expect, type Page, type Route } from '@playwright/test'
import type { NativeStaticDesignFeedback, NativeStaticDesignRevisionReceipt, NativeTaskDetail } from '@sophia/contracts'
import { PROJECT } from '../fixtures/data.ts'
import { designed, finch, research, version } from './finch.ts'

const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const artifact = key(103)
const baseRequestId = key(106)
const rootTask = key(271)
const designTask = key(272)
const revisionId = key(273)
const feedbackId = key(274)
const address = `/api/v1/projects/${PROJECT}/native-static-designs/${baseRequestId}`
const artifactPath = `/api/v1/artifacts/${artifact}/versions`
const b1 = version(false)
function htmlOf(item: ReturnType<typeof version>) {
  const html = item.renditions?.find((rendition) => rendition.format === 'html')
  if (!html) throw new Error('need the reviewed B1 fixture')
  return html
}
const rendition = htmlOf(b1)
const b2 = version(true)
const brief = {
  revision: 4,
  decisionId: key(121),
  sourceId: key(122),
  sha256: sha('Fictional Finch replacement Brief'),
}

interface Call {
  key: string | undefined
  body: unknown
}
type Result =
  'queued' | 'research-failed' | 'research-unstarted' | 'research-unknown' | 'design-failed' | 'wrong-artifact'
interface State {
  feedback: NativeStaticDesignFeedback | null
  keptFeedback: Map<string, NativeStaticDesignFeedback>
  receipt: NativeStaticDesignRevisionReceipt | null
  loseReply: boolean
  loseFeedbackReply: boolean
  feedbackGate: Promise<void> | null
  published: boolean
  result: Result
  refuseReceipt: boolean
  refuseTask: boolean
  noFreshQuote: boolean
  changed: boolean
  saves: Call[]
  quotes: unknown[]
  starts: Call[]
}

const invalid = (route: Route, status: number, code: string) =>
  route.fulfill({
    status,
    json: { code, message: 'Revision fixture refusal', requestId: revisionId, retry: 'never' },
  })

function feedbackSection(body: object) {
  const target: unknown = Reflect.get(body, 'target')
  if (typeof target !== 'object' || target === null) throw new Error('need the feedback target')
  const sectionId: unknown = Reflect.get(target, 'sectionId')
  if (sectionId !== 'handover' && sectionId !== 'shore-first') throw new Error('need a checked fixture section')
  return sectionId
}

async function keep(route: Route, state: State, sourceDigest: string) {
  const request = route.request()
  const body: unknown = request.postDataJSON()
  if (typeof body !== 'object' || body === null) throw new Error('need the feedback body')
  const text: unknown = Reflect.get(body, 'text')
  const sectionId = feedbackSection(body)
  if (typeof text !== 'string') throw new Error('need feedback text')
  const received = { key: request.headers()['idempotency-key'], body }
  state.saves.push(received)
  const target = {
    artifactId: artifact,
    versionId: b1.id,
    sourceDigest,
    sourceSha256: b1.sourceHash,
    renditionSourceId: rendition.sourceId,
    renditionSha256: rendition.sha256,
    sectionId,
  }
  expect(body).toEqual({ target, text })
  if (!received.key) throw new Error('need the feedback idempotency key')
  const kept = state.keptFeedback.get(received.key) ?? {
    id: state.keptFeedback.size === 0 ? feedbackId : key(274 + state.keptFeedback.size),
    baseRequestId,
    target: { ...target, sectionSha256: sha(sectionId) },
    text,
    createdAt: new Date(Date.UTC(2026, 11, 8, 10, 0, state.keptFeedback.size)).toISOString(),
  }
  state.keptFeedback.set(received.key, kept)
  state.feedback ??= kept
  if (state.feedbackGate) await state.feedbackGate
  if (state.loseFeedbackReply) {
    state.loseFeedbackReply = false
    return route.abort()
  }
  return route.fulfill({ status: 202, json: kept })
}

type Base = Awaited<ReturnType<typeof finch>>

function terms(state: State, base: Base, id: unknown) {
  const resource = base.saved?.resource
  const selected = [...state.keptFeedback.values()].find((item) => item.id === id)
  if (state.noFreshQuote || !selected || !base.replacementBrief || !resource) return { state: 'unavailable' } as const
  return {
    state: 'ready',
    termsId: sha(JSON.stringify([selected.id, selected.target, state.changed])),
    brief,
    feedbackId: selected.id,
    target: selected.target,
    resource: { ...resource, capUsd: state.changed ? '3.500000' : '1.500000' },
  } as const
}

function start(route: Route, state: State, base: Base) {
  const request = route.request()
  const body: unknown = request.postDataJSON()
  if (typeof body !== 'object' || body === null) throw new Error('need the revision body')
  state.starts.push({ key: request.headers()['idempotency-key'], body })
  const ready = terms(state, base, Reflect.get(body, 'feedbackId'))
  if (ready.state !== 'ready' || !base.saved) return invalid(route, 503, 'unavailable')
  if (Reflect.get(body, 'termsId') !== ready.termsId) return invalid(route, 409, 'native_design_terms_changed')
  expect(body).toEqual({
    feedbackId: ready.feedbackId,
    briefRevision: brief.revision,
    decisionId: brief.decisionId,
    grantId: ready.resource.grantId,
    termsId: ready.termsId,
  })
  state.receipt ??= {
    id: revisionId,
    taskId: rootTask,
    brief,
    resource: ready.resource,
    policies: base.saved.policies,
    termsId: ready.termsId,
    sourceDigest: sha('Revised Finch source package'),
    target: ready.target,
    baseRequestId,
    feedbackId: ready.feedbackId,
  }
  if (state.loseReply) {
    state.loseReply = false
    return route.abort()
  }
  return route.fulfill({ status: 202, json: state.receipt })
}

function revisionResearch({ result, published }: State): NativeTaskDetail {
  const hasDesign = published || result === 'design-failed' || result === 'wrong-artifact'
  const value = research(hasDesign || result === 'research-unstarted')
  const detail = value.research
  if (!detail) throw new Error('no research fixture')
  const state = result === 'research-failed' ? 'failed' : value.task.state
  const html: NonNullable<NativeTaskDetail['research']>['html'] = hasDesign
    ? { state: published ? 'published' : 'failed', designTaskId: designTask }
    : { state: 'requested' }
  return {
    ...value,
    task: { ...value.task, id: rootTask, state: result === 'research-unknown' ? 'outcome_unknown' : state },
    research: {
      ...detail,
      rootTaskId: rootTask,
      html: result === 'research-unstarted' ? { state: 'not_started' } : html,
    },
  }
}

function revisionDesign({ result, published }: State): NativeTaskDetail {
  const value = designed()
  if (!value.design) throw new Error('no design fixture')
  const { publishedVersionId: _initial, ...detail } = value.design
  return {
    ...value,
    task: { ...value.task, id: designTask, state: published ? 'succeeded' : 'failed' },
    design: {
      ...detail,
      state: published ? 'published' : 'failed',
      artifactId: result === 'wrong-artifact' ? key(999) : artifact,
      researchTaskId: rootTask,
      ...(published ? { publishedVersionId: b2.id } : {}),
    },
  }
}

function reads(path: string, state: State) {
  if (path === artifactPath) {
    const reviewed = {
      ...b1,
      state: state.published ? 'superseded' : 'stable',
      renditions: [{ ...rendition, reviewState: 'reviewed' }],
    }
    return state.published ? [b2, reviewed] : [reviewed]
  }
  if (path === `${address}/revisions/${revisionId}`) return state.receipt ?? undefined
  if (path.endsWith(`/native-tasks/${rootTask}`)) return revisionResearch(state)
  if (path.endsWith(`/native-tasks/${designTask}`)) return revisionDesign(state)
  return undefined
}

function refusedRead(path: string, state: State): boolean {
  return (
    (state.refuseReceipt && path === `${address}/revisions/${revisionId}`) ||
    (state.refuseTask && path.endsWith(`/native-tasks/${rootTask}`))
  )
}

export async function revisionFixture(page: Page) {
  const base = await finch(page, { published: true })
  const state: State = {
    feedback: null,
    keptFeedback: new Map(),
    receipt: null,
    loseReply: false,
    loseFeedbackReply: false,
    feedbackGate: null,
    published: false,
    result: 'queued',
    refuseReceipt: false,
    refuseTask: false,
    noFreshQuote: false,
    changed: false,
    saves: [],
    quotes: [],
    starts: [],
  }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === `${address}/feedback`) {
        if (request.method() === 'GET') return route.fulfill({ json: [...state.keptFeedback.values()].toReversed() })
        if (base.saved) return keep(route, state, base.saved.sourceDigest)
      }
      if (path === `${address}/revision-preflight`) {
        const body: unknown = request.postDataJSON()
        if (typeof body !== 'object' || body === null) throw new Error('need the preflight body')
        state.quotes.push(body)
        const ready = terms(state, base, Reflect.get(body, 'feedbackId'))
        if (ready.state === 'ready')
          expect(body).toEqual({
            feedbackId: ready.feedbackId,
            briefRevision: brief.revision,
            decisionId: brief.decisionId,
          })
        return route.fulfill({ json: ready })
      }
      if (path === `${address}/revisions`) return start(route, state, base)
      if (refusedRead(path, state)) return invalid(route, 403, 'forbidden')
      const item = reads(path, state)
      return item === undefined ? route.fallback() : route.fulfill({ json: item })
    },
  )
  return { state, base }
}
