-- CON-01 Q13 activation check: owner-run, read-only, psql -v login=<execution login>.
-- Run with search_path=pg_catalog (for example PGOPTIONS=-csearch_path=pg_catalog).
-- Every returned row holds activation; zero rows plus fresh database admission denials and voluntary settlement
-- of pre-existing sessions are required. Re-run after any admission, role, policy, object or privilege change.
-- This file grants/revokes nothing and terminates no connection. It is not run by the migration runner.
-- Fails closed: a missing login or assembler is a hold, and every membership check compares against the assembler's oid
-- as a scalar, so an absent assembler (NULL) makes every membership of the login a hold rather than hiding them.
WITH l AS (SELECT * FROM pg_roles WHERE rolname=:'login'),
     a AS (SELECT * FROM pg_roles WHERE rolname='sophia_conversation_assembler'),
     t AS (SELECT oid FROM pg_database WHERE datname=current_database()),
     -- D-Q13: the one membership a trusted non-superuser installer cannot avoid, on a role it created fresh (0070's
     -- assembler, a login admitted by conversation_admit_assembler_login): its creator edge, ADMIN, granted by the
     -- bootstrap superuser, no INHERIT, no SET, from postgres owning this database and schema sophia, and recorded on
     -- that role as it was made. No other edge is excused anywhere below.
     fresh(edge) AS (SELECT m.oid FROM pg_auth_members m JOIN pg_roles i ON i.oid=m.member JOIN pg_roles g ON g.oid=m.grantor
       WHERE m.grantor=10 AND g.rolsuper AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option
        AND i.rolname='postgres' AND NOT i.rolsuper AND i.oid=(SELECT datdba FROM pg_database WHERE datname=current_database())
        AND EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='sophia' AND n.nspowner=i.oid)
        AND shobj_description(m.roleid,'pg_authid') IS NOT DISTINCT FROM
         'con01-q13-fresh-creator v1 edge='||m.oid||' installer='||m.member),
     -- What the assembler may hold, by name, and nothing else (§3.2, §3.3 and the five entry points). Matched by
     -- schema and name, never by a cast, so a database without schema sophia neither errors nor admits.
     rels(r) AS (VALUES ('commands'),('contributions'),('conversation_messages'),('conversations'),('decisions'),
      ('execution_bindings'),('goals'),('jobs'),('mission_confirmation_targets'),('mission_entries'),
      ('mission_note_consents'),('mission_note_policies'),('native_task_view'),('project_members'),('project_revisions'),
      ('projects'),('source_dependencies'),('source_objects'),('source_texts'),('work_attempts')),
     fns(f) AS (VALUES ('actor_id()'),('is_member(uuid)'),('is_task_kind(text)'),('mission_capture_default()'),
      ('conversation_actor_label(uuid, uuid, text)'),
      ('conversation_assembly_project()'),('conversation_assembly_claim(uuid, integer)'),
      ('conversation_assembly_begin(uuid, integer, uuid)'),('conversation_assembly_close(uuid, integer, uuid, text)'),
      ('conversation_assembly_fail(uuid, integer, uuid, text)'),('conversation_record_context(uuid, integer, uuid, jsonb)')),
     -- Reviewed installed identities, with pg_catalog deparsing. Names/ACLs alone cannot preserve isolation if a
     -- policy, row security, view or SECURITY DEFINER body/owner changes (independent review P1).
     -- Private S3 helpers and triggers are bound too: the entry points run through them. The kept trigger has
     -- exactly two reviewed definitions, S3 and S4; neither identity grants any extra execution privilege.
     -- Classify the installed compiler by catalog footprint. Any A80 object selects the complete 0155+0156
     -- baseline; an incomplete install, a mixed baseline, or later body drift therefore holds. These are source
     -- pins, never values enrolled from the database being qualified.
     -- Exact 0155 sidecar signatures. Hash the complete name-ordered descriptors so dropped attributes, widened
     -- column types/nullability, altered defaults, or invalidated checks and cross-project keys cannot qualify.
     scoped_tables(r,columns_sha,constraints_sha,requires_a96) AS (VALUES
      ('static_design_work_egress','f8d868121f3662560d3012fb555b31fc8fc08df490e67bd35f6eedd234360f34',
       '38935433f7022d04341e0ef737b858efc18184ba288c7d9f36900f2791427950',false),
      ('static_design_work_questions','b00e0b84c0470b175f0b81522e6b07eebc0282307df6f1523a8bc1ea13ee8d6b',
       'be8563799a7f6375cde700d38a7f5c6486e13bffef3896f7192d64521b8c976b',false),
      ('interactive_work_egress','576bf0c88843f41b005a046ee476588f36cda478d296208c140a8820c3b0afb1',
       'fbe928ad8e11871bfa1485fbbe183fd0a2317014aacb4af168716b7bd433ae3e',true),
      ('interactive_work_questions','d4cbca4d7a7d55364dbad2e39c1b02a1655e90c465cd5ca8657e966bc8ca4213',
       'deaa4278b70f44105347b64023c992db162253f2d895705103e39dea6887e0e2',true)),
     scoped_catalog AS (
      SELECT t.*,c.oid,c.relowner,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl
      FROM scoped_tables t LEFT JOIN pg_namespace n ON n.nspname='sophia'
      LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=t.r),
     scoped_shape AS (
      SELECT c.r,c.columns_sha,c.constraints_sha,c.requires_a96,
       (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(a.attname,
          format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
          a.attcollation::regcollation::text,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS installed_columns,
       (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(k.conname,k.contype,k.convalidated,k.condeferrable,
          k.condeferred,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_constraint k WHERE k.conrelid=c.oid) AS installed_constraints
      FROM scoped_catalog c),
     context_checks(r,k,legacy,a80,a96) AS (VALUES
      ('conversation_reply_contexts','conversation_reply_contexts_renderer_check',
       '3de3fd2191b5d190483f7ef92cb637ca','b7c0c3a5cbba3e80b5fb1943109d2e7b','f64738c145a15a9a7362cc6fde0faa02'),
      ('conversation_reply_sources','conversation_reply_sources_kind_check',
       '6cc7d1d1505978719a1b39b3c626614c','d9ce51f5c056438ff11f327055e0cacf','079c754bad4d4e73b47dbc95880a2edc')),
     context_catalog AS (
      SELECT e.*,k.convalidated,md5(pg_get_constraintdef(k.oid)) AS installed
      FROM context_checks e LEFT JOIN pg_namespace n ON n.nspname='sophia'
      LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.r
      LEFT JOIN pg_constraint k ON k.conrelid=c.oid AND k.conname=e.k AND k.contype='c'),
     -- A103 stamps the admitted Work renderer revision. Either changed catalog object selects the complete A103 vector.
     a103_projection(columns_sha,constraints_sha,packet_sha) AS (VALUES
      ('983d69c69788a3dcc487af054976492df37a6ce6d45800a28e16a863beb574f2','cb3ec1c3ec0f243a9963a2c7b4b5c1740fcf14f3d4c80ebb5ae3cf439da0769d','d5a22b6280546588a7d7668aa991faff')),
     compiler AS (
      SELECT (EXISTS(SELECT FROM scoped_catalog WHERE oid IS NOT NULL AND NOT requires_a96)
       OR EXISTS(SELECT FROM context_catalog WHERE installed=a80)
       OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='sophia' AND starts_with(p.proname,'static_design_work_'))) AS a80,
       (to_regclass('sophia.native_static_design_feedback') IS NOT NULL OR EXISTS(
        SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sophia' AND p.proname IN
         ('native_static_design_revision_current','native_static_design_feedback_eligible','native_static_design_feedback_target'))) AS a79,
       (EXISTS(SELECT FROM scoped_catalog WHERE oid IS NOT NULL AND requires_a96)
        OR EXISTS(SELECT FROM context_catalog WHERE installed=a96)
        OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='sophia' AND (starts_with(p.proname,'interactive_work_')
            OR p.proname IN ('read_interactive_work_ask','ask_interactive_work','revoke_interactive_work_egress')))) AS a96,
       (EXISTS(SELECT FROM scoped_catalog c JOIN pg_attribute a ON a.attrelid=c.oid
          WHERE c.r='interactive_work_questions' AND a.attname='projection_revision' AND NOT a.attisdropped)
        OR EXISTS(SELECT FROM pg_proc p CROSS JOIN a103_projection x
          WHERE p.oid=to_regprocedure('sophia.interactive_work_packet(uuid,uuid)') AND md5(pg_get_functiondef(p.oid))=x.packet_sha)) AS a103),
     compiler_defs(f,legacy,a80,a96) AS (VALUES
      ('sophia.conversation_assembly_begin(uuid,integer,uuid)','2dcfc3e89145bfd589bcad27ace97d2c','ca8717d6f0437ec78e0762b01c7968a3','457c1d8e0d3934b7c4ce57a689c3fd97'),
      ('sophia.conversation_record_context(uuid,integer,uuid,jsonb)','55f808251fc28192c89d890231a5833b','e09ed083a305ef9cb0eed7982eefdf56','37748b5d37af6da95028998138133e75')),
     -- The new record path calls these private functions as the installation owner. No assembler, worker, API, or
     -- PUBLIC EXECUTE is expected. The optional A79 chain is bound when present; standalone A80 never consults it.
     scoped_defs(f,h,requires_a79) AS (VALUES
      ('sophia.native_static_design_sources_visible(uuid,jsonb)','f3fb8ceba6408c89bdafcdad8074b1c1',false),
      ('sophia.static_design_work_egress_current(sophia.static_design_work_egress)','29fa2c440af677fbbdff2f7ab4a96bae',false),
      ('sophia.static_design_work_egress_immutable()','851dfe1c1427b8f0bad6f0932931f5fe',false),
      ('sophia.static_design_work_packet(uuid,uuid)','bcc9ae2f9954614c453aec1ed480a973',false),
      ('sophia.static_design_work_question_current(sophia.static_design_work_questions,boolean)','9df47550f3f42f5137970e42a46bf90b',false),
      ('sophia.static_design_work_retained_revision(sophia.native_static_design_requests,uuid,uuid)','fc2e6aa25d37fe0ef2821becf24a55bf',false),
      ('sophia.static_design_work_scoped_stage(sophia.native_static_design_requests,uuid,uuid)','9b2fcdfe626b27f1ecbb4d45506eff67',false),
      ('sophia.static_design_work_stage(sophia.native_static_design_requests)','a9abfa9949f15ee302828f6e57e0914d',false),
      ('sophia.static_design_work_stage_lines(jsonb)','2f1cbb4e7eb514431cfc4339b0807b59',false),
      ('sophia.static_design_work_version(sophia.native_static_design_requests,uuid)','9f0611e9b3f76efa4cc7bfa51c9e9eaf',false),
      ('sophia.native_static_design_feedback_eligible(sophia.native_static_design_requests,sophia.native_static_design_feedback,boolean)',
       'bec475ecd2cb3a747ed188629e53fcc9',true),
      ('sophia.native_static_design_feedback_target(sophia.native_static_design_requests,jsonb,boolean)','76f398d5fd4839d438937bef05203479',true),
      ('sophia.native_static_design_revision_current(sophia.native_static_design_requests)','5e618222e3e2237c9c4df0271969413f',true)),
     -- A96 preserves both older compiler vectors and adds an exact reviewed scoped interactive chain.
     -- Classify by footprint so partial installation still selects this complete baseline and holds.
     interactive_defs(f,h,api) AS (VALUES
      ('sophia.ask_interactive_work(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid,text,text,text,boolean)','bf25ae983020096459994df47c72972f',true),
      ('sophia.conversation_delivery_ineligible(sophia.outbox)','21d439336a6379a4a714b0ab0356443a',false),
      ('sophia.conversation_digest(text)','d6d76676a579b3fa4bbd64efa01f3b9a',false),
      ('sophia.conversation_execution_claim(uuid,uuid,text,bigint)','883b14eeb7a1f9e34ac4b3d6c68da605',false),
      ('sophia.conversation_execution_go(uuid,uuid,text,bigint)','3a21ff518f42e81a9bb5f387488b02b8',false),
      ('sophia.conversation_reply_verdict(sophia.conversation_replies,sophia.conversation_reply_contexts)','113ae6c4d65d853dd231764e73fec116',false),
      ('sophia.interactive_work_access(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid)','357233ecf3a9d1e049e9c3fdfee78023',false),
      ('sophia.interactive_work_egress_current(sophia.interactive_work_egress)','c1c6bb19b355e86aa1937e47fd9ed788',false),
      ('sophia.interactive_work_egress_immutable()','122a53c4293a7233a1ceb867d9cfe4e4',false),
      ('sophia.interactive_work_ineligible(uuid,uuid,boolean)','a65aa807eef3a0dac8072791651ed2b9',false),
      ('sophia.interactive_work_packet(uuid,uuid)','0078e783cbb5cd3d0daee43ca53a69c2',false),
      ('sophia.interactive_work_passage(sophia.interactive_work_egress,uuid,uuid)','196d1645564e72912492f4057ac13189',false),
      ('sophia.interactive_work_run_stage(sophia.native_interactive_runs)','26daec9b39b69ac741455f419b6ab252',false),
      ('sophia.interactive_work_snapshot(sophia.interactive_work_questions)','9bfa83f02274af5e688920b21e210741',false),
      ('sophia.interactive_work_subject(sophia.interactive_work_egress)','84173434f43db509d0e2e1ef29ebbbf7',false),
      ('sophia.managed_explore_canonical_json(jsonb)','524e259d8b33153daf0f981a500db9aa',false),
      ('sophia.managed_explore_feedback_receipt(sophia.managed_explore_feedback)','8e03ea40a3fc61e3d6899bc06e29eadb',false),
      ('sophia.managed_explore_package_file(uuid,text,text,text)','caed14e4ae0fb690cb460954b627b91b',false),
      ('sophia.managed_explore_verified_package(sophia.managed_explore_versions,uuid)','db71462cd0d43d9c2ec8807b3dc1bf87',false),
      ('sophia.managed_explore_verified_package_files(sophia.managed_explore_source_packages,uuid)','011a3b7a450e92c064f6410b33b57a1e',false),
      ('sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)','30b2ea411253b28912732a2a51a1cff2',false),
      ('sophia.native_interactive_child_entry_allowed(sophia.managed_explore_versions,uuid)','aaba8d883b520d64c86219ec2a8c61ab',false),
      ('sophia.native_interactive_display_allowed(uuid,uuid,uuid)','2015ca16299502c3691debd73d639374',false),
      ('sophia.native_interactive_releases(sophia.native_interactive_grants,jsonb)','f1347d5f3fcbbd735565cebd2309ef11',false),
      ('sophia.native_interactive_result_lineage(uuid,uuid)','5b3ddf50d329689dc9f3cecd779f1648',false),
      ('sophia.native_interactive_result_lineage_visible(sophia.native_interactive_runs,jsonb)','1fc5702466cbdb2ba21e46c980726307',false),
      ('sophia.native_interactive_revision_file_sources(jsonb)','2f23b897522cf34b52d96c9e899cf2e1',false),
      ('sophia.native_interactive_revision_released(sophia.native_interactive_grants,text,jsonb)','7b1fd0104c1f6a94d009aecd02f9ac2b',false),
      ('sophia.native_interactive_revision_target_visible(uuid,uuid,jsonb)','ef3ebe0a772d6d398a30f724cedb070b',false),
      ('sophia.native_interactive_revision_tool_digest()','cda4db5bbbdbf3f8ed36419a755d9c2f',false),
      ('sophia.read_interactive_work_ask(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid)','61ef0c1a91a8656504ed8fa76d9f6afc',true),
      ('sophia.revoke_interactive_work_egress(uuid,uuid)','4e6f1fa5c98516b279faaee072e1b3e4',false),
      ('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)','0b1f9a0c3a2e214486018ce65107d21c',true),
      ('sophia.runtime_poll(bytea,text,text,bigint,integer)','a4846a3a392da9bba9ab65a5326ed63b',true)),
     shared_defs(f,h) AS (VALUES
      ('sophia.actor_id()','27098852bf55bc01c3c6b938a646491c'),
      ('sophia.actor_label(uuid,uuid,text)','8c748d42671b0a38ad081382766d1ffd'),
      ('sophia.conversation_actor_label(uuid,uuid,text)','7857e0b2f76c2c7757522e82814a8722'),
      ('sophia.conversation_assembly_claim(uuid,integer)','cf3f6396296e09db6e6106ea29246b85'),
      ('sophia.conversation_assembly_close(uuid,integer,uuid,text)','f7e4015a596e08ad598ba466408197b2'),
      ('sophia.conversation_assembly_current(sophia.conversation_replies,integer,uuid)','86e5cbaaca4fd81b134ef94c66663811'),
      ('sophia.conversation_assembly_fail(uuid,integer,uuid,text)','21d02695524f4d7ebee5c1ec958c8547'),
      ('sophia.conversation_assembly_locked(uuid,boolean)','5079e5924afc581fdd2a1ea70283c889'),
      ('sophia.conversation_assembly_privacy(sophia.conversation_replies)','c2f06bc7252d7f81dabc85b3783b7b55'),
      ('sophia.conversation_assembly_project()','fb00e3b3acdb8572ccdf56a50a2d0aeb'),
      ('sophia.conversation_context_current(sophia.conversation_reply_contexts)','c2a72312063f95baa244b643bec84781'),
      ('sophia.conversation_context_decision(sophia.projects,text,text)','345d797d1a7db120735516504e3fa628'),
      ('sophia.conversation_context_fields(jsonb)','5107fbecb80c1f94fb5abe6feed9ed76'),
      ('sophia.conversation_context_grammar()','66e38fe53af563146dda545e3e14f387'),
      ('sophia.conversation_context_kept()','834329209d7e8e58df3251fe00506574'),
      ('sophia.conversation_context_list(jsonb,integer,integer,bigint,boolean,boolean)','b3577a4d563cb020d94aec36c2308deb'),
      ('sophia.conversation_context_message(sophia.conversation_replies,uuid,boolean)','5b1d4d0144740dfe6749b181bba2a6aa'),
      ('sophia.conversation_context_message_scrubbed()','ebe2cc860016b02dcb6fa76f997fa7fd'),
      ('sophia.conversation_context_mission(sophia.projects)','79277247fe9f210224170415cf1825c9'),
      ('sophia.conversation_context_quoted(text)','c0e2b18f8e47c8590b21459fb9aca7b9'),
      ('sophia.conversation_context_reply_scrubbed()','8020920837ef31faa4ba83db96a4fe0c'),
      ('sophia.conversation_context_scrub(uuid,uuid,integer,text)','b6a614f67c65c249f368f099e5765fb4'),
      ('sophia.conversation_context_template(text,jsonb)','8db1bae2b5a9d505c47c7e7b310e1cd3'),
      ('sophia.conversation_context_time(timestamp with time zone)','aaf27bfea0dcc8fcfceec04f1b482904'),
      ('sophia.is_member(uuid)','73e40f4a2d8d6af95f8d414c6c2ee784'),
      ('sophia.is_task_kind(text)','ab5390873bf78035cc94d99466f49d12'),
      ('sophia.kept_name(text)','6206e79ec9c0e29173324e2fb00f85c9'),
      ('sophia.mission_capture_default()','d3212aa604efc9363d7d30e4ee0777a5')),
     -- A98 is qualified only in its reviewed 0183 mapped form, with the 0182 save writer.
     -- Intermediate 0180–0182 installs hold. Later installs must retain this exact precision footprint.
     -- A partial install still selects this check. Earlier Work compiler vectors and A103 remain independent.
     precision_defs(f,h,footprint,api) AS (VALUES
      ('sophia.guard_native_interactive_result()','70ddbe3a808db1d344e577d54cb9d650',false,false),
      ('sophia.lock_managed_explore_package_sources(uuid,uuid,uuid)','289dff2f220f8497fc35bd141dadb0d5',true,false),
      ('sophia.lock_native_interactive_child_entry(uuid,uuid,uuid)','16591356d56b99ed6f246a242857a976',false,false),
      ('sophia.managed_explore_canonical_json(jsonb)','524e259d8b33153daf0f981a500db9aa',false,false),
      ('sophia.managed_explore_finch_before(bytea,jsonb)','bfb72dcec3552638bfd4baacb07d8c05',true,false),
      ('sophia.managed_explore_finch_span(bytea,jsonb)','1aaca85352fc69ff6141bc8a4d16b155',true,false),
      ('sophia.managed_explore_manifest(sophia.managed_explore_versions,bigint)','8ac85625884adb9163f1374c191fc0e6',false,false),
      ('sophia.managed_explore_manifest_digest(sophia.managed_explore_versions,bigint)','3504ae1aa1a0edbc5ccc0a49fb2fdd01',false,false),
      ('sophia.managed_explore_package_file(uuid,text,text,text)','caed14e4ae0fb690cb460954b627b91b',false,false),
      ('sophia.managed_explore_precision_address(sophia.managed_explore_versions,sophia.managed_explore_source_packages)','4b4dc7359f759e631689bc90850eaee4',true,false),
      ('sophia.managed_explore_precision_base(sophia.managed_explore_versions,uuid)','def5b999cb900b1db9feb95a992b7fd6',true,false),
      ('sophia.managed_explore_precision_binding(sophia.managed_explore_versions,sophia.managed_explore_source_packages)','c36a8f1369aca0c3d3aee77dcd89f9f0',true,false),
      ('sophia.managed_explore_precision_entry_allowed(sophia.managed_explore_versions,uuid)','b16d6e976ab16a579ca50c9e3c8138ad',true,false),
      ('sophia.managed_explore_precision_map(sophia.managed_explore_versions,sophia.managed_explore_source_packages)','c653f0f3ac2b1502cdcdac153f44b46e',true,false),
      ('sophia.managed_explore_verified_package(sophia.managed_explore_versions,uuid)','1d53f8d58ab9d326c80f59081553e40e',false,false),
      ('sophia.managed_explore_verified_package_files(sophia.managed_explore_source_packages,uuid)','011a3b7a450e92c064f6410b33b57a1e',false,false),
      ('sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)','abe0566d35f5662b726e8144e5ce27e3',false,false),
      ('sophia.native_interactive_child_entry_allowed(sophia.managed_explore_versions,uuid)','aaba8d883b520d64c86219ec2a8c61ab',false,false),
      ('sophia.read_managed_explore_precision(uuid,uuid,uuid,jsonb,boolean)','7dfd911f99d6d0aba631d2aff381a088',true,true),
      ('sophia.retain_native_interactive_result(bytea,text,text,jsonb,bytea,bytea,boolean)','8da90e044e68342763972007de93928e',false,false),
      ('sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea)','d6e6df0c127b91196a5e5c53881f9631',false,true),
      ('sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea,jsonb)','c36e8167217cebb165b52e24ebe8e01b',true,true),
      ('sophia.save_managed_explore_precision(uuid,uuid,uuid,text,jsonb,text,boolean)','223df8058dc9c2df2d67ce47e0ab45a6',true,true),
      ('sophia.uuid_or_null(text)','ba02dceb4cb89c81402a96e7849c9427',false,false)),
     precision_guards(r,n,h) AS (VALUES
      ('managed_explore_approvals','managed_explore_native_approval_immutable','cde89e7d64b08c5316a3f5ed0516422c'),
      ('managed_explore_directions','managed_explore_native_direction_immutable','a40fbc5910c7f12046aed3b583ed89fb'),
      ('managed_explore_precision_maps','managed_explore_precision_map_immutable','c113a5bf390043c1dc4ee7588fc6ba78'),
      ('managed_explore_sessions','managed_explore_native_session_immutable','a1c0cd274c488fe13072403a46ceedda'),
      ('managed_explore_source_package_files','managed_explore_native_files_immutable','4263ad682aee9466b134abaad105e59e'),
      ('managed_explore_source_packages','managed_explore_native_package_immutable','b1c010a3b78ed020c417dcdc5f6adba8'),
      ('managed_explore_versions','managed_explore_native_version_immutable','50f6bdad03f0a1821a70cfa71c7a9bbe'),
      ('native_interactive_results','native_interactive_result_immutable','f72af700f54ff47cdb22f4080bc797c5')),
     precision_map AS (SELECT to_regclass('sophia.managed_explore_precision_maps') AS oid),
     precision_package_origin AS (
      SELECT pg_get_constraintdef(k.oid) AS definition,k.convalidated FROM pg_constraint k
       WHERE k.conrelid=to_regclass('sophia.managed_explore_source_packages')
        AND k.conname='managed_explore_package_origin' AND k.contype='c'),
     precision_catalog AS (
      SELECT (m.oid IS NOT NULL
       OR EXISTS(SELECT FROM precision_defs d WHERE d.footprint AND to_regprocedure(d.f) IS NOT NULL)
       OR EXISTS(SELECT FROM precision_package_origin WHERE position('sophia.prototype-source.precision.v1' IN definition)>0)) AS present,
      (EXISTS(SELECT FROM precision_package_origin WHERE convalidated
        AND md5(definition)='57a98e90fd79eef35aadc8a1fc0e80a2')
       AND NOT EXISTS(
        SELECT FROM precision_defs d LEFT JOIN pg_proc p ON p.oid=to_regprocedure(d.f)
        WHERE p.oid IS NULL OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
         OR md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM d.h
         OR ARRAY(SELECT x.grantee::regrole::text FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x
             WHERE x.privilege_type='EXECUTE' AND NOT x.is_grantable AND x.grantor=p.proowner
             ORDER BY x.grantee::regrole::text COLLATE "C")
          IS DISTINCT FROM CASE WHEN d.api THEN ARRAY['postgres','sophia_api'] ELSE ARRAY['postgres'] END
         OR EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x
             WHERE x.privilege_type<>'EXECUTE' OR x.is_grantable OR x.grantor<>p.proowner))
       AND NOT EXISTS(
        SELECT FROM (VALUES ('managed_explore_approvals'),('managed_explore_directions'),
          ('managed_explore_entry_bodies'),('managed_explore_precision_maps'),('managed_explore_sessions'),
          ('managed_explore_source_package_files'),('managed_explore_source_packages'),('managed_explore_versions'),
          ('native_interactive_results')) d(r)
        LEFT JOIN pg_class c ON c.oid=to_regclass('sophia.'||d.r)
        WHERE c.oid IS NULL OR c.relkind<>'r' OR c.relpersistence<>'p' OR pg_get_userbyid(c.relowner)<>'postgres'
         OR NOT c.relrowsecurity OR c.relforcerowsecurity
         OR coalesce(c.relacl,acldefault('r',c.relowner))::text<>'{postgres=arwdDxt/postgres}'
         OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
         OR EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=c.oid))
       AND NOT EXISTS(
        SELECT FROM precision_guards d LEFT JOIN pg_trigger g ON g.tgrelid=to_regclass('sophia.'||d.r) AND g.tgname=d.n
        WHERE g.oid IS NULL OR g.tgisinternal OR g.tgenabled<>'O' OR md5(pg_get_triggerdef(g.oid)) IS DISTINCT FROM d.h)
       AND (SELECT count(*) FROM pg_trigger g WHERE g.tgrelid=m.oid AND NOT g.tgisinternal)=1
       AND (SELECT count(*) FROM pg_trigger g JOIN pg_constraint k ON k.oid=g.tgconstraint
        WHERE k.conrelid=m.oid AND k.contype='f' AND g.tgisinternal AND g.tgenabled='O')=4
       AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(a.attname,
          format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
          a.attcollation::regcollation::text,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        WHERE a.attrelid=m.oid AND a.attnum>0 AND NOT a.attisdropped)
         ='8695466ccfad242956301ca438d4f00f75a367a49bdb8d95f9d80ed96c4d480d'
       AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(k.conname,k.contype,k.convalidated,k.condeferrable,
          k.condeferred,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_constraint k WHERE k.conrelid=m.oid)
         ='2d5a2985d4fb729673168f4b0d96626d752312b3e0e5850ddb4f7eb91f38f903') AS reviewed
      FROM precision_map m),
     -- CF-REL-GUARD: the pre-Creative Flow vectors above are unchanged. Any Creative Flow
     -- Work footprint requires the complete 0187–0193 catalog, including BOTH post-write fences.
     -- Pins are pg_get_functiondef/pg_get_triggerdef under pg_catalog after applying the exact
     -- migrations on PostgreSQL 16 as postgres. 0192 alone is not an approved vector here.
     creative_flow_execution(f,h) AS (VALUES
      ('sophia.conversation_delivery_ineligible(sophia.outbox)','2ed7a565e6a38579f9c9ed0d795418b3'),
      ('sophia.conversation_execution_claim(uuid,uuid,text,bigint)','a370b855578f3d6395595c895e05a403'),
      ('sophia.conversation_execution_go(uuid,uuid,text,bigint)','6d38a9d46246231785a84f38d0597566'),
      ('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)','195fbb6da9cd5412f899b6a24e474656')),
     creative_flow_defs(f,h,api) AS (VALUES
      ('sophia.conversation_dispatch_provenance_kept()','53a177e70c458eb6745b76e078201f0d',false),
      ('sophia.conversation_ledger_kept()','2a2b06be214b6137257fec5135d37951',false),
      ('sophia.conversation_mark_uncertain(uuid,uuid)','f8ed4fc4ff54b15eaaefd488bfbb6598',false),
      ('sophia.conversation_settle(uuid,uuid,integer,jsonb)','a6b06ec9a6516010d30a97582c1a7f45',false),
      ('sophia.change_creative_flow_resource_selection(uuid,uuid,text,text)','04beb7192904c39517dd8f2bd4dc1ff3',true),
      ('sophia.claim_creative_flow(uuid,uuid,text)','2185c5e6dd69fa27866a5d1bc389f790',false),
      ('sophia.claim_creative_flow(uuid,uuid)','c5d42af21f92cb4f3019850abc79dc76',false),
      ('sophia.conversation_reserve(uuid,uuid,integer,jsonb)','95f63cb81efc5f7ef720edc7143f7509',false),
      ('sophia.creative_flow_ask_grant(sophia.creative_flow_operations,sophia.creative_flow_resources)','72e126e5047297f0f5c52b1af8737c54',false),
      ('sophia.creative_flow_ask_terms(sophia.creative_flow_operations,sophia.creative_flow_resources)','0b0e216cb702105a6fdc9e61b5322a5b',false),
      ('sophia.creative_flow_check_simulation(sophia.creative_flow_operations)','f8a793190b830e7c4013ceb5b93fc1e5',false),
      ('sophia.creative_flow_check_work_command(sophia.runtime_commands,uuid)','300481c5196a6a65ba2de9d66b625211',false),
      ('sophia.creative_flow_committed(uuid)','c9c0235e6fa8654235ab3c7ce4373d02',false),
      ('sophia.creative_flow_current_simulation(uuid,uuid,text)','3ada69dcc352499f91ca0c3491170407',false),
      ('sophia.creative_flow_delivery_denial(uuid,uuid)','6e2cb21df54575bc2c90bd076281a046',false),
      ('sophia.creative_flow_end_simulation_without_call()','78cd4fef9760c41cd483b9aa372e2053',false),
      ('sophia.creative_flow_expiry(text)','c5895d8fa90ee13e76cf42508177d2f9',false),
      ('sophia.creative_flow_fence_simulation_dispatch()','b389acad6f0ba76586dfe11524aacd2e',false),
      ('sophia.creative_flow_fence_simulation_reservation()','9a8fe45c1fec2cc5d83bffed99554dbe',false),
      ('sophia.creative_flow_funding_denial(sophia.creative_flow_resources,timestamp with time zone)','0df4d70480dfd248efdd5f1b30ad474c',false),
      ('sophia.creative_flow_knowledge_binding_current(sophia.conversation_replies,sophia.conversation_source_bound_replies,sophia.conversation_grants)','b9f378bfad0a0e36119812936be07c39',false),
      ('sophia.creative_flow_knowledge_reads(uuid,uuid)','d9db973f9463054b333090719c9b236c',false),
      ('sophia.creative_flow_limit_denial(sophia.creative_flow_resources,bigint,bigint)','97ef1ef05df9eef222066a0b12e48a03',false),
      ('sophia.creative_flow_lock_budget()','3d0ff5ff01941f318412e4bef784e929',false),
      ('sophia.creative_flow_note_simulation_reservation()','38fab9d8858695e7452d78b9e3014b79',false),
      ('sophia.creative_flow_private_route(text,text)','81a0d44e7762006e9b82503c654feddc',false),
      ('sophia.creative_flow_receipt(sophia.creative_flow_operations,text)','425b51d4574a4a8a44697410bc26c1b5',false),
      ('sophia.creative_flow_reply_matches(sophia.creative_flow_operations)','19d6ebabdb6acf79d0a1e8e15fb849fd',false),
      ('sophia.creative_flow_resource_immutable()','00c83651935915c49af7a1311bc236d6',false),
      ('sophia.creative_flow_simulated_status(sophia.creative_flow_resources,sophia.api_accounts,timestamp with time zone)','60af6c68760d7b0b15904d8087126118',false),
      ('sophia.creative_flow_simulation_artifact()','88b0a6079d92ccb58a36a5c0667883b0',false),
      ('sophia.creative_flow_simulation_grant(sophia.creative_flow_resources)','423d6f4e689c7c166a078d8bef67fdbd',false),
      ('sophia.creative_flow_simulation_time_current(sophia.creative_flow_resources,sophia.conversation_grants)','6d674c04c043705b4d67548778cacde0',false),
      ('sophia.finish_creative_flow(uuid,uuid,text,bigint)','9bec3008b3523eb7bc0cd48d997b45e9',false),
      ('sophia.prepare_knowledge_only_work(uuid,text)','226ced2cd85847f5757c72b09e6165fe',true),
      ('sophia.prepare_knowledge_only_work(uuid)','aa2dc581700c1412910ef2b856e82193',true),
      ('sophia.queue_creative_flow(uuid,text,jsonb)','4e2a7fc2ce60437462cbc402e5306ccc',false),
      ('sophia.read_creative_flow_resource_selection(uuid)','17ac114b9ed20c99a6d73389064c96f8',true),
      ('sophia.read_creative_flow_resource(uuid,uuid)','e00ed5f0daeb49fb9be5d81eb73ca3c9',false),
      ('sophia.read_creative_flow(uuid,text)','da7409375deb2737ea3f027ffc33a324',false),
      ('sophia.send_creative_flow_simulated_ask(uuid,text,text,text,text)','4326b6331324343e1a6011ab0eca7bea',true),
      ('sophia.source_bound_work_eligible(sophia.conversation_replies,sophia.conversation_source_bound_replies)','eba035742c0d66a7e09978acbf353e92',false)),
     creative_flow_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('api_accounts','d2ec4096ce47bd290defed6d3b924e1205e0d2e0324ef5f50fafae9ac7b0a318','d218df61507ac1238bab282513174b2e59276f5a335914d42fe9879e560296a1'),
      ('conversation_dispatch_provenance','0633af5f4f7c9bc6aab1295c2090e657d103bc12231f0368161749d2e5bf3607','f6723f58a7ab70d065d1dd0ad3846d64aed9c158dd363c40382a10fbf8f80911'),
      ('conversation_grant_subjects','ac09d37ec38b3a6c672697cedc35cb7607724b8bbbf6e61bdbdea1eda98da3f5','65ee9df8c38bc97bbef309cc3be497342fd0382e0034c488fba26bcbf5e9766c'),
      ('conversation_grants','11a55326c4368558d8697c6ee83c9c23a666ef0f2cdaa4d7a57b5e5b919c9895','42dd11c0f51abb4d1eacc08ff7f6ed0ed8c659647601941cb0eeedce2e885f60'),
      ('conversation_reservations','6d814d3fdbb29305ddebff1c303d25dbf70c429e10d6f6a60036e3c24994b130','839646c46abb847d16e27a787b3d08458990de167c9f5e68062dd7e34d916b10'),
      ('conversation_source_bound_replies','f9beaa0a3157c4aec42c9dda9597462436ce289e04baf0823a59842900f0d5de','d41c8df2a6585e87fe30ffd795b64769ca757efdc14d1890b117533bf9ca29fd'),
      ('creative_flow_budget','9aaffaa949a4a7b19a6a46fb65d3f3b351ead6226e6e17d6a5ef26758ff27580','7e0df501b218387584f432b2f79ede6f3ed90f6b9cdc2f805abbb1401682a0b7'),
      ('creative_flow_knowledge_terms','80a68dde0fac7ce972a244110d096acd09372801d61b100aba1d293e8bf3b00a','73a071f2ab1a1de981c99fead07390321a3ab80ef6af1cede27e1cbcdc6a4a19'),
      ('creative_flow_operations','56552a4efa8d8d1b2da8e7fdfd07a6a6e408b790a16423afd401d4aae497fcad','9bffcfd821f485cb5dd9e7604e06055919309a4cc0878c5d1c033e96a06d1ee9'),
      ('creative_flow_private_executors','5887dfdc394e3c9c6df35932aeb2e20d63b797492cf4ce30e3df43540d94a08f','fdf566c52cae0d8b2b2f1ee6f0648853cca193afaf5623ba165b3caf37375f2c'),
      ('creative_flow_resource_selections','1563e5d2c21bd6acc8a14f499d11d81ebf72261fc68b5f48dcc60a17f01b5dc1','524fa60240e154aa4c73c67ff609b5a65f82a7ada5168877c4472108c078bd31'),
      ('creative_flow_resources','5c453c846078c740be125adb596be3635656805263147b1bab573af1878100ae','02eb27fa0fcf8cc86eb95e39b7adf71f78845ffbc0870f68c31ab9affdbe4477'),
      ('creative_flow_simulated_resources','d68e630d3e8ce52901d7844ade9f26468af414a063ff9164c12046c64e5f4b52','26e4a6b4ee64f6b7df8664e3e62575fb1984437a4cec02aa6b663432f764eee5')),
     creative_flow_indexes(r,n,h,is_unique) AS (VALUES
      ('api_accounts','api_accounts_one_root','20314f778f3067a92c021ab0360b7824',true),
      ('conversation_grants','conversation_grants_current','55aa1839cc3e8fe99e283827be15b927',true),
      ('conversation_source_bound_replies','creative_flow_knowledge_meter','7a09a3f56311e4f0c109d12f44d123a6',false)),
     creative_flow_triggers(n,r,h) AS (VALUES
      ('conversation_dispatch_provenance_kept','conversation_dispatch_provenance','dda1a3fe1b75e1961d2a6a09cc8f449b'),
      ('conversation_dispatch_provenance_not_truncated','conversation_dispatch_provenance','7a7382faa9507faac719777cd47aff02'),
      ('creative_flow_simulation_dispatch','conversation_dispatch_provenance','d90bac293400eb2b39c3db70bc24ede4'),
      ('conversation_context_reply_scrub','conversation_replies','6bda093a3c0804feb7c43bd07156dd4e'),
      ('creative_flow_simulation_end','conversation_replies','415a142d4778ae5a829955fd453238d9'),
      ('conversation_ledger_tables_kept','conversation_reservations','d55d5937868a06df7a64e8a872f98fe3'),
      ('conversation_reservations_kept','conversation_reservations','eede0cb30da07416c6e092894f6ec09d'),
      ('creative_flow_simulation_reserve','conversation_reservations','a1f597d9a65e96393a145901da5bb664'),
      ('creative_flow_simulation_settle','conversation_reservations','27a0d7c8a3643fc0ee0edb2372a18af6'),
      ('creative_flow_resource_immutable','creative_flow_resources','5ad079bbd25303f994be82ea447f486e')),
     creative_flow_catalog AS (
      SELECT (EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                       WHERE n.nspname='sophia' AND starts_with(c.relname,'creative_flow_'))
       OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sophia'
                  AND (position('creative_flow' IN p.proname)>0 OR p.proname='prepare_knowledge_only_work'))
       OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.conversation_source_bound_replies')
                  AND NOT a.attisdropped AND a.attname IN ('knowledge_only','simulation_resource_id','simulation_selection'))
       OR EXISTS(SELECT FROM creative_flow_execution e JOIN pg_proc p ON p.oid=to_regprocedure(e.f)
                  WHERE position('sophia.creative_flow_' IN p.prosrc)>0)) AS present),
     creative_flow_storage AS (
      SELECT d.*,c.oid,c.relowner,c.relkind,c.relpersistence,c.relrowsecurity,c.relforcerowsecurity,c.relacl,
       (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(a.attname,
          format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
          a.attcollation::regcollation::text,pg_get_expr(x.adbin,x.adrelid)) ORDER BY a.attname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_attribute a LEFT JOIN pg_attrdef x ON x.adrelid=a.attrelid AND x.adnum=a.attnum
        WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS actual_columns,
       (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(k.conname,k.contype,k.convalidated,k.condeferrable,
          k.condeferred,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_constraint k WHERE k.conrelid=c.oid) AS actual_constraints
      FROM creative_flow_catalog cf CROSS JOIN creative_flow_relations d
      LEFT JOIN pg_class c ON c.oid=to_regclass('sophia.'||d.r) WHERE cf.present),
     creative_flow_installed_triggers(n,r,h) AS (
      SELECT g.tgname::text,c.relname::text,
        CASE WHEN g.tgenabled='O' THEN md5(pg_get_triggerdef(g.oid)) END
      FROM creative_flow_catalog cf CROSS JOIN pg_trigger g
      JOIN pg_class c ON c.oid=g.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
      WHERE cf.present AND NOT g.tgisinternal AND ns.nspname='sophia'
        AND (starts_with(c.relname,'creative_flow_') OR starts_with(g.tgname,'creative_flow_')
          OR c.relname IN ('conversation_dispatch_provenance','conversation_replies','conversation_reservations'))),
     fn_defs(f,h) AS (
      SELECT f,h FROM shared_defs
      UNION ALL SELECT f,CASE WHEN v.a96 THEN d.a96 WHEN v.a80 THEN d.a80 ELSE d.legacy END FROM compiler_defs d CROSS JOIN compiler v
      UNION ALL SELECT f,h FROM scoped_defs d CROSS JOIN compiler v WHERE (v.a80 OR v.a96) AND (NOT d.requires_a79 OR v.a79)
      UNION ALL SELECT d.f,CASE WHEN cf.present AND e.f IS NOT NULL THEN e.h
       WHEN v.a103 AND d.f='sophia.interactive_work_packet(uuid,uuid)' THEN p.packet_sha
       WHEN q.reviewed AND d.f IN ('sophia.managed_explore_verified_package(sophia.managed_explore_versions,uuid)',
        'sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)')
        THEN (SELECT i.h FROM precision_defs i WHERE i.f=d.f) ELSE d.h END
       FROM interactive_defs d LEFT JOIN creative_flow_execution e ON e.f=d.f
       CROSS JOIN creative_flow_catalog cf CROSS JOIN compiler v CROSS JOIN a103_projection p
       CROSS JOIN precision_catalog q WHERE v.a96
      UNION ALL SELECT d.f,d.h FROM creative_flow_defs d, creative_flow_catalog cf WHERE cf.present),
     -- Exact grantees, grantors and options for the entire reviewed callable chain, not only the assembler's
     -- negative allowlist. Extra API/PUBLIC/peer grants on a SECURITY DEFINER entry point are authority too;
     -- missing required grants must hold instead of making a negative scan silently empty (automatic review).
     fn_acl_expected(f,grantee,grantor,privilege_type,is_grantable) AS (
      SELECT f,'postgres'::text,'postgres'::text,'EXECUTE'::text,false FROM fn_defs
      UNION ALL SELECT f,'sophia_api','postgres','EXECUTE',false
       FROM interactive_defs d CROSS JOIN compiler v WHERE v.a96 AND d.api
      UNION ALL SELECT d.f,'sophia_api','postgres','EXECUTE',false
       FROM creative_flow_defs d, creative_flow_catalog cf WHERE cf.present AND d.api
      UNION ALL SELECT 'sophia.'||replace(f,' ',''),'sophia_conversation_assembler','postgres','EXECUTE',false FROM fns
      UNION ALL SELECT f,'sophia_api','postgres','EXECUTE',false FROM fn_defs
       WHERE f IN ('sophia.actor_id()','sophia.is_member(uuid)','sophia.is_task_kind(text)','sophia.mission_capture_default()',
        'sophia.actor_label(uuid,uuid,text)')
      UNION ALL SELECT f,'sophia_worker','postgres','EXECUTE',false FROM fn_defs
       WHERE f IN ('sophia.actor_id()','sophia.is_member(uuid)','sophia.is_task_kind(text)')),
     fn_acl_actual(f,grantee,grantor,privilege_type,is_grantable) AS (
      SELECT e.f,CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
       x.grantor::regrole::text,x.privilege_type,x.is_grantable
      FROM fn_defs e JOIN pg_proc p ON p.oid=to_regprocedure(e.f)
       CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x),
     fn_acl_delta AS (
      (SELECT * FROM fn_acl_expected EXCEPT SELECT * FROM fn_acl_actual)
      UNION ALL (SELECT * FROM fn_acl_actual EXCEPT SELECT * FROM fn_acl_expected)),
     shared_trigger_defs(n,r,h) AS (VALUES
      ('conversation_assembly_claims_kept','conversation_assembly_claims','6671e60cf3e32d6eb960205d7d44c3f6'),
      ('conversation_context_message_scrub','conversation_messages','89f7af8328ab7282490c0db0aed9c79d'),
      ('conversation_context_reply_scrub','conversation_replies','6bda093a3c0804feb7c43bd07156dd4e'),
      ('conversation_context_tables_kept','conversation_assembly_claims','220bb27d25b18d378204b634c4807196'),
      ('conversation_context_tables_kept','conversation_reply_contexts','99c01de74eb6c96c75362c2b849f704f'),
      ('conversation_context_tables_kept','conversation_reply_messages','6e6161340ad094ec4f713b544fbae737'),
      ('conversation_context_tables_kept','conversation_reply_sources','6e3b4e58553d1dfb929d714d81a6f063'),
      ('conversation_reply_contexts_kept','conversation_reply_contexts','3dfe10eab960e0ccaf0cd5018d5e0371'),
      ('conversation_reply_messages_kept','conversation_reply_messages','90a70d4dc67720d9a00cfdf68250b38d'),
      ('conversation_reply_sources_kept','conversation_reply_sources','ecc9d9b73fa1b68b706dd3b05d682a27')),
     trigger_defs(n,r,h) AS (
      SELECT n,r,h FROM shared_trigger_defs
      UNION ALL SELECT 'static_design_work_egress_terms','static_design_work_egress','228843b8ce600f7a94ebf44829c5606e'
       FROM compiler WHERE a80 OR a96
      UNION ALL SELECT 'interactive_work_egress_terms','interactive_work_egress','3833bae827c2422d34994ec295460c7d'
       FROM compiler WHERE a96),
     -- A87 preserves the reader bodies and adds a restrictive policy. Any footprint selects the new pin.
     room_refs AS (
      SELECT count(*) AS columns,
       to_regprocedure('sophia.save_room_mission_entry(uuid,uuid,bigint,text)') IS NOT NULL AS installed
      FROM pg_attribute WHERE attrelid=to_regclass('sophia.mission_entries') AND NOT attisdropped
       AND attname IN ('room_contribution_id','room_contribution_revision','room_author_id','room_source_sha256')),
     shared_quals(r,h) AS (SELECT r,CASE r
      WHEN 'projects' THEN '2755e13246aa841a78d079f595642542'
      WHEN 'conversation_messages' THEN 'e76fc23de87f4b338688e22f5ab4d6b1'
      WHEN 'conversations' THEN '8c39e31aa575d8d6bb545db05993ba6b'
      WHEN 'source_objects' THEN 'aafc1899b46eebed028871abe57807d2'
      WHEN 'source_texts' THEN '088c91c8879bb4247da7f13658543709'
      ELSE 'c6b5d3e81ef41aae94b11f678470fa70' END FROM rels WHERE r<>'native_task_view'),
     expected_policies(r,p,cmd,permissive,roles,q,wc) AS (
      SELECT q.r, CASE q.r WHEN 'source_objects' THEN 'eligible_sources_read'
       WHEN 'source_texts' THEN 'readable_source' ELSE 'members_read' END,
       'r', true, ARRAY['sophia_api','sophia_conversation_assembler'],q.h,'d41d8cd98f00b204e9800998ecf8427e' FROM shared_quals q
      UNION ALL SELECT r,'con01_assembly_bound','r',false,ARRAY['sophia_conversation_assembler'],
       CASE r WHEN 'projects' THEN 'c7ba3ce0ff80edadaee72f413efd45f5' ELSE 'b31f230c3af4ec22166bcb9bb8f3784a' END,
       'd41d8cd98f00b204e9800998ecf8427e' FROM shared_quals
      UNION ALL SELECT 'mission_entries','mission_room_reference_read','r',false,
       ARRAY['sophia_api','sophia_conversation_assembler'],'eada4c639cf9a6745d66a63779e426ba','d41d8cd98f00b204e9800998ecf8427e'
       FROM room_refs WHERE columns>0 OR installed),
     actual_policies(r,p,cmd,permissive,roles,q,wc) AS (
      SELECT c.relname::text,p.polname::text,p.polcmd::text,p.polpermissive,
       ARRAY(SELECT x::regrole::text FROM unnest(p.polroles) x ORDER BY x::regrole::text COLLATE "C"),
       md5(coalesce(pg_get_expr(p.polqual,p.polrelid),'')),md5(coalesce(pg_get_expr(p.polwithcheck,p.polrelid),''))
      FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='sophia' AND c.relname IN (SELECT r FROM rels) AND p.polcmd IN ('r','*')),
     pols(r, p) AS (SELECT r, CASE r WHEN 'source_objects' THEN 'eligible_sources_read'
       WHEN 'source_texts' THEN 'readable_source' ELSE 'members_read' END FROM rels WHERE r<>'native_task_view'
      UNION ALL SELECT r, 'con01_assembly_bound' FROM rels WHERE r<>'native_task_view'
      UNION ALL SELECT 'mission_entries','mission_room_reference_read' FROM room_refs WHERE columns>0 OR installed),
     -- Where a shared dependency is named: a database by its own name, anything else by the database it lives in.
     dep AS (SELECT d.*, CASE WHEN d.classid='pg_database'::regclass
               THEN 'database '||coalesce((SELECT datname FROM pg_database WHERE oid=d.objid),'?')
               ELSE coalesce((SELECT datname FROM pg_database WHERE oid=d.dbid),'(shared)') END AS place
               FROM pg_shdepend d WHERE d.refclassid='pg_authid'::regclass),
     -- Who acts: the login, and the assembler it may SET ROLE to. Where: every schema but PostgreSQL's own.
     w(oid, who) AS (SELECT oid, 'the login' FROM l UNION ALL SELECT oid, 'the assembler' FROM a),
     ns AS (SELECT oid, nspname FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema')
              AND nspname !~ '^pg_(toast|temp_|toast_temp_)'),
     -- What each may actually do there, as the server computes it (a grant to PUBLIC, a default ACL and a membership
     -- all count), and whether PUBLIC alone may. Each privilege is asked only where it exists (MAINTAIN from 17).
     eff(who, what, pub) AS (
      SELECT w.who, x.p||' on '||n.nspname||'.'||c.relname,
             CASE WHEN x.p IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN has_any_column_privilege('public', c.oid, x.p)
                  ELSE has_table_privilege('public', c.oid, x.p) END
        FROM pg_class c JOIN ns n ON n.oid=c.relnamespace CROSS JOIN w
        CROSS JOIN LATERAL unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']
          ||CASE WHEN current_setting('server_version_num')::int>=170000 THEN ARRAY['MAINTAIN'] ELSE '{}' END) x(p)
       WHERE c.relkind IN ('r','p','v','m','f')
         AND CASE WHEN x.p IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN has_any_column_privilege(w.oid, c.oid, x.p)
                  ELSE has_table_privilege(w.oid, c.oid, x.p) END
         AND NOT (n.nspname='sophia' AND c.relname IN (SELECT r FROM rels) AND x.p='SELECT')
      UNION ALL SELECT w.who, x.p||' on sequence '||n.nspname||'.'||c.relname, has_sequence_privilege('public', c.oid, x.p)
        FROM pg_class c JOIN ns n ON n.oid=c.relnamespace CROSS JOIN w CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) x(p)
       WHERE c.relkind='S' AND has_sequence_privilege(w.oid, c.oid, x.p)
      -- A trigger or event trigger function cannot be called, so EXECUTE on one is no authority.
      UNION ALL SELECT w.who, 'EXECUTE '||n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')',
             has_function_privilege('public', p.oid, 'EXECUTE')
        FROM pg_proc p JOIN ns n ON n.oid=p.pronamespace CROSS JOIN w
       WHERE p.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype) AND has_function_privilege(w.oid, p.oid, 'EXECUTE')
         AND NOT (n.nspname='sophia' AND p.proname||'('||oidvectortypes(p.proargtypes)||')' IN (SELECT f FROM fns))
      UNION ALL SELECT w.who, 'CREATE on schema '||n.nspname, has_schema_privilege('public', n.oid, 'CREATE')
        FROM pg_namespace n CROSS JOIN w WHERE has_schema_privilege(w.oid, n.oid, 'CREATE')
      -- TEMPORARY too: a temporary table can shadow a relation a function names without its schema.
      UNION ALL SELECT w.who, x.p||' on the target database', has_database_privilege('public', t.oid, x.p)
        FROM t CROSS JOIN w CROSS JOIN unnest(ARRAY['CREATE','TEMPORARY']) x(p) WHERE has_database_privilege(w.oid, t.oid, x.p)
      UNION ALL SELECT w.who, x.privilege_type||' on large object '||m.oid, x.grantee=0
        FROM pg_largeobject_metadata m CROSS JOIN LATERAL aclexplode(coalesce(m.lomacl, acldefault('L', m.lomowner))) x
        CROSS JOIN w WHERE x.grantee IN (0, w.oid)
      UNION ALL SELECT w.who, 'read and write every large object (lo_compat_privileges)', true
        FROM w WHERE current_setting('lo_compat_privileges')::boolean
      UNION ALL SELECT w.who, 'USAGE on foreign-data wrapper '||f.fdwname, has_foreign_data_wrapper_privilege('public', f.oid, 'USAGE')
        FROM pg_foreign_data_wrapper f CROSS JOIN w WHERE has_foreign_data_wrapper_privilege(w.oid, f.oid, 'USAGE')
      UNION ALL SELECT w.who, 'USAGE on server '||s.srvname, has_server_privilege('public', s.oid, 'USAGE')
        FROM pg_foreign_server s CROSS JOIN w WHERE has_server_privilege(w.oid, s.oid, 'USAGE')
      UNION ALL SELECT w.who, x.privilege_type||' on parameter '||g.parname, x.grantee=0
        FROM pg_parameter_acl g CROSS JOIN LATERAL aclexplode(g.paracl) x CROSS JOIN w WHERE x.grantee IN (0, w.oid))
