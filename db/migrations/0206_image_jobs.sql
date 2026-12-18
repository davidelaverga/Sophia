-- S1-06 slice 1b (docs/plans/s1-06-image-jobs.md): image jobs on the deployment's Google key. Davide (18 Dec 2026): the
-- key is already held by the deployment, so no project registers a key and nobody confirms an allowance for now; what
-- each job costs is still recorded, so a cap can be added later without changing a job.
-- * The API runs the jobs (it alone holds the byte store credential, D5): claim, mark sent, send, store, settle.
-- * Prices are a reviewed table; a job reserves count x the price of its size, and settles to the price of each image
--   kept. A job that may have been billed without an answer (outcome_unknown) keeps its whole reservation.
-- * A job is sent at most once: it is marked sent before the request leaves, so a lease lost afterwards makes it
--   outcome_unknown, never pending again.
-- * A brief given as text becomes an inline project source; candidates are write-once source objects; an edit records
--   its original.
BEGIN;

CREATE TABLE sophia.image_prices (
 revision text NOT NULL CHECK(revision ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
 model text NOT NULL CHECK(model ~ '^[a-z0-9][a-z0-9.-]{0,79}$'),
 image_size text NOT NULL CHECK(image_size IN ('1K','2K','4K')),
 micros_per_image integer NOT NULL CHECK(micros_per_image BETWEEN 1 AND 2000000),
 PRIMARY KEY(revision,model,image_size)
);
-- Google's paid-tier list prices read 18 Dec 2026. Nano Banana 3 is computed from its token rate ($30 per 1M image
-- output tokens); gemini-3.1-flash-image is Google's per-image figure.
INSERT INTO sophia.image_prices(revision,model,image_size,micros_per_image) VALUES
 ('2026-12-18','gemini-nano-banana-3','1K',33600),('2026-12-18','gemini-nano-banana-3','2K',50400),
 ('2026-12-18','gemini-nano-banana-3','4K',113000),
 ('2026-12-18','gemini-3.1-flash-image','1K',67000),('2026-12-18','gemini-3.1-flash-image','2K',101000),
 ('2026-12-18','gemini-3.1-flash-image','4K',151000);

CREATE TABLE sophia.image_jobs (
 project_id uuid NOT NULL, job_id uuid NOT NULL, actor_id uuid NOT NULL, price_revision text NOT NULL,
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 160),
 request jsonb NOT NULL CHECK(jsonb_typeof(request)='object' AND octet_length(request::text)<=8192),
 model text NOT NULL, image_size text NOT NULL CHECK(image_size IN ('1K','2K','4K')),
 output_count integer NOT NULL CHECK(output_count BETWEEN 1 AND 4),
 brief_source_id uuid NOT NULL,
 reserved_micros bigint NOT NULL CHECK(reserved_micros>0),
 settled_micros bigint CHECK(settled_micros>=0),
 claims integer NOT NULL DEFAULT 0 CHECK(claims BETWEEN 0 AND 3),
 sent_at timestamptz, settled_at timestamptz,
 provider_interaction_id text CHECK(provider_interaction_id IS NULL OR length(provider_interaction_id)<=200),
 outcome text CHECK(outcome IN ('images','refused','http_error','outcome_unknown','cancelled')),
 usage jsonb CHECK(usage IS NULL OR (jsonb_typeof(usage)='object' AND octet_length(usage::text)<=4096)),
 created_at timestamptz NOT NULL DEFAULT now(),
 admitted_order bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 PRIMARY KEY(project_id,job_id),
 UNIQUE(project_id,actor_id,idempotency_key),
 FOREIGN KEY(project_id,job_id) REFERENCES sophia.jobs(project_id,id),
 FOREIGN KEY(project_id,brief_source_id) REFERENCES sophia.source_objects(project_id,id),
 CHECK((settled_at IS NULL)=(outcome IS NULL)), CHECK((settled_at IS NULL)=(settled_micros IS NULL))
);
CREATE INDEX jobs_pending_images ON sophia.jobs(available_at,id) WHERE kind='image' AND state='pending';

