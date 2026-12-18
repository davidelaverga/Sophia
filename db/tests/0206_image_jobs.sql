-- S1-06 slice 1b (0206): image jobs at the SQL boundary. Run against a disposable database with every migration
-- installed (pnpm test:sql). Everything below rolls back.
-- * Who may call what: members admit, cancel and read; the API's own runner claims, sends, records and settles.
-- * Money is recorded, not capped: a reservation per job, settlement to the images kept; an uncertain outcome keeps the
--   whole reservation.
-- * A job is sent at most once: a lease lost after the send is outcome_unknown, never pending again.
BEGIN;

DO $$ BEGIN
 IF has_function_privilege('sophia_worker','sophia.image_claim()','EXECUTE')
  OR has_function_privilege('sophia_worker','sophia.admit_image_job(uuid,text,jsonb)','EXECUTE')
  OR has_function_privilege('sophia_api','sophia.image_settle_row(sophia.image_jobs,text,bigint,text,jsonb)','EXECUTE')
  OR has_function_privilege('sophia_api','sophia.image_leased(uuid,uuid,uuid)','EXECUTE')
  OR has_table_privilege('sophia_api','sophia.image_jobs','INSERT') OR has_table_privilege('sophia_api','sophia.image_prices','SELECT') THEN
  RAISE EXCEPTION 'A role holds a 0206 privilege it must not'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='sophia'::regnamespace AND relname LIKE 'image\_%' AND relkind='r' AND NOT relrowsecurity) THEN
  RAISE EXCEPTION 'An image table has no row security'; END IF;
END $$;

-- --- fixtures (migration owner) ------------------------------------------------------------------------------------
INSERT INTO sophia.projects(id,title,created_by) VALUES
 ('20600000-0000-0000-0000-000000000001','Images','20600000-0000-0000-0000-0000000000a1');
INSERT INTO sophia.project_members(project_id,actor_id,role) VALUES
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a1','admin'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a2','editor'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a3','viewer');
INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state) VALUES
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b1','20600000-0000-0000-0000-0000000000a2','project',repeat('1',64),'text/plain','t/brief',40,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b2','20600000-0000-0000-0000-0000000000a2','project',repeat('2',64),'image/png','t/ref',900,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b3','20600000-0000-0000-0000-0000000000a2','project',repeat('3',64),'image/png','t/base',900,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b4','20600000-0000-0000-0000-0000000000a2','project',repeat('4',64),'image/png','t/mask',90,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b5','20600000-0000-0000-0000-0000000000a2','project',repeat('5',64),'image/jpeg','t/jpg',90,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b6','20600000-0000-0000-0000-0000000000a2','project',repeat('6',64),'image/png','t/withdrawn',90,false,'ready');