SELECT 'hold' AS kind, 'no such login' AS what WHERE NOT EXISTS(SELECT FROM l)
UNION ALL SELECT 'hold', 'no assembler role' WHERE NOT EXISTS(SELECT FROM a)
UNION ALL SELECT 'hold', 'attribute' FROM l
 WHERE rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR NOT rolcanlogin
UNION ALL SELECT 'hold', 'member of '||m.roleid::regrole FROM pg_auth_members m, l
 WHERE m.member=l.oid AND m.roleid IS DISTINCT FROM (SELECT oid FROM a)
UNION ALL SELECT 'hold', 'assembler edge: admin option or no SET' FROM pg_auth_members m, l
 WHERE m.member=l.oid AND m.roleid=(SELECT oid FROM a) AND (m.admin_option OR NOT m.set_option)
UNION ALL SELECT 'hold', 'not a member of the assembler' FROM l
 WHERE NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=l.oid AND m.roleid=(SELECT oid FROM a))
UNION ALL SELECT 'hold', 'the login has a member: '||m.member::regrole FROM pg_auth_members m, l WHERE m.roleid=l.oid
 AND m.oid NOT IN (SELECT edge FROM fresh)
UNION ALL SELECT 'hold', 'the assembler is a member of '||m.roleid::regrole FROM pg_auth_members m, a WHERE m.member=a.oid
-- The login's own dependencies: none, except one ACL entry on the target database itself (checked exactly below).
UNION ALL SELECT 'hold', 'the login '||CASE dep.deptype WHEN 'o' THEN 'owns something in ' ELSE 'holds something in ' END||dep.place
 FROM dep, l, t WHERE dep.refobjid=l.oid
  AND NOT (dep.dbid=0 AND dep.classid='pg_database'::regclass AND dep.objid=t.oid AND dep.deptype='a')