CREATE TABLE sophia.image_job_inputs (
 project_id uuid NOT NULL, job_id uuid NOT NULL, ordinal integer NOT NULL CHECK(ordinal BETWEEN 0 AND 13),
 role text NOT NULL CHECK(role IN ('reference','base_image','mask')), source_id uuid NOT NULL,
 PRIMARY KEY(project_id,job_id,ordinal),
 FOREIGN KEY(project_id,job_id) REFERENCES sophia.image_jobs(project_id,job_id),
 FOREIGN KEY(project_id,source_id) REFERENCES sophia.source_objects(project_id,id)
);
CREATE UNIQUE INDEX image_job_one_base ON sophia.image_job_inputs(project_id,job_id) WHERE role='base_image';
CREATE UNIQUE INDEX image_job_one_mask ON sophia.image_job_inputs(project_id,job_id) WHERE role='mask';

CREATE TABLE sophia.image_candidates (
 project_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), job_id uuid NOT NULL,
 ordinal integer NOT NULL CHECK(ordinal BETWEEN 0 AND 3), source_id uuid NOT NULL,
 mime text NOT NULL CHECK(mime IN ('image/png','image/jpeg','image/webp')),
 width integer NOT NULL CHECK(width BETWEEN 1 AND 16384), height integer NOT NULL CHECK(height BETWEEN 1 AND 16384),
 edited_from uuid, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(project_id,id), UNIQUE(project_id,job_id,ordinal), UNIQUE(project_id,source_id),
 FOREIGN KEY(project_id,job_id) REFERENCES sophia.image_jobs(project_id,job_id),
 FOREIGN KEY(project_id,source_id) REFERENCES sophia.source_objects(project_id,id),
 FOREIGN KEY(project_id,edited_from) REFERENCES sophia.source_objects(project_id,id)
);

ALTER TABLE sophia.image_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.image_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.image_job_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.image_candidates ENABLE ROW LEVEL SECURITY;
-- Members read their project's jobs, inputs and candidates. No application role writes a
-- table directly: every write is a function below.
CREATE POLICY members_read ON sophia.image_jobs FOR SELECT TO sophia_api USING(sophia.is_member(project_id));
CREATE POLICY members_read ON sophia.image_job_inputs FOR SELECT TO sophia_api USING(sophia.is_member(project_id));
CREATE POLICY members_read ON sophia.image_candidates FOR SELECT TO sophia_api USING(sophia.is_member(project_id));
GRANT SELECT ON sophia.image_jobs, sophia.image_job_inputs, sophia.image_candidates TO sophia_api;