SET LOCAL ROLE sophia_api;
-- --- admission -------------------------------------------------------------------------------------------------------
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
CREATE TEMP TABLE t_req(name text PRIMARY KEY, body jsonb) ON COMMIT DROP;
INSERT INTO t_req VALUES
 ('gen2', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":["20600000-0000-0000-0000-0000000000b2"],"modelRoute":"image-google","operation":"generate","outputCount":2}'),
 ('big', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":4,"imageSize":"2K"}'),
 ('region', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"edit","outputCount":1,
   "region":{"baseAssetId":"20600000-0000-0000-0000-0000000000b3","maskAssetId":"20600000-0000-0000-0000-0000000000b4"}}'),
 ('region-gen', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":1,
   "region":{"baseAssetId":"20600000-0000-0000-0000-0000000000b3","maskAssetId":"20600000-0000-0000-0000-0000000000b4"}}'),
 ('jpeg-mask', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"edit","outputCount":1,
   "region":{"baseAssetId":"20600000-0000-0000-0000-0000000000b3","maskAssetId":"20600000-0000-0000-0000-0000000000b5"}}'),
 ('withdrawn', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":["20600000-0000-0000-0000-0000000000b6"],"modelRoute":"image-google","operation":"generate","outputCount":1}'),
 ('text', '{"projectId":"20600000-0000-0000-0000-000000000001","prompt":"  A quiet harbour at dawn  ",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":1,"aspectRatio":"16:9"}'),
 ('both', '{"projectId":"20600000-0000-0000-0000-000000000001","prompt":"x","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":1}'),
 ('blank', '{"projectId":"20600000-0000-0000-0000-000000000001","prompt":"   ",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":1}'),
 ('openai', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-openai","operation":"generate","outputCount":1}');
GRANT SELECT ON t_req TO sophia_api;

DO $$ DECLARE a jsonb; b jsonb; r jsonb; BEGIN
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-gen2',(SELECT body FROM t_req WHERE name='gen2'));
 IF a->>'state'<>'pending' OR (SELECT reserved_micros FROM sophia.image_jobs WHERE job_id=(a->>'jobId')::uuid)<>67200 THEN
  RAISE EXCEPTION 'admitted: %', a; END IF;
 b:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-gen2',(SELECT body FROM t_req WHERE name='gen2'));
 IF b->>'jobId'<>a->>'jobId' THEN RAISE EXCEPTION 'the same key made a second job'; END IF;
 BEGIN PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-gen2',(SELECT body FROM t_req WHERE name='region'));
  RAISE EXCEPTION 'a key reused for another request'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 FOREACH r IN ARRAY ARRAY[(SELECT body FROM t_req WHERE name='region-gen'),(SELECT body FROM t_req WHERE name='jpeg-mask'),
   (SELECT body FROM t_req WHERE name='withdrawn'),(SELECT body FROM t_req WHERE name='openai'),
   (SELECT body FROM t_req WHERE name='both'),(SELECT body FROM t_req WHERE name='blank')] LOOP
  BEGIN PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-bad-'||md5(r::text),r);
   RAISE EXCEPTION 'an invalid request admitted: %', r; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-region',(SELECT body FROM t_req WHERE name='region'));
 IF (SELECT reserved_micros FROM sophia.image_jobs WHERE job_id=(a->>'jobId')::uuid)<>33600 THEN RAISE EXCEPTION 'region reservation: %', a; END IF;
 IF (SELECT count(*) FROM sophia.image_jobs)<>2 THEN RAISE EXCEPTION 'a member does not read the project''s jobs'; END IF;
END $$;

SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a3',true);
DO $$ BEGIN
 PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-v',(SELECT body FROM t_req WHERE name='gen2'));
 RAISE EXCEPTION 'a viewer admitted a job';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

-- --- worker: the first job is sent once and settles to the one image kept -------------------------------------------
CREATE TEMP TABLE t_claim(n integer PRIMARY KEY, v jsonb) ON COMMIT DROP;
GRANT ALL ON t_claim TO sophia_api;
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','',true);
INSERT INTO t_claim SELECT 1, sophia.image_claim();
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=1); BEGIN
 IF c->>'model'<>'gemini-nano-banana-3' OR c#>>'{brief,storageKey}'<>'t/brief' OR jsonb_array_length(c->'inputs')<>1
  OR c->'inputs'->0->>'role'<>'reference' OR (c->>'outputCount')::integer<>2 THEN RAISE EXCEPTION 'claim view: %', c; END IF;
 BEGIN PERFORM sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'refused',NULL,NULL);
  RAISE EXCEPTION 'settled before sending'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
 BEGIN PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
  RAISE EXCEPTION 'sent twice'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,gen_random_uuid());
  RAISE EXCEPTION 'another lease accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','',true);
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=1); r jsonb; BEGIN
 BEGIN PERFORM sophia.record_image_candidate((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,2,
   '20600000-0000-0000-0000-0000000000c1',repeat('7',64),5000,'image/png',1024,1024);
  RAISE EXCEPTION 'an ordinal past the count accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM sophia.record_image_candidate((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,0,
   '20600000-0000-0000-0000-0000000000c1',repeat('7',64),5000,'image/gif',1024,1024);
  RAISE EXCEPTION 'a GIF candidate accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=sophia.record_image_candidate((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,0,
   '20600000-0000-0000-0000-0000000000c1',repeat('7',64),5000,'image/png',1024,1024);
 IF r->>'sourceId'<>'20600000-0000-0000-0000-0000000000c1' THEN RAISE EXCEPTION 'candidate: %', r; END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','',true);
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=1); s jsonb; BEGIN
 BEGIN PERFORM sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'refused',NULL,NULL);
  RAISE EXCEPTION 'refused with a candidate'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 s:=sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'images','int-1','{"total_output_tokens":1120}');
 IF s->>'outcome'<>'images' OR (s->>'settledMicros')::bigint<>33600 OR (s->>'candidates')::integer<>1 THEN RAISE EXCEPTION 'settle: %', s; END IF;
 BEGIN PERFORM sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'images',NULL,NULL);
  RAISE EXCEPTION 'settled twice'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;