-- That ACL entry is CONNECT alone, without the grant option: no CREATE, TEMPORARY or anything else on the target.
UNION ALL SELECT 'hold', 'on the target database: '||x.privilege_type||CASE WHEN x.is_grantable THEN ' with grant option' ELSE '' END
 FROM pg_database db, aclexplode(db.datacl) x, l, t
 WHERE db.oid=t.oid AND x.grantee=l.oid AND (x.privilege_type<>'CONNECT' OR x.is_grantable)
-- The assembler's: grants in the target alone (no database-level or shared entry), and it owns nothing anywhere.
UNION ALL SELECT 'hold', 'the assembler '||CASE dep.deptype WHEN 'o' THEN 'owns something in ' ELSE 'holds something in ' END||dep.place
 FROM dep, a, t WHERE dep.refobjid=a.oid AND (dep.dbid<>t.oid OR dep.deptype='o')
-- The assembler's own authority, exactly (CX-0131: BYPASSRLS drift): no attribute; on relations, SELECT on the 20 alone;
-- no column grant; EXECUTE on the 10 alone; USAGE on schema sophia alone; no grant option anywhere; named only by the
-- 38 reviewed policies; and no dependency of any other kind (types, languages, default privileges, large objects…).
UNION ALL SELECT 'hold', 'the assembler has '||concat_ws(', ', CASE WHEN rolsuper THEN 'SUPERUSER' END,
   CASE WHEN rolbypassrls THEN 'BYPASSRLS' END, CASE WHEN rolcanlogin THEN 'LOGIN' END, CASE WHEN rolcreatedb THEN 'CREATEDB' END,
   CASE WHEN rolcreaterole THEN 'CREATEROLE' END, CASE WHEN rolreplication THEN 'REPLICATION' END)
 FROM a WHERE rolsuper OR rolbypassrls OR rolcanlogin OR rolcreatedb OR rolcreaterole OR rolreplication
