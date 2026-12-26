import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

/** Recover canonical publication IDs using the task ID from the signed Work 202. */
export async function readSourcedEpisodePublication(request, projectId, taskId) {
  const response = await request(`/api/v1/projects/${projectId}/native-tasks/${taskId}`)
  assert.equal(response.statusCode, 200, response.body)
  const { task, result } = response.json()
  assert.deepEqual([task.id, task.kind, task.state], [taskId, 'research', 'succeeded'])
  const markdown = result?.outputs?.filter(({ format }) => format === 'markdown')
  assert.equal(markdown?.length, 1)
  const [{ artifactVersionId, sourceId, sha256 }] = markdown
  assert.ok(task.artifactId && artifactVersionId && sourceId && sha256)
  return { outcome: 'published', taskId, artifactId: task.artifactId, versionId: artifactVersionId, sourceId, sha256 }
}

/** Read the exact report and citations through the same signed endpoints Studio uses. */
export async function readSourcedEpisodeInput(request, projectId, publication, citationA, citationB) {
  const { taskId, artifactId, versionId, sourceId, sha256, outcome } = publication
  assert.equal(outcome, 'published')
  assert.ok(taskId && artifactId && versionId && sourceId && sha256 && citationA && citationB)
  assert.notEqual(citationA, citationB)
  const artifact = '/api/v1/artifacts/' + artifactId
  const listed = await request(artifact + '/versions')
  assert.equal(listed.statusCode, 200, listed.body)
  const version = listed.json().find((item) => item.id === versionId)
  assert.ok(version)
  assert.deepEqual([version.trigger?.kind, version.trigger?.taskId], ['research', taskId])
  assert.deepEqual(
    [version.projectId, version.artifactId, version.sourceId, version.sourceHash, version.format],
    [projectId, artifactId, sourceId, sha256, 'markdown'],
  )
  assert.ok(['stable', 'superseded'].includes(version.state))
  const sources = await request(artifact + '/versions/' + versionId + '/sources')
  assert.equal(sources.statusCode, 200, sources.body)
  const cited = new Set(sources.json().sources.map((item) => item.sourceId))
  assert.ok(cited.has(citationA) && cited.has(citationB))
  return { versionId, sourceId, sha256, citationA, citationB }
}

export async function readSourcedEpisodeCitation(request, artifactId, input, sourceId) {
  assert.ok(sourceId === input.citationA || sourceId === input.citationB)
  const response = await request(
    `/api/v1/artifacts/${artifactId}/versions/${input.versionId}/sources/${sourceId}/content`,
  )
  assert.equal(response.statusCode, 200, response.body)
  const source = response.json()
  assert.equal(source.sourceId, sourceId)
  assert.equal(source.downloadUrl, null)
  assert.equal(source.byteLength, Buffer.byteLength(source.text))
  assert.equal(source.sha256, createHash('sha256').update(source.text).digest('hex'))
  return source
}

export function sourcedEpisodeStartBody(quote, sourcedInput) {
  assert.equal(quote.state, 'ready')
  const { missionRevision, decisionRevision, decisionId } = quote.brief
  return {
    missionRevision,
    decisionRevision,
    decisionId,
    grantId: quote.resource.grantId,
    termsId: quote.termsId,
    sourcedInput,
  }
}

export async function readSourcedEpisodePair(request, projectId, sessionId, input) {
  const session = `/api/v1/projects/${projectId}/explore/sessions/${sessionId}`
  const response = await request(session + '/sourced-pair')
  assert.equal(response.statusCode, 200, response.body)
  const pair = response.json()
  assert.equal(pair.projectId, projectId)
  assert.equal(pair.sessionId, sessionId)
  const [a, b] = pair.directions
  assert.ok(a?.preview && b?.preview)
  assert.equal(pair.directions.length, 2)
  assert.notEqual(a.id, b.id)
  assert.notEqual(a.preview.versionId, b.preview.versionId)
  assert.notEqual(a.preview.entrySha256, b.preview.entrySha256)
  assert.equal(pair.selectedDirectionId, b.id)
  for (const [direction, citation] of [
    [a, input.citationA],
    [b, input.citationB],
  ]) {
    assert.deepEqual(
      [
        direction.research.versionId,
        direction.research.sourceId,
        direction.research.sha256,
        direction.research.citationSourceId,
      ],
      [input.versionId, input.sourceId, input.sha256, citation],
    )
  }
  return pair
}
