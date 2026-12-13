-- CF-04. Studio can select or revoke only existing bindings explicitly registered for simulation.
-- The selection refers to the same immutable owner/project/payer epoch used by 0187. No balance or grant is created.
BEGIN;

CREATE TABLE sophia.creative_flow_simulated_resources (
 resource_id uuid PRIMARY KEY REFERENCES sophia.creative_flow_resources(id)
);

CREATE TABLE sophia.creative_flow_resource_selections (
 project_id uuid NOT NULL,
 owner_id uuid NOT NULL,
 resource_id uuid,
 membership_revision bigint NOT NULL CHECK (membership_revision>0),
 revision bigint NOT NULL CHECK (revision>0),
 PRIMARY KEY (project_id,owner_id),
 FOREIGN KEY (project_id,owner_id) REFERENCES sophia.project_members(project_id,actor_id),
 FOREIGN KEY (project_id,resource_id,owner_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id),
 FOREIGN KEY (resource_id) REFERENCES sophia.creative_flow_simulated_resources(resource_id)
);

ALTER TABLE sophia.creative_flow_simulated_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_resource_selections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_simulated_resources,sophia.creative_flow_resource_selections
 FROM PUBLIC,sophia_api,sophia_worker;

-- Keep the provider-bound queue and claim paths closed to marked simulation resources.
CREATE OR REPLACE FUNCTION sophia.creative_flow_funding_denial(r sophia.creative_flow_resources, p_now timestamptz)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN r.revoked_at IS NOT NULL THEN 'resource_revoked'
             WHEN EXISTS (SELECT 1 FROM sophia.creative_flow_simulated_resources WHERE resource_id=r.id)
               THEN 'simulated_resource'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence) IS NULL THEN 'expiry_unknown'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence)<=p_now THEN 'resource_expired'
             WHEN r.no_cash_evidence_ref IS NULL OR r.funding_limit_micros IS NULL THEN 'funding_unverified' END
$$;

CREATE FUNCTION sophia.creative_flow_simulated_status(
 r sophia.creative_flow_resources, a sophia.api_accounts, p_now timestamptz
) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN r.revoked_at IS NOT NULL THEN 'revoked'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence)<=p_now THEN 'expired'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence) IS NULL
               OR r.no_cash_evidence_ref IS NULL OR r.funding_limit_micros IS NULL
               OR a.provenance<>'owner_declared' THEN 'unknown'
             ELSE 'eligible' END
$$;