UNION ALL SELECT 'hold', 'the assembler may '||x.privilege_type||' on '||n.nspname||'.'||c.relname
   ||CASE WHEN x.is_grantable THEN ' with grant option' ELSE '' END
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(c.relacl) x, a
 WHERE x.grantee=a.oid AND NOT (n.nspname='sophia' AND c.relname IN (SELECT r FROM rels)
   AND x.privilege_type='SELECT' AND NOT x.is_grantable)
UNION ALL SELECT 'hold', 'the assembler may '||x.privilege_type||' on column '||c.relname||'.'||att.attname
 FROM pg_attribute att JOIN pg_class c ON c.oid=att.attrelid CROSS JOIN LATERAL aclexplode(att.attacl) x, a
 WHERE x.grantee=a.oid
UNION ALL SELECT 'hold', 'the assembler may EXECUTE '||n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')'
   ||CASE WHEN x.is_grantable THEN ' with grant option' ELSE '' END
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(p.proacl) x, a
 WHERE x.grantee=a.oid AND NOT (n.nspname='sophia' AND p.proname||'('||oidvectortypes(p.proargtypes)||')' IN (SELECT f FROM fns)
   AND NOT x.is_grantable)
UNION ALL SELECT 'hold', 'the assembler may '||x.privilege_type||' on schema '||n.nspname
   ||CASE WHEN x.is_grantable THEN ' with grant option' ELSE '' END
 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) x, a
 WHERE x.grantee=a.oid AND NOT (n.nspname='sophia' AND x.privilege_type='USAGE' AND NOT x.is_grantable)
