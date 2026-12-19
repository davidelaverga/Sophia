-- A96 Work egress is checked after the serialized project decision, including after any lock wait.
BEGIN;

CREATE OR REPLACE FUNCTION sophia.interactive_work_egress_current(e sophia.interactive_work_egress) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 WITH decision AS MATERIALIZED (SELECT clock_timestamp() AS checked_at)
 SELECT e.id IS NOT NULL AND e.revoked_at IS NULL AND e.expires_at>decision.checked_at
 AND EXISTS(SELECT 1 FROM sophia.conversations c JOIN sophia.projects p ON p.id=c.project_id
  JOIN sophia.project_members m ON (m.project_id,m.actor_id)=(c.project_id,e.actor_id)
  JOIN sophia.conversation_settings s ON s.project_id=c.project_id
  WHERE (c.project_id,c.id)=(e.project_id,e.conversation_id) AND c.state='open' AND c.title IS NOT NULL
   AND p.archived_at IS NULL AND p.audience_revision=e.audience_revision
   AND m.active AND m.role IN ('editor','admin') AND s.state='enabled')
 AND EXISTS(SELECT 1 FROM sophia.conversation_grants g
  JOIN sophia.conversation_grant_subjects s USING(project_id,lineage_id)
  JOIN sophia.runtime_instances rt ON (rt.project_id,rt.id)=(g.project_id,e.runtime_id)
  WHERE (g.project_id,g.lineage_id,g.grant_revision,g.route_id,g.owner_resource_ref)=
   (e.project_id,e.grant_lineage,e.grant_revision,e.route_id,e.owner_resource_ref)
   AND g.current AND g.state='enabled' AND g.expires_at>decision.checked_at AND g.execution='native'
   AND s.actor_id=e.actor_id AND rt.state='active'
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(rt.roles) x
    WHERE x->>'id'='sophia-conversation-v1' AND x->>'route'=g.route_id
     AND (NOT x ? 'executor' OR x->'executor'='{"execution":"native"}'::jsonb)))
 FROM decision
$$;

COMMIT;
