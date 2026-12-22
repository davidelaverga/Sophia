// Operator-only issuance through the existing grant-scoped release table.
// The caller supplies the provisioning client and an independently approved receipt.
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u
const sha256 = /^[a-f0-9]{64}$/u

const exactPublication = `
 SELECT v.source_id
 FROM sophia.creative_flow_research_runs run
 JOIN sophia.creative_flow_operations op ON op.id=run.operation_id
 JOIN sophia.jobs j ON (j.project_id,j.id)=(run.project_id,run.task_id)
 JOIN sophia.artifact_versions v ON (v.project_id,v.job_id,v.artifact_id)=(j.project_id,j.id,j.artifact_id)
 JOIN sophia.source_objects s ON (s.project_id,s.id,s.sha256)=(v.project_id,v.source_id,v.source_hash)
 JOIN sophia.source_texts t ON (t.project_id,t.source_id)=(s.project_id,s.id)
 JOIN sophia.projects p ON p.id=run.project_id
 JOIN sophia.project_revisions pr ON (pr.project_id,pr.revision)=(p.id,p.mission_revision)
 JOIN sophia.conversations c ON (c.project_id,c.id)=(run.project_id,run.conversation_id)
 JOIN sophia.saved_conversation_inputs input ON (input.project_id,input.id,input.conversation_id,input.actor_id)=
  (run.project_id,run.input_id,run.conversation_id,op.actor_id)
 JOIN sophia.conversation_messages message ON (message.project_id,message.id)=(input.project_id,input.message_id)
 JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(p.id,op.actor_id,op.membership_revision)
 JOIN sophia.native_interactive_grants q ON (q.project_id,q.actor_id)=(p.id,op.actor_id)
 JOIN sophia.runtime_instances i ON (i.project_id,i.id)=(q.project_id,q.runtime_id)
 WHERE (run.project_id,run.conversation_id,op.actor_id,q.id,run.task_id,v.artifact_id,v.id,v.source_id,v.source_hash)=
  ($1,$2,$3,$4,$5,$6,$7,$8,$9)
  AND p.archived_at IS NULL AND c.state='open' AND m.active AND m.role IN ('editor','admin')
  AND message.withdrawn_at IS NULL AND sha256(convert_to(message.body,'UTF8'))=run.question_sha256
  AND pr.frame->>'decisionId'=run.brief_decision_id::text
  AND sophia.creative_flow_live_research_scope(p.id,run.brief_decision_id)=run.scope_sha256
  AND (op.project_id,op.live_work_id,op.stage,op.live_route,op.state)=
   (p.id,j.id,'research','creative-flow-research-model-v1','settled')
  AND q.revoked_at IS NULL AND q.egress_revoked_at IS NULL AND sophia.native_interactive_qualified(q,i)
  AND j.kind='research' AND j.state='succeeded' AND v.checks_passed AND v.state IN ('stable','superseded')
  AND v.trigger->>'kind'='research' AND v.trigger->>'taskId'=j.id::text
  AND s.scope='project' AND s.eligible AND s.state='ready' AND split_part(lower(s.mime),';',1)='text/markdown'
  AND s.byte_length=octet_length(t.body) AND s.byte_length BETWEEN 1 AND 262144
  AND s.sha256=encode(sha256(convert_to(t.body,'UTF8')),'hex') AND NOT sophia.source_withdrawn(p.id,s.id)
  AND 2=(SELECT count(*) FROM sophia.source_dependencies dep
    JOIN sophia.source_objects root ON (root.project_id,root.id)=(dep.project_id,dep.source_id)
    WHERE (dep.project_id,dep.derived_source_id)=(p.id,s.id)
      AND dep.source_id=ANY(ARRAY[$10,$11]::uuid[]) AND root.scope='project' AND root.eligible AND root.state='ready')
 FOR SHARE OF q, m
`

/** Call only after an operator has verified the independent approval against the returned signed receipts. */
export async function releaseSourcedResearch(pool, approval) {
  const {
    projectId,
    conversationId,
    actorId,
    grantId,
    taskId,
    artifactId,
    versionId,
    sourceId,
    reportSha256,
    citationA,
    citationB,
    approvalRef,
  } = approval
  const ids = [projectId, conversationId, actorId, grantId, taskId, artifactId, versionId, sourceId]
  if (
    ![...ids, citationA, citationB, approvalRef].every((id) => typeof id === 'string' && uuid.test(id)) ||
    typeof reportSha256 !== 'string' ||
    !sha256.test(reportSha256) ||
    citationA === citationB
  )
    throw new Error('An exact sourced Research approval is required')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows: authority } = await client.query(`
      SELECT current_user=session_user AND current_user=pg_get_userbyid(relowner)
        AND sophia.actor_id() IS NULL AS operator
      FROM pg_class WHERE oid='sophia.native_interactive_source_releases'::regclass
    `)
    if (authority[0]?.operator !== true) throw new Error('Existing operator provisioning authority is required')
    await client.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [projectId])
    const match = await client.query(exactPublication, [...ids, reportSha256, citationA, citationB])
    if (match.rowCount !== 1) throw new Error('The approved Research report or native grant is unavailable')
    await client.query(
      `
      INSERT INTO sophia.native_interactive_source_releases(project_id,grant_id,source_id,source_sha256,release_evidence_ref)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id,grant_id,source_id) DO NOTHING
    `,
      [projectId, grantId, sourceId, reportSha256, approvalRef],
    )
    const { rows } = await client.query(
      `
      SELECT id AS "releaseId", project_id AS "projectId", grant_id AS "grantId",
        source_id AS "sourceId", source_sha256 AS sha256, release_evidence_ref AS "approvalRef"
      FROM sophia.native_interactive_source_releases
      WHERE (project_id,grant_id,source_id,source_sha256,release_evidence_ref)=($1,$2,$3,$4,$5)
        AND revoked_at IS NULL
    `,
      [projectId, grantId, sourceId, reportSha256, approvalRef],
    )
    if (!rows[0]) throw new Error('The exact approved release could not be read back')
    await client.query('COMMIT')
    return rows[0]
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