UNION ALL SELECT 'hold', 'a policy names the assembler: '||p.polname||' on '||n.nspname||'.'||c.relname
 FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace, a
 WHERE a.oid=ANY(p.polroles) AND NOT (n.nspname='sophia' AND (c.relname::text, p.polname::text) IN (SELECT r, p FROM pols))
UNION ALL SELECT 'hold', 'the assembler holds something of another kind in '||dep.place
 FROM dep, a WHERE dep.refobjid=a.oid AND dep.classid NOT IN ('pg_class'::regclass, 'pg_namespace'::regclass,
   'pg_proc'::regclass, 'pg_policy'::regclass)
-- Effective authority (CX-0132: PUBLIC EXECUTE on sophia.create_project passed r4, whose checks named the assembler
-- alone): nothing beyond the allowlist, however it is held. USAGE on a schema, a type or a trusted language grants
-- nothing by itself and stays, as do PostgreSQL's own defaults in pg_catalog and information_schema.
UNION ALL SELECT 'hold', 'effective: '||string_agg(who, ' and ' ORDER BY who DESC)||' may '||what
   ||CASE WHEN bool_or(pub) THEN ' (PUBLIC)' ELSE '' END
 FROM eff GROUP BY what
-- Positive availability and complete callable ACL equality supplement the excess-authority checks above.
UNION ALL SELECT 'hold','required: function ACL changed: '||f||' / '||grantee FROM fn_acl_delta
UNION ALL SELECT 'hold','required: assembler SELECT on sophia.'||r.r
 FROM rels r CROSS JOIN a LEFT JOIN pg_namespace n ON n.nspname='sophia'
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=r.r
 WHERE c.oid IS NULL OR NOT has_table_privilege(a.oid,c.oid,'SELECT')