-- --- admission -------------------------------------------------------------------------------------------------------
CREATE FUNCTION sophia.is_uuid_text(p text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(p,'') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' $$;
REVOKE ALL ON FUNCTION sophia.is_uuid_text(text) FROM PUBLIC;

-- The request's inputs as (ordinal, role, source): references first, then the base image and mask of a region.
CREATE FUNCTION sophia.image_request_inputs(p_request jsonb) RETURNS TABLE(ordinal integer, role text, source_id uuid)
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 WITH refs AS (SELECT (o-1)::integer AS n, 'reference'::text AS role, v FROM jsonb_array_elements_text(p_request->'referenceAssetIds') WITH ORDINALITY x(v,o)),
 region AS (SELECT * FROM (VALUES ('base_image',p_request#>>'{region,baseAssetId}'),('mask',p_request#>>'{region,maskAssetId}')) r(role,v)
  WHERE p_request ? 'region')
 SELECT n, role, v::uuid FROM refs
 UNION ALL SELECT (SELECT count(*) FROM refs)::integer+row_number() OVER ()::integer-1, role, v::uuid FROM region $$;
REVOKE ALL ON FUNCTION sophia.image_request_inputs(jsonb) FROM PUBLIC;

CREATE FUNCTION sophia.check_image_request(p_project uuid, p_request jsonb) RETURNS void LANGUAGE plpgsql STABLE
SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF jsonb_typeof(p_request)<>'object' OR p_request->>'projectId' IS DISTINCT FROM p_project::text
  OR p_request->>'modelRoute'<>'image-google' OR p_request->>'operation' NOT IN ('generate','edit')
  OR (p_request ? 'prompt')=(p_request ? 'promptSourceId')
  OR (p_request ? 'promptSourceId' AND NOT sophia.is_uuid_text(p_request->>'promptSourceId'))
  OR (p_request ? 'prompt' AND (jsonb_typeof(p_request->'prompt')<>'string'
   OR length(btrim(p_request->>'prompt')) NOT BETWEEN 1 AND 8000))
  OR jsonb_typeof(p_request->'referenceAssetIds')<>'array' OR jsonb_array_length(p_request->'referenceAssetIds')>12
  OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_request->'referenceAssetIds') v WHERE NOT sophia.is_uuid_text(v))
  OR (p_request->>'outputCount') !~ '^[1-4]$'
  OR coalesce(p_request->>'imageSize','1K') NOT IN ('1K','2K','4K')
  OR coalesce(p_request->>'background','auto') NOT IN ('auto','opaque','transparent') THEN
  RAISE EXCEPTION 'image_request_invalid: not an image-google request this slice serves' USING ERRCODE='22023'; END IF;
 IF p_request ? 'region' AND (p_request->>'operation'<>'edit' OR NOT sophia.is_uuid_text(p_request#>>'{region,baseAssetId}')
   OR NOT sophia.is_uuid_text(p_request#>>'{region,maskAssetId}')) THEN
  RAISE EXCEPTION 'image_region_invalid: a region is an edit naming its base image and mask' USING ERRCODE='22023'; END IF;
 IF p_request ? 'promptSourceId' AND NOT EXISTS(SELECT 1 FROM sophia.source_objects s
   WHERE s.project_id=p_project AND s.id=(p_request->>'promptSourceId')::uuid AND s.state='ready' AND s.eligible) THEN
  RAISE EXCEPTION 'image_brief_unavailable' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM sophia.image_request_inputs(p_request) i WHERE NOT EXISTS(SELECT 1 FROM sophia.source_objects s
   WHERE s.project_id=p_project AND s.id=i.source_id AND s.state='ready' AND s.eligible
    AND s.mime IN ('image/png','image/jpeg','image/webp') AND (i.role<>'mask' OR s.mime='image/png'))) THEN
  RAISE EXCEPTION 'image_input_unavailable: every input is a ready, eligible image of this project (a mask is PNG)' USING ERRCODE='22023'; END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.check_image_request(uuid,jsonb) FROM PUBLIC;

-- startImageJob: one job at the current prices, reserved count x price. A brief given as text is kept as an inline
-- project source first, so a job always names its brief. Same key, same job.
CREATE FUNCTION sophia.admit_image_job(p_project uuid, p_key text, p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE me uuid:=sophia.actor_id(); j sophia.image_jobs; size text:=coalesce(p_request->>'imageSize','1K');
 price integer; rev text; job uuid:=gen_random_uuid(); mdl text:='gemini-nano-banana-3'; brief uuid; body text;
BEGIN
 IF me IS NULL OR NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Only an editor or admin starts an image job' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM sophia.image_jobs WHERE project_id=p_project AND actor_id=me AND idempotency_key=p_key;
 IF FOUND THEN
  IF j.request<>p_request THEN RAISE EXCEPTION 'The idempotency key was used for another request' USING ERRCODE='22023'; END IF;
  RETURN sophia.image_job_accepted(j);
 END IF;
 PERFORM sophia.check_image_request(p_project,p_request);
 SELECT revision, micros_per_image INTO rev, price FROM sophia.image_prices WHERE model=mdl AND image_size=size
  ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'image_price_missing' USING ERRCODE='55000'; END IF;
 IF p_request ? 'prompt' THEN
  brief:=gen_random_uuid(); body:=btrim(p_request->>'prompt');
  INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
  VALUES(p_project,brief,me,'project',encode(sha256(convert_to(body,'UTF8')),'hex'),'text/plain; charset=utf-8',
   'inline/'||p_project||'/'||brief,octet_length(body),true,'ready');
  INSERT INTO sophia.source_texts(project_id,source_id,body) VALUES(p_project,brief,body);
 ELSE brief:=(p_request->>'promptSourceId')::uuid; END IF;
 INSERT INTO sophia.jobs(project_id,id,kind,state,input_source_id) VALUES(p_project,job,'image','pending',brief);
 INSERT INTO sophia.image_jobs(project_id,job_id,actor_id,price_revision,idempotency_key,request,model,image_size,output_count,
  brief_source_id,reserved_micros)
 VALUES(p_project,job,me,rev,p_key,p_request,mdl,size,(p_request->>'outputCount')::integer,brief,
  price::bigint*(p_request->>'outputCount')::integer)
 RETURNING * INTO j;
 INSERT INTO sophia.image_job_inputs(project_id,job_id,ordinal,role,source_id)
 SELECT p_project,job,i.ordinal,i.role,i.source_id FROM sophia.image_request_inputs(p_request) i;
 PERFORM pg_notify('sophia_images',job::text);
 RETURN sophia.image_job_accepted(j);
END $$;

CREATE FUNCTION sophia.image_job_accepted(j sophia.image_jobs) RETURNS jsonb LANGUAGE sql STABLE
SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('jobId',j.job_id,'projectId',j.project_id,'commandId',j.job_id,'state',x.state) FROM sophia.jobs x WHERE (x.project_id,x.id)=(j.project_id,j.job_id) $$;
REVOKE ALL ON FUNCTION sophia.admit_image_job(uuid,text,jsonb), sophia.image_job_accepted(sophia.image_jobs) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.admit_image_job(uuid,text,jsonb) TO sophia_api;

-- A member cancels their own job before it is sent; after that it settles as it will.
CREATE FUNCTION sophia.cancel_image_job(p_project uuid, p_job uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs;
BEGIN
 SELECT * INTO j FROM sophia.image_jobs WHERE project_id=p_project AND job_id=p_job AND actor_id=sophia.actor_id() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Image job not found' USING ERRCODE='22023'; END IF;
 IF j.sent_at IS NULL AND j.settled_at IS NULL THEN
  PERFORM sophia.image_settle_row(j,'cancelled',0,NULL,NULL);
  SELECT * INTO j FROM sophia.image_jobs WHERE project_id=p_project AND job_id=p_job;
 END IF;
 RETURN sophia.image_job_accepted(j);
END $$;

-- --- worker ----------------------------------------------------------------------------------------------------------
CREATE FUNCTION sophia.image_settle_row(j sophia.image_jobs, p_outcome text, p_micros bigint, p_interaction text, p_usage jsonb)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 UPDATE sophia.image_jobs SET outcome=p_outcome, settled_micros=p_micros, settled_at=now(),
  provider_interaction_id=coalesce(p_interaction,provider_interaction_id), usage=p_usage
 WHERE project_id=j.project_id AND job_id=j.job_id;
 UPDATE sophia.jobs SET lease_token=NULL, lease_until=NULL,
  state=CASE p_outcome WHEN 'images' THEN 'succeeded' WHEN 'cancelled' THEN 'cancelled'
   WHEN 'outcome_unknown' THEN 'outcome_unknown' ELSE 'failed' END,
  reason=CASE p_outcome WHEN 'images' THEN NULL ELSE p_outcome END
 WHERE project_id=j.project_id AND id=j.job_id;
END $$;
REVOKE ALL ON FUNCTION sophia.image_settle_row(sophia.image_jobs,text,bigint,text,jsonb), sophia.cancel_image_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.cancel_image_job(uuid,uuid) TO sophia_api;

-- Before each claim: a lease that ran out before the send puts the job back (at most three claims), after the send
-- makes it outcome_unknown.
CREATE FUNCTION sophia.image_sweep() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs;
BEGIN
 FOR j IN SELECT ij.* FROM sophia.image_jobs ij JOIN sophia.jobs x ON (x.project_id,x.id)=(ij.project_id,ij.job_id)
  WHERE ij.settled_at IS NULL AND x.state='running' AND x.lease_until<now() FOR UPDATE OF ij LOOP
  IF j.sent_at IS NOT NULL THEN PERFORM sophia.image_settle_row(j,'outcome_unknown',j.reserved_micros,NULL,NULL);
  ELSIF j.claims<3 THEN UPDATE sophia.jobs SET state='pending', lease_token=NULL, lease_until=NULL WHERE (project_id,id)=(j.project_id,j.job_id);
  ELSE PERFORM sophia.image_settle_row(j,'cancelled',0,NULL,NULL); END IF;
 END LOOP;
END $$;

CREATE FUNCTION sophia.image_job_view(x sophia.jobs) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('jobId',x.id,'projectId',x.project_id,'leaseToken',x.lease_token,'leaseUntil',x.lease_until,
  'model',j.model,'imageSize',j.image_size,'outputCount',j.output_count,'request',j.request,
  'brief',jsonb_build_object('sourceId',b.id,'sha256',b.sha256,'byteLength',b.byte_length,'storageKey',b.storage_key,
   'text',(SELECT t.body FROM sophia.source_texts t WHERE (t.project_id,t.source_id)=(b.project_id,b.id))),
  'inputs',coalesce((SELECT jsonb_agg(jsonb_build_object('ordinal',i.ordinal,'role',i.role,'sourceId',s.id,'sha256',s.sha256,
    'mime',s.mime,'byteLength',s.byte_length,'storageKey',s.storage_key) ORDER BY i.ordinal)
   FROM sophia.image_job_inputs i JOIN sophia.source_objects s ON (s.project_id,s.id)=(i.project_id,i.source_id)
   WHERE (i.project_id,i.job_id)=(j.project_id,j.job_id)),'[]'::jsonb))
 FROM sophia.image_jobs j
 JOIN sophia.source_objects b ON (b.project_id,b.id)=(j.project_id,j.brief_source_id)
 WHERE (j.project_id,j.job_id)=(x.project_id,x.id) $$;

-- The oldest pending image job, under a new 5-minute lease; null when none. Its inputs are rechecked: a withdrawn
-- reference cancels the job before anything is sent.
CREATE FUNCTION sophia.image_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE x sophia.jobs; j sophia.image_jobs;
BEGIN
 PERFORM sophia.image_sweep();
 SELECT x2.* INTO x FROM sophia.jobs x2 JOIN sophia.image_jobs j2 ON (j2.project_id,j2.job_id)=(x2.project_id,x2.id)
  WHERE x2.kind='image' AND x2.state='pending' AND x2.available_at<=now()
  ORDER BY x2.available_at, j2.admitted_order FOR UPDATE OF x2 SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO j FROM sophia.image_jobs WHERE (project_id,job_id)=(x.project_id,x.id) FOR UPDATE;
 BEGIN
  PERFORM sophia.check_image_request(j.project_id,j.request);
 EXCEPTION WHEN invalid_parameter_value THEN
  PERFORM sophia.image_settle_row(j,'cancelled',0,NULL,NULL);
  RETURN sophia.image_claim();
 END;
 UPDATE sophia.jobs SET state='running', lease_token=gen_random_uuid(), lease_until=now()+interval '5 minutes'
  WHERE (project_id,id)=(x.project_id,x.id) RETURNING * INTO x;
 UPDATE sophia.image_jobs SET claims=claims+1 WHERE (project_id,job_id)=(x.project_id,x.id);
 RETURN sophia.image_job_view(x);
END $$;

-- The job a call names, under the lease it holds; locked.
CREATE FUNCTION sophia.image_leased(p_project uuid, p_job uuid, p_lease uuid) RETURNS sophia.image_jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs;
BEGIN
 SELECT ij.* INTO j FROM sophia.image_jobs ij JOIN sophia.jobs x ON (x.project_id,x.id)=(ij.project_id,ij.job_id)
  WHERE ij.project_id=p_project AND ij.job_id=p_job AND x.lease_token=p_lease AND x.state='running'
   AND x.lease_until>now() AND ij.settled_at IS NULL FOR UPDATE OF ij, x;
 IF NOT FOUND THEN RAISE EXCEPTION 'Image lease lost' USING ERRCODE='40001'; END IF;
 RETURN j;
END $$;

-- Called immediately before the request leaves. From here on the job is never sent again.
CREATE FUNCTION sophia.image_mark_sent(p_project uuid, p_job uuid, p_lease uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs:=sophia.image_leased(p_project,p_job,p_lease);
BEGIN
 IF j.sent_at IS NOT NULL THEN RAISE EXCEPTION 'Image job already sent' USING ERRCODE='40001'; END IF;
 UPDATE sophia.image_jobs SET sent_at=now() WHERE (project_id,job_id)=(j.project_id,j.job_id);
END $$;

-- A job the worker cannot send as asked (a stored input no longer matches its hash, a mask of another size): it ends
-- cancelled, nothing billed. Only before the send; afterwards the job settles.
CREATE FUNCTION sophia.image_cancel_unsent(p_project uuid, p_job uuid, p_lease uuid, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs:=sophia.image_leased(p_project,p_job,p_lease);
BEGIN
 IF j.sent_at IS NOT NULL THEN RAISE EXCEPTION 'A sent image job settles, it is not cancelled' USING ERRCODE='55000'; END IF;
 IF p_reason IS NULL OR p_reason !~ '^[a-z_]{1,40}$' THEN RAISE EXCEPTION 'Unknown cancel reason' USING ERRCODE='22023'; END IF;
 PERFORM sophia.image_settle_row(j,'cancelled',0,NULL,jsonb_build_object('cancelReason',p_reason));
END $$;

-- The outcome. images: settles to the price of each candidate recorded (at least one). refused and
-- http_error: nothing billed. outcome_unknown: the whole reservation stays counted until reconciled.
CREATE FUNCTION sophia.image_settle(p_project uuid, p_job uuid, p_lease uuid, p_outcome text, p_interaction text, p_usage jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs:=sophia.image_leased(p_project,p_job,p_lease); n integer; price integer;
BEGIN
 IF j.sent_at IS NULL THEN RAISE EXCEPTION 'An image job settles only after it was sent' USING ERRCODE='55000'; END IF;
 IF p_outcome NOT IN ('images','refused','http_error','outcome_unknown') THEN
  RAISE EXCEPTION 'Unknown image outcome' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO n FROM sophia.image_candidates WHERE (project_id,job_id)=(j.project_id,j.job_id);
 IF (p_outcome='images')<>(n>0) THEN RAISE EXCEPTION 'An images outcome has candidates, any other none' USING ERRCODE='55000'; END IF;
 SELECT micros_per_image INTO price FROM sophia.image_prices WHERE revision=j.price_revision AND model=j.model AND image_size=j.image_size;
 PERFORM sophia.image_settle_row(j,p_outcome,
  CASE p_outcome WHEN 'images' THEN price::bigint*n WHEN 'outcome_unknown' THEN j.reserved_micros ELSE 0 END,
  p_interaction,p_usage);
 SELECT * INTO j FROM sophia.image_jobs WHERE (project_id,job_id)=(p_project,p_job);
 RETURN jsonb_build_object('jobId',j.job_id,'outcome',j.outcome,'settledMicros',j.settled_micros,'candidates',n);
END $$;
REVOKE ALL ON FUNCTION sophia.image_sweep(), sophia.image_job_view(sophia.jobs), sophia.image_claim(),
 sophia.image_leased(uuid,uuid,uuid), sophia.image_mark_sent(uuid,uuid,uuid), sophia.image_cancel_unsent(uuid,uuid,uuid,text),
 sophia.image_settle(uuid,uuid,uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.image_claim(), sophia.image_mark_sent(uuid,uuid,uuid), sophia.image_cancel_unsent(uuid,uuid,uuid,text),
 sophia.image_settle(uuid,uuid,uuid,text,text,jsonb) TO sophia_api;

-- --- candidates and reads ------------------------------------------------------------------------------------------
-- Records one image as a candidate of a sent job, after its bytes were written once at objects/<project>/<source>: a
-- ready project source owned by the member who asked, bound to the job. An edit's candidate names its base image.
CREATE FUNCTION sophia.record_image_candidate(p_project uuid, p_job uuid, p_lease uuid, p_ordinal integer, p_source uuid,
 p_sha256 text, p_bytes bigint, p_mime text, p_width integer, p_height integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE j sophia.image_jobs:=sophia.image_leased(p_project,p_job,p_lease); c sophia.image_candidates; base uuid;
BEGIN
 IF j.sent_at IS NULL THEN RAISE EXCEPTION 'A candidate belongs to a sent job' USING ERRCODE='55000'; END IF;
 IF p_ordinal IS NULL OR p_ordinal<0 OR p_ordinal>=j.output_count THEN RAISE EXCEPTION 'Candidate ordinal out of range' USING ERRCODE='22023'; END IF;
 IF coalesce(p_sha256,'') !~ '^[0-9a-f]{64}$' OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 33554432
  OR p_mime NOT IN ('image/png','image/jpeg','image/webp') THEN
  RAISE EXCEPTION 'A candidate is a PNG, JPEG or WebP of 1 byte to 32 MiB, with its SHA-256' USING ERRCODE='22023'; END IF;
 INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
 VALUES(p_project,p_source,j.actor_id,'project',p_sha256,p_mime,'objects/'||p_project||'/'||p_source,p_bytes,true,'ready');
 SELECT source_id INTO base FROM sophia.image_job_inputs WHERE (project_id,job_id)=(j.project_id,j.job_id) AND role='base_image';
 INSERT INTO sophia.image_candidates(project_id,job_id,ordinal,source_id,mime,width,height,edited_from)
 VALUES(p_project,p_job,p_ordinal,p_source,p_mime,p_width,p_height,base) RETURNING * INTO c;
 RETURN jsonb_build_object('candidateId',c.id,'sourceId',c.source_id,'ordinal',c.ordinal);
END $$;
REVOKE ALL ON FUNCTION sophia.record_image_candidate(uuid,uuid,uuid,integer,uuid,text,bigint,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.record_image_candidate(uuid,uuid,uuid,integer,uuid,text,bigint,text,integer,integer) TO sophia_api;

-- getImageJob: a member's view of one job of their project, its candidates in order; null when not theirs to read.
-- Costs are not part of it (no provider price is shown in the product).
CREATE FUNCTION sophia.read_image_job(p_job uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('jobId',j.job_id,'projectId',j.project_id,'state',x.state,'outcome',j.outcome,
  'model',j.model,'request',j.request,'createdAt',j.created_at,'settledAt',j.settled_at,
  'candidates',coalesce((SELECT jsonb_agg(jsonb_build_object('candidateId',c.id,'sourceId',c.source_id,'ordinal',c.ordinal,
    'mime',c.mime,'width',c.width,'height',c.height,'editedFrom',c.edited_from,'storageKey',s.storage_key,
    'sha256',s.sha256,'byteLength',s.byte_length) ORDER BY c.ordinal)
   FROM sophia.image_candidates c JOIN sophia.source_objects s ON (s.project_id,s.id)=(c.project_id,c.source_id)
   WHERE (c.project_id,c.job_id)=(j.project_id,j.job_id)),'[]'::jsonb))
 FROM sophia.image_jobs j JOIN sophia.jobs x ON (x.project_id,x.id)=(j.project_id,j.job_id)
 WHERE j.job_id=p_job $$;
REVOKE ALL ON FUNCTION sophia.read_image_job(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_image_job(uuid) TO sophia_api;

COMMIT;
