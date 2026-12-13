import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  asErrorBody,
  ContractViolation,
  isCursorAdvance,
  parseFrame,
  parseMediaAssignmentBatch,
  parseNativeTaskDetail,
  parseProjectCreated,
  parseReceipt,
  parseSnapshot,
  parseWorkSourceExcerpt,
} from './validate.ts'

const P = '6f1f3a52-4b8e-4c62-9d7e-0a1b2c3d4e5f'
const G = '0c5e9b1a-2d3f-4a6b-8c7d-9e0f1a2b3c4d'

const snapshot = {
  projectId: P,
  title: 'Sophia',
  cursor: '12',
  missionRevision: 1,
  audienceRevision: 1,
  eligibilityRevision: 1,
  goals: [],
  resources: [],
  humanActions: [],
  artifacts: [],
  sharedFocus: null,
  room: {
    id: G,
    revision: 1,
    inputActorId: null,
    mode: 'invoked',
    sophia: {
      exchangeId: null,
      exchange: 'none',
      pauseReason: null,
      voice: 'not_connected',
      inputActorId: null,
      inputEpoch: null,
      playbackEpoch: null,
      observationEpoch: null,
      allowVision: false,
      looking: null,
      reason: null,
      reportedAt: null,
    },
  },
  lobby: [],
  sessions: [],
  discussion: [],
  work: [],
}
const receipt = {
  commandId: G,
  projectId: P,
  cursor: '13',
  stage: 'admitted',
  goalId: G,
  goalRevision: 1,
  authorityEpoch: 1,
}
const event = {
  eventId: G,
  projectId: P,
  sequence: '13',
  type: 'command.admitted',
  occurredAt: '2026-09-24T18:00:00.000Z',
  entityType: 'command',
  entityId: G,
  entityRevision: 1,
  references: [],
  summaryCode: 'review_requested',
}

const workGitHubCoordinates = {
  repositoryId: '1386374983',
  commitSha: '6e06ddd870221dc0360d807a664ad8193578eb2a',
  path: 'apps/studio/src/api/conversation.ts',
  startLine: 28,
  endLine: 34,
  fetchedAt: '2026-12-05T22:42:28.859Z',
  permalink:
    'https://github.com/davidelaverga/Sophia/blob/6e06ddd870221dc0360d807a664ad8193578eb2a/apps/studio/src/api/conversation.ts#L28-L34',
}
const contentsProvenance = { connectionId: G, blobSha: '5002090855b58bd0212c14b846b7f8a8b743e148', httpStatus: 200 }
const workExcerpt = 'export const requestRendition = ('

/** The ContractViolation a parse throws, for asserting on its details. */
function violation(parse: () => unknown): ContractViolation {
  try {
    parse()
  } catch (err: unknown) {
    if (err instanceof ContractViolation) return err
    throw err
  }
  throw new Error('expected a ContractViolation')
}