UNION ALL SELECT 'hold','required: assembler USAGE on schema sophia'
 FROM a WHERE NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='sophia' AND has_schema_privilege(a.oid,n.oid,'USAGE'))
-- Those defaults are kept, not widened: a function PostgreSQL withholds from PUBLIC executable by PUBLIC, PUBLIC
-- writing a system relation (pg_settings aside), or reading one PostgreSQL keeps from PUBLIC (as on 16).
UNION ALL SELECT 'hold', 'PUBLIC may EXECUTE '||n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')'
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('pg_catalog','information_schema') AND p.proacl IS NOT NULL
   AND has_function_privilege('public', p.oid, 'EXECUTE')
UNION ALL SELECT 'hold', 'PUBLIC may '||x.privilege_type||' on '||n.nspname||'.'||c.relname
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(c.relacl) x
 WHERE n.nspname IN ('pg_catalog','information_schema') AND x.grantee=0
   AND (x.privilege_type NOT IN ('SELECT','UPDATE') OR (x.privilege_type='UPDATE' AND c.relname<>'pg_settings')
     OR (x.privilege_type='SELECT' AND n.nspname='pg_catalog' AND c.relname IN ('pg_authid','pg_backend_memory_contexts',
       'pg_config','pg_file_settings','pg_hba_file_rules','pg_ident_file_mappings','pg_largeobject',
       'pg_replication_origin_status','pg_shadow','pg_shmem_allocations','pg_statistic','pg_statistic_ext_data',
       'pg_subscription','pg_user_mapping')))