CREATE FUNCTION sophia.read_creative_flow_resource_selection(p_project uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object(
   'projectId',m.project_id, 'mode','simulation', 'selectionRevision',m.revision::text||':'||coalesce(s.revision::text,'0'),
   'connectedResourceId',CASE WHEN s.membership_revision=m.revision THEN s.resource_id END,
   'resources',coalesce(details.resources,'[]'::jsonb))
 FROM sophia.project_members m
 JOIN sophia.projects p ON p.id=m.project_id AND p.archived_at IS NULL
 LEFT JOIN sophia.creative_flow_resource_selections s ON (s.project_id,s.owner_id)=(m.project_id,m.actor_id)
 CROSS JOIN LATERAL (
   SELECT jsonb_agg(jsonb_build_object(
     'resourceId',r.id, 'provider','openai', 'organization',r.provider_org, 'providerProject',r.provider_project,
     'payer',a.label, 'model','gpt-6-luna', 'allowedTools','[]'::jsonb, 'status',status.value,
     'fundingEvidence',CASE WHEN r.no_cash_evidence_ref IS NOT NULL AND r.funding_limit_micros IS NOT NULL
       AND a.provenance='owner_declared' THEN 'verified_simulated' ELSE 'unknown' END,
     'expiresAt',sophia.creative_flow_expiry(r.expiry_evidence),
     'capMicros',CASE WHEN r.no_cash_evidence_ref IS NOT NULL AND r.funding_limit_micros IS NOT NULL
       AND a.provenance='owner_declared'
       THEN least(r.funding_limit_micros,(a.total_cap_usd*1000000)::bigint) END)
     ORDER BY r.provider_org,r.provider_project,r.id) AS resources
   FROM sophia.creative_flow_resources r
   JOIN sophia.creative_flow_simulated_resources sim ON sim.resource_id=r.id
   JOIN sophia.api_accounts a ON (a.id,a.owner_id)=(r.account_id,r.owner_id)
   CROSS JOIN LATERAL (SELECT sophia.creative_flow_simulated_status(r,a,statement_timestamp()) AS value) status
   WHERE (r.project_id,r.owner_id)=(m.project_id,m.actor_id)
 ) details
 WHERE (m.project_id,m.actor_id)=(p_project,sophia.actor_id()) AND m.active AND m.role IN ('admin','editor')
$$;

-- Take the project lock first, as in 0187. The revision combines the current member epoch and selection version.
-- A stale connect or revoke cannot replace a newer choice, even after removing and restoring membership.
CREATE FUNCTION sophia.change_creative_flow_resource_selection(
 p_project uuid,p_resource uuid,p_action text,p_revision text
) RETURNS TABLE(result text, view jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); member_rev bigint; selection_rev bigint; selected uuid;
 binding sophia.creative_flow_resources; payer sophia.api_accounts;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;
 SELECT m.revision INTO member_rev FROM sophia.project_members m
 WHERE (m.project_id,m.actor_id)=(p_project,actor) AND m.active AND m.role IN ('admin','editor') FOR SHARE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;

 SELECT s.revision, CASE WHEN s.membership_revision=member_rev THEN s.resource_id END
 INTO selection_rev,selected FROM sophia.creative_flow_resource_selections s
 WHERE (s.project_id,s.owner_id)=(p_project,actor);
 selection_rev:=coalesce(selection_rev,0);
 IF p_revision IS DISTINCT FROM (member_rev::text||':'||selection_rev::text) THEN
   RETURN QUERY SELECT 'stale',NULL::jsonb; RETURN;
 END IF;

 SELECT r.* INTO binding FROM sophia.creative_flow_resources r
 JOIN sophia.creative_flow_simulated_resources sim ON sim.resource_id=r.id
 WHERE (r.project_id,r.id,r.owner_id)=(p_project,p_resource,actor) FOR UPDATE OF r FOR SHARE OF sim;
 IF NOT FOUND THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;

 IF p_action='connect' THEN
   SELECT a.* INTO STRICT payer FROM sophia.api_accounts a
   WHERE (a.id,a.owner_id)=(binding.account_id,actor) FOR SHARE;
   IF sophia.creative_flow_simulated_status(binding,payer,clock_timestamp())<>'eligible' THEN
     RETURN QUERY SELECT 'ineligible',NULL::jsonb; RETURN;
   END IF;
   selected:=p_resource;
 ELSIF p_action='revoke' AND selected=p_resource AND binding.revoked_at IS NULL THEN
   UPDATE sophia.creative_flow_resources SET revoked_at=clock_timestamp() WHERE id=p_resource;
   selected:=NULL;
 ELSE
   RETURN QUERY SELECT 'ineligible',NULL::jsonb; RETURN;
 END IF;

 INSERT INTO sophia.creative_flow_resource_selections(project_id,owner_id,resource_id,membership_revision,revision)
 VALUES (p_project,actor,selected,member_rev,selection_rev+1)
 ON CONFLICT (project_id,owner_id) DO UPDATE SET
   resource_id=excluded.resource_id,membership_revision=excluded.membership_revision,revision=excluded.revision;
 RETURN QUERY SELECT 'changed',sophia.read_creative_flow_resource_selection(p_project);
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_simulated_status(sophia.creative_flow_resources,sophia.api_accounts,timestamptz),
 sophia.read_creative_flow_resource_selection(uuid),sophia.change_creative_flow_resource_selection(uuid,uuid,text,text)
 FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_creative_flow_resource_selection(uuid),
 sophia.change_creative_flow_resource_selection(uuid,uuid,text,text) TO sophia_api;

COMMIT;