-- --- worker: the region job loses its lease after the send ----------------------------------------------------------
INSERT INTO t_claim SELECT 2, sophia.image_claim();
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=2); BEGIN
 IF (SELECT array_agg(i->>'role' ORDER BY (i->>'ordinal')::integer) FROM jsonb_array_elements(c->'inputs') i)<>ARRAY['base_image','mask'] THEN
  RAISE EXCEPTION 'region inputs: %', c->'inputs'; END IF;
 PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
 IF sophia.image_claim() IS NOT NULL THEN RAISE EXCEPTION 'a third job appeared'; END IF;
END $$;
RESET ROLE;
UPDATE sophia.jobs SET lease_until=now()-interval '1 second' WHERE id=((SELECT v FROM t_claim WHERE n=2)->>'jobId')::uuid;
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','',true);
DO $$ BEGIN
 IF sophia.image_claim() IS NOT NULL THEN RAISE EXCEPTION 'a sent job was claimed again'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE j sophia.image_jobs; x sophia.jobs; BEGIN
 SELECT * INTO j FROM sophia.image_jobs WHERE job_id=((SELECT v FROM t_claim WHERE n=2)->>'jobId')::uuid;
 SELECT * INTO x FROM sophia.jobs WHERE id=j.job_id;
 IF j.outcome<>'outcome_unknown' OR j.settled_micros<>33600 OR x.state<>'outcome_unknown' THEN
  RAISE EXCEPTION 'lost after send: % %', j.outcome, x.state; END IF;
END $$;

-- --- worker: a job that cannot be sent as asked ends cancelled; a sent one cannot ---------------------------------
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
DO $$ DECLARE a jsonb:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-unsent',(SELECT body FROM t_req WHERE name='text'));
 b sophia.source_objects; BEGIN
 SELECT s.* INTO b FROM sophia.image_jobs j JOIN sophia.source_objects s ON (s.project_id,s.id)=(j.project_id,j.brief_source_id)
  WHERE j.job_id=(a->>'jobId')::uuid;
 IF b.storage_key<>'inline/20600000-0000-0000-0000-000000000001/'||b.id OR b.byte_length<>23 OR NOT b.eligible
  OR b.sha256<>encode(sha256(convert_to('A quiet harbour at dawn','UTF8')),'hex') THEN RAISE EXCEPTION 'text brief source: %', b; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','',true);
DO $$ DECLARE c jsonb:=sophia.image_claim(); BEGIN
 IF c#>>'{brief,text}'<>'A quiet harbour at dawn' OR c#>>'{request,aspectRatio}'<>'16:9' THEN RAISE EXCEPTION 'text claim: %', c; END IF;
 BEGIN PERFORM sophia.image_cancel_unsent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'Bad Reason');
  RAISE EXCEPTION 'a free-text reason accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM sophia.image_cancel_unsent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'input_changed');
 BEGIN PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
  RAISE EXCEPTION 'a cancelled job was sent'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE j sophia.image_jobs; BEGIN
 SELECT * INTO j FROM sophia.image_jobs WHERE idempotency_key='k-unsent';
 IF j.outcome<>'cancelled' OR j.settled_micros<>0 OR j.usage->>'cancelReason'<>'input_changed' THEN
  RAISE EXCEPTION 'cancel unsent: % % %', j.outcome, j.settled_micros, j.usage; END IF;
END $$;

-- --- member: cancel before sending; reading a job -------------------------------------------------------------------
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
DO $$ DECLARE a jsonb; c jsonb; w jsonb; BEGIN
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-cancel',(SELECT body FROM t_req WHERE name='region'));
 c:=sophia.cancel_image_job('20600000-0000-0000-0000-000000000001',(a->>'jobId')::uuid);
 IF c->>'state'<>'cancelled' THEN RAISE EXCEPTION 'cancel: %', c; END IF;
 w:=sophia.read_image_job(((SELECT t.v FROM t_claim t WHERE n=1)->>'jobId')::uuid);
 IF w->>'state'<>'succeeded' OR w->>'outcome'<>'images' OR jsonb_array_length(w->'candidates')<>1
  OR w#>>'{candidates,0,storageKey}'<>'objects/20600000-0000-0000-0000-000000000001/20600000-0000-0000-0000-0000000000c1'
  OR w ? 'reservedMicros' OR w ? 'settledMicros' THEN RAISE EXCEPTION 'read: %', w; END IF;
END $$;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a9',true);
DO $$ BEGIN
 IF sophia.read_image_job(((SELECT v FROM t_claim WHERE n=1)->>'jobId')::uuid) IS NOT NULL THEN
  RAISE EXCEPTION 'a non-member read a job'; END IF;
END $$;
RESET ROLE;

ROLLBACK;