-- Every identity that can act as the assembler, not only this login: each member must be a bare login.
UNION ALL SELECT 'hold', 'a member of the assembler is not a bare login: '||r.rolname
 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member, a
 WHERE m.roleid=a.oid AND m.oid NOT IN (SELECT edge FROM fresh)
  AND (NOT r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole
   OR r.rolreplication OR m.admin_option OR EXISTS(SELECT FROM pg_auth_members o WHERE o.member=r.oid AND o.roleid<>a.oid)
   OR EXISTS(SELECT FROM pg_auth_members o WHERE o.roleid=r.oid AND o.oid NOT IN (SELECT edge FROM fresh)))
UNION ALL SELECT 'hold', 'session open in '||coalesce(s.datname,'?')||' (pid '||s.pid||')'
 FROM pg_stat_activity s, l WHERE s.usesysid=l.oid AND s.pid<>pg_backend_pid()
UNION ALL SELECT 'hold', 'admitted to '||d.datname||CASE WHEN has_database_privilege('public', d.oid, 'CONNECT')
   THEN ' (PUBLIC CONNECT)' ELSE ' (granted)' END
 FROM pg_database d, l, t WHERE d.datallowconn AND d.oid<>t.oid AND has_database_privilege(l.oid, d.oid, 'CONNECT')
