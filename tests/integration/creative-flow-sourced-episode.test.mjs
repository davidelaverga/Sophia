import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { managedExplorePreviewReader } from '../../apps/api/src/routes/managed-explore.ts'
import { createPrototypePreviewContentHandler } from '../../apps/api/src/routes/prototype-preview-content.ts'
import { markManagedExplorePreviewServed } from '../../packages/persistence/src/index.ts'
import { installedFixture, artifacts } from '../../apps/worker/src/creative-flow-research-installed.fixture.mjs'
import { releaseSourcedResearch } from '../../scripts/creative-flow-sourced-release.mjs'
import {
  readSourcedEpisodeCitation,
  readSourcedEpisodeInput,
  readSourcedEpisodePublication,
  readSourcedEpisodePair,
  sourcedEpisodeStartBody,
} from './creative-flow-sourced-episode.mjs'
import {
  acceptSourcedEpisodeBrief,
  publishSourcedEpisodeResearch,
  sha,
} from './creative-flow-sourced-episode-research.mjs'
import {
  prepareSourcedPrototype,
  prototypePins,
  retainSourcedEpisodePair,
} from './creative-flow-sourced-episode-prototype.mjs'

test(
  'installed signed funded Work Research publishes the report used by two distinct sourced native designs',
  {
    timeout: 80_000,
    skip: !artifacts
      ? 'Verified installed runtime artifact required'
      : process.env.SOPHIA_DISPOSABLE_DATABASE_URL
        ? false
        : 'Disposable PostgreSQL is required',
  },
  async (t) => {
    const dbUrl = new URL(process.env.SOPHIA_DISPOSABLE_DATABASE_URL)
    const socket = dbUrl.searchParams.get('host')
    assert.ok(
      ['127.0.0.1', 'localhost', '[::1]'].includes(dbUrl.hostname) &&
        (!socket || socket.startsWith('/private/tmp/') || socket.startsWith('/tmp/')),
      'Use isolated loopback PostgreSQL',
    )
    const root = mkdtempSync(join(tmpdir(), 'sophia-installed-sourced-episode-'))
    let fixture
    t.after(async () => {
      try {
        await fixture?.runtime.stop()
      } finally {
        rmSync(root, { force: true, recursive: true })
      }
    })
    fixture = await installedFixture(t, root, '', 'pair')
    const { world } = fixture
    const finchMeter = new URL('../../db/migrations/0205_creative_flow_finch_metering.sql', import.meta.url)
    await world.owner.query(await readFile(finchMeter, 'utf8'))
    const { projectId, ownerId } = world.policy
    const directionId = randomUUID()
    const brief = await acceptSourcedEpisodeBrief(world, prototypePins(directionId))
    const { publication, citations, text } = await publishSourcedEpisodeResearch(fixture, brief)
    const native = await prepareSourcedPrototype(t, world, brief)
    const { request, grantId } = native
    const recovered = await readSourcedEpisodePublication(request, projectId, publication.taskId)
    for (const [name, value] of Object.entries(recovered)) assert.equal(value, publication[name])
    const input = await readSourcedEpisodeInput(request, projectId, recovered, ...citations)
    for (const [index, citation] of citations.entries()) {
      const source = await readSourcedEpisodeCitation(request, recovered.artifactId, input, citation)
      assert.ok(source.text.includes(brief.facts[index]))
    }
    const path = `/api/v1/projects/${projectId}/native-interactive-runs`
    const quote = await request(path + '/preflight')
    assert.equal(quote.statusCode, 200, quote.body)
    const payload = sourcedEpisodeStartBody(quote.json(), input)
    assert.equal(payload.grantId, grantId)
    const eligible = async () => {
      const response = await request(path + '/sourced-eligibility', { grantId, sourcedInput: input })
      assert.equal(response.statusCode, 200, response.body)
      return response.json().eligible
    }
    assert.equal(await eligible(), false)
    const key = randomUUID()
    assert.equal((await request(path, payload, key)).statusCode, 422)
    const approval = {
      projectId,
      actorId: ownerId,
      conversationId: world.conversationId,
      grantId,
      taskId: publication.taskId,
      artifactId: publication.artifactId,
      versionId: input.versionId,
      sourceId: input.sourceId,
      reportSha256: input.sha256,
      citationA: input.citationA,
      citationB: input.citationB,
      approvalRef: randomUUID(),
    }
    await assert.rejects(releaseSourcedResearch(world.api, approval), /provisioning authority/)
    for (const mismatch of [
      { grantId: randomUUID() },
      { taskId: randomUUID() },
      { citationB: randomUUID() },
      { versionId: randomUUID() },
      { reportSha256: '0'.repeat(64) },
      { conversationId: randomUUID() },
    ]) {
      await assert.rejects(
        releaseSourcedResearch(world.owner, { ...approval, ...mismatch }),
        /approved Research report/,
      )
    }
    assert.equal(await eligible(), false)
    const release = await releaseSourcedResearch(world.owner, approval)
    assert.deepEqual(await releaseSourcedResearch(world.owner, approval), release)
    assert.equal(release.grantId, grantId)
    assert.equal(release.sha256, input.sha256)
    assert.equal(await eligible(), true)
    assert.equal((await request(path, payload, key, native.outsiderToken)).statusCode, 403)

    const [start, replay] = await Promise.all([request(path, payload, key), request(path, payload, key)])
    assert.equal(start.statusCode, 202, start.body)
    assert.equal(replay.statusCode, 202, replay.body)
    const run = start.json()
    assert.deepEqual(replay.json(), run)
    assert.equal(run.actorId, ownerId)
    const { sessionId } = await retainSourcedEpisodePair(world, native, run, input, text, directionId)
    const pair = await readSourcedEpisodePair(request, projectId, sessionId, input)
    assert.equal(pair.selectedDirectionId, directionId)
    const session = `/api/v1/projects/${projectId}/explore/sessions/${sessionId}`
    const content = createPrototypePreviewContentHandler({
      previewOrigin: 'https://finch-fictional.invalid',
      studioOrigin: 'https://studio-finch-fictional.invalid',
      readPermit: managedExplorePreviewReader(world.api, null),
      recordServed: (token) => markManagedExplorePreviewServed(world.api, token),
    })
    const previews = []
    for (const { preview } of pair.directions) {
      const permit = await request(`${session}/versions/${preview.versionId}/preview-permits`, {
        entrySha256: preview.entrySha256,
        manifestSha256: preview.manifestSha256,
      })
      assert.equal(permit.statusCode, 200, permit.body)
      const { url } = permit.json()
      const served = await content(new Request(url))
      assert.equal(served.status, 200)
      assert.equal(sha(await served.text()), preview.entrySha256)
      previews.push(url)
    }
    const { rows } = await world.owner.query(
      `
    SELECT (SELECT count(*)::int FROM sophia.native_interactive_runs WHERE project_id=$1) AS prototypes,
     (SELECT count(*)::int FROM sophia.creative_flow_research_sends WHERE (project_id,task_id)=($1,$2)) AS research_sends,
     (SELECT settled_micros::int FROM sophia.creative_flow_operations WHERE (project_id,live_work_id)=($1,$2)) AS research_micros
  `,
      [projectId, publication.taskId],
    )
    assert.deepEqual(rows[0], { prototypes: 1, research_sends: 6, research_micros: 6138 })
    await world.owner.query(
      'UPDATE sophia.native_interactive_source_releases SET revoked_at=clock_timestamp() WHERE (project_id,id)=($1,$2)',
      [projectId, release.releaseId],
    )
    assert.equal(await eligible(), false)
    assert.equal((await request(session + '/sourced-pair')).statusCode, 404)
    for (const url of previews) assert.equal((await content(new Request(url))).status, 404)
    await assert.rejects(releaseSourcedResearch(world.owner, approval), /read back/)
    t.diagnostic(
      JSON.stringify({
        projectId,
        conversationId: world.conversationId,
        taskId: publication.taskId,
        reportVersionId: input.versionId,
        citationIds: citations,
        grantId,
        releaseId: release.releaseId,
        nativeRunId: run.id,
        sessionId,
        versionIds: pair.directions.map(({ preview }) => preview.versionId),
        researchSends: 6,
        researchMicros: 6138,
        revokedPairStatus: 404,
      }),
    )
  },
)