describe('@sophia/contracts/validate', () => {
  it('accepts a synthetic Work source and rejects each Contents-only receipt field', () => {
    const github = { ...workGitHubCoordinates, provider: 'synthetic_github_v1' }
    const response = { github, excerpt: workExcerpt }
    assert.deepEqual(parseWorkSourceExcerpt(response), response)
    for (const [field, value] of Object.entries(contentsProvenance)) {
      assert.throws(
        () => parseWorkSourceExcerpt({ ...response, github: { ...github, [field]: value } }),
        ContractViolation,
        field,
      )
    }
  })

  for (const provider of ['github_contents_loopback_v1', 'github_contents_public_https_v1']) {
    it(`requires every Contents receipt field for ${provider}`, () => {
      const github = { ...workGitHubCoordinates, provider, ...contentsProvenance }
      const response = { github, excerpt: workExcerpt }
      assert.deepEqual(parseWorkSourceExcerpt(response), response)
      for (const field of Object.keys(contentsProvenance)) {
        const incomplete = Object.fromEntries(Object.entries(github).filter(([name]) => name !== field))
        const error = violation(() => parseWorkSourceExcerpt({ ...response, github: incomplete }))
        assert.ok(error.issues.includes(field), field)
      }
    })
  }

  it('returns values that match the contract unchanged', () => {
    assert.deepEqual(parseSnapshot(snapshot), snapshot)
    assert.deepEqual(parseReceipt(receipt), receipt)
    assert.deepEqual(parseProjectCreated({ projectId: P, cursor: '0' }), { projectId: P, cursor: '0' })
  })

  it('reads every native run stage inside the Studio snapshot without stripping result or reason', () => {
    const run = { runId: P, taskId: G, goalId: G, attemptId: G, revision: 3 }
    const result = {
      sessionId: P,
      directionId: G,
      versionId: G,
      entrySha256: '1'.repeat(64),
      manifestSha256: '2'.repeat(64),
      packageSha256: '3'.repeat(64),
    }
    const open = ['queued', 'running', 'stopping', 'stopped', 'outcome_unknown'].map((stage) => ({ ...run, stage }))
    const reasons = ['completed_without_result', 'runtime_ended', 'authority_lost', 'result_unavailable']
    const ended = reasons.map((reason) => ({ ...run, stage: 'ended_without_result', reason }))
    const accounting = { state: 'unverified', heldUsd: '0.050000' }
    const child = {
      ...run,
      stage: 'draft_ready',
      result: { ...result, parentVersionId: P, lineageRevision: 2 },
      accounting,
    }
    const valid = {
      ...snapshot,
      nativeInteractiveRuns: [...open, ...ended, { ...run, stage: 'draft_ready', result, accounting }, child],
    }
    assert.deepEqual(parseSnapshot(structuredClone(valid)), valid)
    assert.deepEqual(parseSnapshot(structuredClone(snapshot)), snapshot)
    for (const invalid of [
      { ...run, stage: 'draft_ready', accounting },
      { ...run, stage: 'draft_ready', result },
      { ...run, stage: 'ended_without_result' },
      { ...run, stage: 'running', result },
      { ...run, stage: 'draft_ready', result, accounting, reason: reasons[0] },
      { ...child, result: { ...result, parentVersionId: P } },
      { ...child, result: { ...result, lineageRevision: 2 } },
    ]) {
      assert.throws(() => parseSnapshot({ ...snapshot, nativeInteractiveRuns: [invalid] }), ContractViolation)
    }
  })

  it('rejects what a cast would have let through', () => {
    const cases: Array<[string, () => unknown, RegExp]> = [
      ['missing field', () => parseSnapshot({ ...snapshot, goals: undefined }), /goals/],
      ['numeric cursor', () => parseReceipt({ ...receipt, cursor: 13 }), /\/cursor must be string/],
      ['cursor with a leading zero', () => parseProjectCreated({ projectId: P, cursor: '01' }), /\/cursor/],
      [
        'non-uuid id',
        () => parseProjectCreated({ projectId: 'p-1', cursor: '0' }),
        /\/projectId must match format "uuid"/,
      ],
      ['unknown stage', () => parseReceipt({ ...receipt, stage: 'done' }), /\/stage/],
      ['revision below 1', () => parseReceipt({ ...receipt, goalRevision: 0 }), /\/goalRevision/],
      ['not an object', () => parseSnapshot('<html>'), /must be object/],
    ]
    for (const [name, parse, issue] of cases) {
      const err = violation(parse)
      assert.match(err.issues, issue, name)
    }
    assert.equal(violation(() => parseSnapshot(null)).schema, 'Snapshot')
  })

  it('drops a property it doesn’t know: what a newer API adds reads as the shape this reader knows', () => {
    // A Studio still open from before a deploy reads the new API (Luis: «haz que el Studio tolere campos
    // desconocidos»). It keeps what it knows and drops the rest, at any depth, so nothing unknown is sent back either.
    const message = {
      id: G,
      actorId: G,
      intent: 'discuss',
      origin: 'composer',
      text: 'Can we start with the checklist?',
      sourceId: G,
      sha256: 'a'.repeat(64),
      createdAt: '2026-09-24T18:00:00.000Z',
    }
    const later = { ...snapshot, futureField: 1, discussion: [{ ...message, mood: 'curious' }] }
    const read = parseSnapshot(later)
    assert.equal('futureField' in read, false)
    assert.equal(Object.keys(read.discussion[0] ?? {}).includes('mood'), false, 'a nested addition is dropped too')
    assert.deepEqual(parseReceipt({ ...receipt, actorId: G }), receipt)
  })

  it('still refuses what breaks the shape it knows, whatever is added beside it', () => {
    assert.match(
      violation(() => parseReceipt({ ...receipt, actorId: G, cursor: 13 })).issues,
      /\/cursor must be string/,
    )
    assert.match(violation(() => parseReceipt({ ...receipt, extra: 1, goalId: undefined })).issues, /goalId/)
  })

  it('reads research work and Markdown reports, and an unknown task kind only where readers tolerate it (A11)', () => {
    const sha = 'a'.repeat(64)
    const task = {
      id: G,
      kind: 'research',
      goalId: G,
      attemptId: G,
      commandId: G,
      actorId: G,
      state: 'succeeded',
      phase: 'result_ready',
      createdAt: '2026-10-01T09:00:00.000Z',
      contextSourceId: G,
      inputSourceIds: [],
      resultSourceId: G,
      reason: null,
      artifactId: P,
    }
    const report = {
      id: G,
      artifactId: P,
      projectId: P,
      parentId: null,
      sourceId: G,
      sourceHash: sha,
      state: 'stable',
      previewId: null,
      format: 'markdown',
      exportEditability: 'source_editable',
      title: 'Sandboxed PDF rendering on managed hosts',
      versionNumber: 2,
      createdAt: '2026-10-01T09:20:00.000Z',
      renditions: [
        { format: 'pdf', sourceId: G, sha256: sha, byteLength: 1024, mime: 'application/pdf', pageCount: 4 },
      ],
    }
    const withWork = { ...snapshot, work: [task], artifacts: [report] }
    assert.deepEqual(parseSnapshot(withWork), withWork)
    assert.match(
      violation(() => parseSnapshot({ ...withWork, work: [{ ...task, kind: 'slide_deck' }] })).issues,
      /kind/,
    )

    const output = { artifactVersionId: G, format: 'pdf', sourceId: G, sha256: sha, byteLength: 1024, limitations: [] }
    const detail = {
      task,
      instruction: 'Compare the hosts.',
      result: {
        sourceId: G,
        sha256: sha,
        markdown: '# Report',
        provider: 'openai',
        model: 'gpt-6.1-sol',
        inputTokens: 1200,
        outputTokens: 300,
        capturedAt: '2026-10-01T09:20:00.000Z',
        cacheReadTokens: 900,
        outputs: [output],
      },
    }
    assert.deepEqual(parseNativeTaskDetail(detail), detail)

    const assignment = {
      exchangeId: G,
      projectId: P,
      roomId: G,
      state: 'open',
      pauseReason: null,
      inputEpoch: 1,
      inputActorId: null,
      playbackEpoch: 1,
      observationEpoch: 1,
      allowVision: false,
      looking: null,
      roomRevision: 1,
      quiesceRequestId: null,
      roomToken: null,
      results: [
        { taskId: G, resultRevision: 1, kind: 'research' },
        { taskId: P, resultRevision: 1, kind: 'slide_deck' },
      ],
      missionRevision: 1,
      ledgerRevision: 1,
      eligibilityRevision: 1,
    }
    const batch = { assignments: [assignment], version: sha }
    assert.deepEqual(parseMediaAssignmentBatch(batch), batch, 'an unknown kind never fails the batch')
    const odd = { ...assignment, results: [{ taskId: G, resultRevision: 1, kind: 'Not A Kind' }] }
    assert.match(violation(() => parseMediaAssignmentBatch({ ...batch, assignments: [odd] })).issues, /kind/)
  })

  it('reads an error body only when it is one', () => {
    const body = { code: 'forbidden', message: 'Not permitted', requestId: G, retry: 'never' }
    assert.deepEqual(asErrorBody(body), body)
    assert.equal(asErrorBody({ code: 'forbidden' }), null)
    assert.equal(asErrorBody({ ...body, retry: 'always' }), null)
    assert.equal(asErrorBody('Bad Gateway'), null)
  })

  it('parses stream frames as Event or CursorAdvance, and nothing else', () => {
    const advance = { projectId: P, type: 'cursor.advanced', sequence: '14' }
    assert.deepEqual(parseFrame(event), event)
    assert.equal(isCursorAdvance(parseFrame(advance)), true)
    assert.equal(isCursorAdvance(parseFrame(event)), false)
    assert.deepEqual(parseFrame({ ...advance, eventId: G }), advance, 'a field it doesn’t know is dropped')
    assert.match(violation(() => parseFrame({ ...event, occurredAt: 'yesterday' })).issues, /date-time/)
    assert.equal(violation(() => parseFrame({ ...event, sequence: undefined })).schema, 'Event')
  })
})