-- This qualification deliberately binds the existing installation owner postgres. A different owner or PostgreSQL
-- major needs a reviewed identity, never silent adoption. Function definitions do not include their owner.
UNION ALL SELECT 'hold','semantic: use search_path pg_catalog for the reviewed identities'
 WHERE current_setting('search_path')<>'pg_catalog'
UNION ALL SELECT 'hold','semantic: PostgreSQL major not reviewed'
 WHERE current_setting('server_version_num')::int/10000 NOT IN (16,17)
UNION ALL SELECT 'hold','semantic: schema owner changed or schema missing'
 WHERE NOT EXISTS(SELECT FROM pg_namespace n JOIN pg_roles o ON o.oid=n.nspowner WHERE n.nspname='sophia' AND o.rolname='postgres')
UNION ALL SELECT 'hold','semantic: row security or relation identity changed: '||r.r
 FROM rels r LEFT JOIN pg_namespace n ON n.nspname='sophia' LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=r.r
 LEFT JOIN pg_roles o ON o.oid=c.relowner
 WHERE c.oid IS NULL OR o.rolname IS DISTINCT FROM 'postgres'
    OR (r.r<>'native_task_view' AND (c.relkind<>'r' OR NOT c.relrowsecurity OR c.relforcerowsecurity))
UNION ALL SELECT 'hold','semantic: Room support footprint is incomplete'
 FROM room_refs WHERE (columns>0 OR installed) AND (columns<>4 OR NOT installed)
UNION ALL SELECT 'hold','semantic: read policies changed'
 WHERE EXISTS((SELECT * FROM expected_policies EXCEPT SELECT * FROM actual_policies)
    UNION ALL (SELECT * FROM actual_policies EXCEPT SELECT * FROM expected_policies))
UNION ALL SELECT 'hold','semantic: context constraint changed: '||e.r||'.'||e.k
 FROM context_catalog e CROSS JOIN compiler v
 WHERE e.convalidated IS DISTINCT FROM true OR e.installed IS DISTINCT FROM (CASE WHEN v.a96 THEN e.a96 WHEN v.a80 THEN e.a80 ELSE e.legacy END)
UNION ALL SELECT 'hold','semantic: scoped Work relation or authority changed: '||c.r
 FROM scoped_catalog c CROSS JOIN compiler v LEFT JOIN pg_roles o ON o.oid=c.relowner
 WHERE CASE WHEN c.requires_a96 THEN v.a96 ELSE v.a80 OR v.a96 END AND (c.oid IS NULL OR o.rolname IS DISTINCT FROM 'postgres' OR c.relkind<>'r'
  OR NOT c.relrowsecurity OR c.relforcerowsecurity
  OR EXISTS(SELECT FROM aclexplode(c.relacl) x WHERE x.grantee<>c.relowner)
  OR EXISTS(SELECT FROM pg_attribute att CROSS JOIN LATERAL aclexplode(att.attacl) x
      WHERE att.attrelid=c.oid AND x.grantee<>c.relowner)
  OR EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=c.oid))
UNION ALL SELECT 'hold','semantic: scoped Work columns changed: '||s.r
 FROM scoped_shape s CROSS JOIN compiler v WHERE CASE WHEN s.requires_a96 THEN v.a96 ELSE v.a80 OR v.a96 END AND s.installed_columns IS DISTINCT FROM
  (CASE WHEN v.a103 AND s.r='interactive_work_questions' THEN (SELECT columns_sha FROM a103_projection) ELSE s.columns_sha END)
UNION ALL SELECT 'hold','semantic: scoped Work constraints changed: '||s.r
 FROM scoped_shape s CROSS JOIN compiler v WHERE CASE WHEN s.requires_a96 THEN v.a96 ELSE v.a80 OR v.a96 END AND s.installed_constraints IS DISTINCT FROM
  (CASE WHEN v.a103 AND s.r='interactive_work_questions' THEN (SELECT constraints_sha FROM a103_projection) ELSE s.constraints_sha END)
UNION ALL SELECT 'hold','semantic: Creative Flow Work prerequisites incomplete'
 FROM creative_flow_catalog cf CROSS JOIN compiler v CROSS JOIN precision_catalog p
 WHERE cf.present AND (NOT v.a96 OR NOT v.a103 OR p.reviewed IS DISTINCT FROM true)
UNION ALL SELECT 'hold','semantic: Creative Flow scoped storage or authority changed: '||s.r
 FROM creative_flow_storage s
 WHERE s.oid IS NULL OR pg_get_userbyid(s.relowner) IS DISTINCT FROM 'postgres'
  OR s.relkind<>'r' OR s.relpersistence<>'p' OR NOT s.relrowsecurity OR s.relforcerowsecurity
  OR coalesce(s.relacl,acldefault('r',s.relowner)) IS DISTINCT FROM acldefault('r',s.relowner)
  OR s.actual_columns IS DISTINCT FROM s.columns_sha OR s.actual_constraints IS DISTINCT FROM s.constraints_sha
  OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=s.oid AND a.attacl IS NOT NULL)
  OR EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=s.oid)
  OR EXISTS(SELECT FROM pg_constraint k WHERE k.conrelid=s.oid AND k.contype='f'
    AND (SELECT count(*) FROM pg_trigger g WHERE g.tgconstraint=k.oid AND g.tgisinternal AND g.tgenabled='O')<>4)
UNION ALL SELECT 'hold','semantic: Creative Flow index changed: '||d.r||'.'||d.n
 FROM creative_flow_catalog cf CROSS JOIN creative_flow_indexes d
 LEFT JOIN pg_index x ON x.indexrelid=to_regclass('sophia.'||d.n) AND x.indrelid=to_regclass('sophia.'||d.r)
 WHERE cf.present AND (x.indexrelid IS NULL OR NOT x.indisready OR NOT x.indisvalid OR NOT x.indislive
  OR x.indisunique IS DISTINCT FROM d.is_unique OR md5(pg_get_indexdef(x.indexrelid)) IS DISTINCT FROM d.h)
UNION ALL SELECT 'hold','semantic: Creative Flow trigger set changed: '||r||'.'||n
 FROM ((SELECT * FROM creative_flow_triggers WHERE (SELECT present FROM creative_flow_catalog)
        EXCEPT SELECT * FROM creative_flow_installed_triggers)
       UNION
       (SELECT * FROM creative_flow_installed_triggers EXCEPT SELECT * FROM creative_flow_triggers)) delta
UNION ALL SELECT 'hold','semantic: unexpected Creative Flow function: '||p.oid::regprocedure::text
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace, creative_flow_catalog cf
 WHERE cf.present AND n.nspname='sophia'
  AND (position('creative_flow' IN p.proname)>0 OR p.proname='prepare_knowledge_only_work')
  AND NOT EXISTS(SELECT FROM creative_flow_defs d WHERE p.oid=to_regprocedure(d.f))
UNION ALL SELECT 'hold','semantic: mapped precision catalog incomplete or changed'
 FROM precision_catalog p CROSS JOIN compiler v WHERE p.present AND (p.reviewed IS DISTINCT FROM true OR NOT v.a96)
UNION ALL SELECT 'hold','semantic: native task view changed'
 WHERE (SELECT md5(pg_get_viewdef(c.oid))||' '||array_to_string(c.reloptions,',') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
         WHERE n.nspname='sophia' AND c.relname='native_task_view' AND c.relkind='v')
    IS DISTINCT FROM 'c0d03ea473637eab9be98b68e0216d65 security_barrier=true,security_invoker=true'
UNION ALL SELECT 'hold','semantic: function definition or owner changed: '||e.f
 FROM fn_defs e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.f) LEFT JOIN pg_roles o ON o.oid=p.proowner
 WHERE p.oid IS NULL OR o.rolname IS DISTINCT FROM 'postgres' OR (md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM e.h
      AND NOT (e.f='sophia.conversation_context_kept()' AND md5(pg_get_functiondef(p.oid))='d9d7573af29ebe996dceee4d3fe338f4'))


UNION ALL SELECT 'hold','semantic: trigger registration or enabled state changed: '||e.r||'.'||e.n
 FROM trigger_defs e LEFT JOIN pg_namespace n ON n.nspname='sophia' LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.r
 LEFT JOIN pg_trigger g ON g.tgrelid=c.oid AND g.tgname=e.n
 WHERE g.oid IS NULL OR g.tgisinternal OR g.tgenabled<>'O' OR md5(pg_get_triggerdef(g.oid)) IS DISTINCT FROM e.h;
