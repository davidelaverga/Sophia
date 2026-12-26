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
     -- Native sourced Explore (0201) adds one exact continuation of the mapped precision catalog.
     -- Any new footprint also requires the full funded Work profile and the sourced preview authorities.
     sourced_explore_defs(f,h,api) AS (VALUES
      ('sophia.bind_native_sourced_explore(uuid,uuid,uuid,uuid,text,uuid,uuid)','97c510274e0bc2d427c4080af149ce69',true),
      ('sophia.issue_managed_explore_preview(uuid,uuid,uuid,text,text,text)','79c49dfe97e2e2585cd6b301bb612ec6',true),
      ('sophia.lock_native_interactive_result_inputs(sophia.native_interactive_runs)','dbf904a36fe15e434f625ed0472536ac',false),
      ('sophia.lock_native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs)','fbf67b94ecf0ba266f4d5777ca65b70e',false),
      ('sophia.managed_explore_direction_pair(jsonb)','b6dffaeff8c27437b7072274923a38f6',false),
      ('sophia.managed_explore_funding_view(text)','92287a7e910cb059d97d21d7e2acca5d',false),
      ('sophia.managed_explore_lock_preview_session(uuid,uuid)','51efde2f37b58ebaf3ee1be2f22ca7b4',false),
      ('sophia.managed_explore_output_text(jsonb,integer)','c04dfc88601efbf7b7407909982ddc56',false),
      ('sophia.managed_explore_owned_session(uuid,uuid)','6cc87789ce37443ddd56f47b46c0f05b',false),
      ('sophia.managed_explore_seed(uuid,uuid,uuid)','e9d05e8bff0bb71fc3ccda49ac0288a1',false),
      ('sophia.managed_explore_seed_view(uuid,bigint,text,text)','d85f5463cddd8dee1c207daabe916d8d',false),
      ('sophia.managed_explore_session_source_allowed(sophia.managed_explore_sessions)','cbdec5f0b1999148e8061233cad6906a',false),
      ('sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)','329d4fc61646fa414afea31ac5b4cbaa',false),
      ('sophia.mark_sourced_explore_preview_scope()','8205cb1b619759f5e14feda7e58c3844',false),
      ('sophia.native_interactive_brief(uuid,bigint,uuid)','e617d696ce47b1f914724ab835ee4b0a',false),
      ('sophia.native_interactive_runtime_scope(bytea,text,text,jsonb,boolean)','0d2e9c88c4ac9aeaa7a17b9abcbf0da8',false),
      ('sophia.native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs)','e39506f1cfcc59a54a40d2e0586ef001',false),
      ('sophia.native_sourced_explore_visible(uuid,uuid)','745fe960d607dea426546c3ee1edb667',false),
      ('sophia.read_managed_explore_session(uuid,uuid)','1cd91531073eb4f53d105cb6407f2a77',true),
      ('sophia.read_sourced_explore_pair(uuid,uuid)','959eb998e344f2a174bf43c4899408c3',true),
      ('sophia.resolve_managed_explore_preview(text)','3be65b208aec4ec394c4a021b6063da3',true),
      ('sophia.runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea)','93f6dc236cc2b2e8244ca2da2d03b6c9',true),
      ('sophia.runtime_native_sourced_explore_context(bytea,text,text,jsonb)','f0b42237c7385c4a2aa98ce5d04c1a17',true),
      ('sophia.runtime_native_sourced_explore_result(bytea,text,text,jsonb,bytea,bytea,jsonb,bytea,jsonb)','54c478ab3c556cda509bc3a31eadc655',true),
      ('sophia.source_closure(uuid,uuid[])','2f1ba62fec48a6d3bd994dacac8747d7',false),
      ('sophia.sourced_explore_preview_digest(uuid,uuid,uuid,uuid)','b8b6444863f92f6f203de335fd225269',false)),
     sourced_explore_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('managed_explore_direction_evidence','db88331abdd7aab47687a9fb4b0d5cef48a456176db276fcffeaad007d86e0e9','f8c306e0776d8cbdb28ad83beaa50e61d7396d160b7ef3a8b017bb17f31278cb'),
      ('managed_explore_preview_permits','dd15e40c5b7b7d2ab1a3d19c96227c754a882579ae4531d8c41e2479caf13301','7f2ebdfaedf30f643ddbd8aa945293c255ed22816bed9e341348d44c3be0b1d9'),
      ('managed_explore_sourced_preview_scopes','33a104cbdcbb50938c76f8d085b8ef0496888b90a2512b1b738e2cdc001fc0b2','64abe724846d7129f22e65b622952292e17d304a9952e704a72a942ae9f8e260'),
      ('managed_explore_versions','518847b429cbacb05437946a0992584a6b515b24024c5cbe22006eb4aa5f04b9','028dee6ec940ca2cb1ac372d1ae8af2ae3dfc9ba29fc8e735708e141a0355d5c'),
      ('native_sourced_explore_inputs','dcb58e3f344178fb9be3e32b5ad6728f3643a0aec168344cdc0865bfd97908cb','6f3f5e16be1a28cace0436e0f3070ba53d7f3355b0cdcaa7cc1aa6eef7fd45e0')),
     sourced_explore_indexes(r,n,h,is_unique) AS (VALUES
      ('managed_explore_direction_evidence','managed_explore_direction_evidence_pkey','4c422efc82708a654a3f78d3bbdc9c4b',true),
      ('managed_explore_preview_permits','managed_explore_permits_by_version','180ad6e50b5a575ef99c7a0ff73ef3ef',false),
      ('managed_explore_preview_permits','managed_explore_preview_permits_pkey','d182d719a30e515d74fa30bad44f1375',true),
      ('managed_explore_sourced_preview_scopes','managed_explore_sourced_preview_scopes_pkey','0c6a2134e6fb6c63a94cffe66c632d84',true),
      ('managed_explore_versions','managed_explore_one_native_alternative','239e12d73c113e71398cafd17b86722e',true),
      ('managed_explore_versions','managed_explore_session_number','376ac2a27d8ddb290d9abf4384282851',true),
      ('managed_explore_versions','managed_explore_versions_pkey','97ff8df842ee2b8ecac49131e96d0252',true),
      ('native_sourced_explore_inputs','native_sourced_explore_inputs_pkey','5a65027d7561a6086c3ff3b88004cf60',true)),
     sourced_explore_triggers(n,r,h) AS (VALUES
      ('mark_sourced_explore_preview_scope','managed_explore_direction_evidence','0c2feda4296b15b366e125de82325e1e'),
      ('managed_explore_native_version_immutable','managed_explore_versions','50f6bdad03f0a1821a70cfa71c7a9bbe')),
     -- The 0203 entry uses the reviewed root approval and exact source release before the 0201 validator.
     sourced_eligibility_defs(f,h,api) AS (VALUES
      ('sophia.guard_native_interactive_authority()','74039f419c35bfe952554800b8871e43',false),
      ('sophia.native_interactive_budget_used(sophia.native_interactive_grants)','4aa5d25c4a06e93feb450a19a1ea4c5b',false),
      ('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)','52b116baee8b6b91d04e396f1ca12499',false),
      ('sophia.native_interactive_quote(sophia.native_interactive_grants,sophia.runtime_instances,jsonb,jsonb)','4398392884cc50b2ed5ca22eff576a09',false),
      ('sophia.native_interactive_role(sophia.native_interactive_grants)','a59db1765688959792081201fef61ae5',false),
      ('sophia.native_interactive_tool_digest()','8dcb7e64883f51d6c6170fd6405f2acb',false),
      ('sophia.read_native_interactive_preflight(uuid,boolean)','771abc427ebb748ec99439a1b41ba477',true),
      ('sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)','d1183897d58367ee6a051e7af2d1f597',true),
      ('sophia.runtime_unavailable(sophia.runtime_instances)','f42517810602747e877bb8dec6686d2b',false)),
     sourced_eligibility_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('native_interactive_budgets','1cf7c95ae621ac8d2d3ec966802b54823a6689bdab218ce4fdc0b406b467f8cb','eeb87c1035e45cf8a533694124465a36a080bc9909a02ae95f0fcf0be6cb4842'),
      ('native_interactive_grants','a18c933d4601bde8e7394c2956b482ae93b56f03ea641837bd4db62066d40979','b507ed6434f66dd3e0f04ca7e4f2dc918487a01caff57c5b29ea65aa72385955'),
      ('native_interactive_source_releases','da5904ba85aea49ebcb32ab7a7ad1b7c85a06d75f049050618a7bacbabfa8df1','e497de9eab43a9bc323d74b5ecd1257b25df7299d04efc00cec24fa13615784c')),
     sourced_eligibility_indexes(r,n,h,is_unique) AS (VALUES
      ('native_interactive_budgets','native_interactive_budgets_pkey','dc6a9dde1d0403ad3cb0704fa2ff190d',true),
      ('native_interactive_budgets','native_interactive_budgets_provider_budget_ref_key','125c75fadfef0e2b7ea53ffb57046873',true),
      ('native_interactive_budgets','native_interactive_budgets_hard_limit_evidence_ref_key','116c8cb2f913d134edb7ea56f9da18ca',true),
      ('native_interactive_budgets','native_interactive_budgets_project_id_id_key','66f66df7694ecd866a33999f9da43081',true),
      ('native_interactive_grants','native_interactive_grants_pkey','96bcea0e35d5f8502795584a46309bd0',true),
      ('native_interactive_grants','native_interactive_grants_install_evidence_ref_key','7060edeabae527c6ec0c5084d4906fa0',true),
      ('native_interactive_grants','native_interactive_grants_egress_evidence_ref_key','dc2b6fc9373978748d3419f41b1abf39',true),
      ('native_interactive_grants','native_interactive_grants_project_id_id_key','47e8263217aaaf35324bd3b52ac6e954',true),
      ('native_interactive_grants','native_interactive_grants_budget','65133b6faddb05d106bba234ba712b2c',false),
      ('native_interactive_grants','native_interactive_one_grant','fd124c60c43575247c6516982808fd6e',true),
      ('native_interactive_source_releases','native_interactive_source_releases_pkey','832c02df68cc49300fefa77e0957da34',true),
      ('native_interactive_source_releases','native_interactive_source_releases_release_evidence_ref_key','aada001fcc64c3cb5d1455020929ee90',true),
      ('native_interactive_source_releases','native_interactive_source_rel_project_id_grant_id_source_id_key','747be64ab74a53d7e419256484e44195',true)),
     sourced_eligibility_triggers(n,r,h) AS (VALUES
      ('native_interactive_immutable_budget','native_interactive_budgets','035daee778e74e9a41f3e8ed38a28a29'),
      ('native_interactive_immutable_grant','native_interactive_grants','b7d2f4e93e0c19b4356f77b4b3064d62'),
      ('native_interactive_immutable_release','native_interactive_source_releases','f3547d8b2c0770854290c47fd45fec3a')),
     -- The 0205 private Finch objects require the entire preceding Work catalog.
     -- Recognize an isolated table, routine, index, trigger or exact renamed body as a footprint.
     metered_finch_defs(f,h,body_sha) AS (VALUES
      ('sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)','2f2d7e7006fa9db8bd19b54610197e65','4fe43996e6bd7c382960bcb9a0a0e057'),
      ('sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)','2eaf090eb0ec9226299b17acba8d3d38','84c2bb38dce5211d259100bd58f69f0c'),
      ('sophia.close_creative_flow_finch(uuid,uuid)','97ce8b57000ccc9ec5d437d91d967605','e735ec4eed1d8eda69d33777b029a498'),
      ('sophia.creative_flow_finch_close_job()','3e446bf77bd1170df492be16fd805593','eeb0d5cf483ea5152dd5b035d3e96ef5'),
      ('sophia.creative_flow_finch_funding_current(sophia.creative_flow_operations,sophia.creative_flow_finch_policies,sophia.creative_flow_resources,timestamp with time zone)','d9ea14cf09de906d80f87c90574c698b','4ec61378856195c68a251a9bb09a1f96'),
      ('sophia.creative_flow_finch_hold_guard()','1461a3afc9ab23f168d420ccf3735558','7cec0a878723dc056718c50a0dce5a14'),
      ('sophia.creative_flow_finch_scope(bytea,text,text,jsonb)','3b435085967952141045617a1c226887','c877faa7149f1aa0b05562d4cd97d310'),
      ('sophia.creative_flow_finch_send_immutable()','c71ba5435ca0f816b58031f5253498a1','4a32f64fd35f0a001a5332d3c2cb6e0d'),
      ('sophia.record_creative_flow_finch_outcome(uuid,jsonb)','e02d0b2ae05cc151b966d55000579c7d','987ae0ddf41fdc69e2e4a30234b6d03a')),
     metered_finch_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_finch_policies','f4fd6684db1db59f1956d74f17dbb669a7292fc52de23baf917f844a4a3e12ac','fa427239055ac63d35f70eb0b0ad1138003555325fcd09827edc327e7f9fa0e9'),
      ('creative_flow_finch_runs','8f6f830c11cc4470a3fc47d76c3b4c55269773799eb4aa049e95aec96605d0cc','a91526632ce5035bbd5c25f0a8c683e850d1a57f550f4ede2e5c2ea5df81cda5'),
      ('creative_flow_finch_sends','657deefb45ce08063d19b27e44782c1a551755792c799efe08d44e88d1e0c10d','84dbfd0ce007f35e34ca57f304402c1774cf1ed114854c728cd762da238bb720')),
     metered_finch_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_finch_policies','creative_flow_finch_one_policy','bc9e4567e11bf5ef7bf0e46f466ab822',true),
      ('creative_flow_finch_policies','creative_flow_finch_policies_approval_ref_key','598092d7c84a84197702bbe95e77c234',true),
      ('creative_flow_finch_policies','creative_flow_finch_policies_pkey','72b5c4448ea8c1fbb32b54a2d1cd89da',true),
      ('creative_flow_finch_runs','creative_flow_finch_runs_operation_id_key','0f5721180ef03b5b70a3611e4c79d986',true),
      ('creative_flow_finch_runs','creative_flow_finch_runs_pkey','629724dd63bddbeaa68d7523f5c3e467',true),
      ('creative_flow_finch_sends','creative_flow_finch_response_once','822478126c0b3b31a7282fad76e80f45',true),
      ('creative_flow_finch_sends','creative_flow_finch_sends_pkey','546a1c3314e79be160371198eb4acbca',true),
      ('creative_flow_finch_sends','creative_flow_finch_sends_project_id_reservation_id_key','72d970d850d7f1bbe094fdae61e51e84',true),
      ('creative_flow_finch_sends','creative_flow_finch_sends_project_id_run_id_ordinal_key','cb4c7605ee83e506b14ab522355efb28',true)),
     metered_finch_triggers(n,r,h) AS (VALUES
      ('creative_flow_finch_policy_immutable','creative_flow_finch_policies','1d09ac542fe20947fa4472256a8bec86'),
      ('creative_flow_finch_run_immutable','creative_flow_finch_runs','2fd0239445df2a0545006043882ac039'),
      ('creative_flow_finch_send_immutable','creative_flow_finch_sends','d9ac6db830b2f7f544d532b30dadae14'),
      ('creative_flow_finch_hold_guard','creative_flow_operations','750548a252764954e6a81865bb77f443'),
      ('creative_flow_finch_close_job','jobs','00da03a46fb63fc3c42eade315b0b7bd')),
     ask_delivery_def(f,h,body_md5,sha) AS (VALUES
      ('sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)',
       'f27bacceaf9b5b05a1c314af235b24d9','3791409294953febf4c560de071f2c72',
       'ddf203136f1abd66a52ff2da41c0ba1667576aa2656fb6c04ae95151cf020582')),
     ask_delivery_routines AS (
      SELECT p.oid FROM pg_proc p CROSS JOIN ask_delivery_def d
       WHERE p.pronamespace=to_regnamespace('sophia')
        -- A renamed copy of the superseded draft still makes the final catalog mandatory.
        AND (p.proname='resolve_creative_flow_ask_delivery'
             OR md5(p.prosrc) IN (d.body_md5,'ef3dcff69532dc309ec9affc563b5444'))),
     research_recovery_defs(f,h,body_md5,api) AS (VALUES
      ('sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)',
       '6afd980b2d4e6d26ee72f504b341e16b','085be6b0efabf58812659dd70ba7f076',false),
      ('sophia.creative_flow_research_current(sophia.creative_flow_research_runs)',
       '943e7c6100b9836b97c5b5d959390d3f','cca4b1b87c91a21268fdd04f187efbae',false),
      ('sophia.creative_flow_research_executor_allowed(sophia.creative_flow_research_executors,boolean)',
       'c59a6a4c1df9a13d90522c99243c9ee0','5beefe2752d9103be0cbaf12ffe991ad',false),
      ('sophia.creative_flow_research_executor_current(sophia.creative_flow_research_executors)',
       '1891e16ec3aa15f9d87ff8ca3e1e808c','f4cdb574af91fa47065ebb485b740e92',false),
      ('sophia.start_qualified_work_research(uuid,uuid,text,text)',
       '615ade6f395a31611f5d79d196522f86','186f34848530b6641fe3b2fb2ed6cbfb',true),
      ('sophia.runtime_poll(bytea,text,text,bigint,integer)',
       '0014e29751365b7d7945138ca240164e','d2e19fdbce72c4b0895e7b8dd4ecaafe',true)),
     research_recovery_routines AS (
      SELECT p.oid FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
       AND (p.proname IN ('creative_flow_research_authorized','creative_flow_research_executor_allowed')
            OR EXISTS(SELECT FROM research_recovery_defs d WHERE md5(p.prosrc)=d.body_md5))),
     research_recovery_profile AS (SELECT EXISTS(SELECT FROM research_recovery_routines) AS present),
     ask_delivery_profile AS (
      SELECT ((SELECT present FROM research_recovery_profile) OR EXISTS(SELECT FROM ask_delivery_routines)) AS present),
     metered_finch_profile AS (
      SELECT ((SELECT present FROM ask_delivery_profile)
       OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=to_regnamespace('sophia')
                 AND starts_with(c.relname,'creative_flow_finch_'))
       OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
                 AND (position('creative_flow_finch' IN p.proname)>0
                      OR EXISTS(SELECT FROM metered_finch_defs d WHERE d.body_sha=md5(p.prosrc))))
       OR EXISTS(SELECT FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
                 WHERE c.relnamespace=to_regnamespace('sophia') AND starts_with(g.tgname,'creative_flow_finch_'))) AS present),
     -- 0204 is a new metered continuation. A partial installation must not use a historical Work profile.
     metered_research_profile AS (
      SELECT ((SELECT present FROM metered_finch_profile)
       OR to_regclass('sophia.creative_flow_research_meter_policies') IS NOT NULL
       OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.creative_flow_research_sends')
          AND NOT a.attisdropped AND a.attname IN ('policy_sha256','request_sha256','request_bytes','input_cap','output_cap',
            'bound_micros','metered_response','metered_cost_micros'))
       OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (
          p.proname ~ 'creative_flow_research_meter|creative_flow_research_require_metered_'
          OR md5(p.prosrc) IN ('9e979d159cdf71775b90bc1544c21594','0fce77abf790f7d6cc322a76217c92e7')
          OR (p.proname IN ('claim_creative_flow_research_model_send','end_research_reservation','creative_flow_research_settlement_guard',
            'runtime_research_context','close_creative_flow_research')
            AND p.prosrc ~ 'requires a metered claim|creative_flow_research_require_metered_|metered_response')))) AS present),
     metered_research_defs(f,h,api) AS (VALUES
      ('sophia.close_creative_flow_research(uuid,uuid)','5d4998aaef72c8206e0e7176e2c36935',false),
      ('sophia.creative_flow_research_require_metered_send(sophia.research_scope,text)','2985aeb18e0051f08cb2da91a71b592e',false),
      ('sophia.runtime_research_context(bytea,text,text,jsonb)','d7466177d0eb5c5edb1dc0f3cb7dd462',true),
      ('sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)','dc223977aef92450ede1b39680938055',false),
      ('sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)','55f31cff3ed205462eed8ff4e566d0ab',false),
      ('sophia.creative_flow_research_meter_policy_digest()','cb4a687ff581341e2a2a0a892c45a782',false),
      ('sophia.creative_flow_research_meter_role(name)','447ff19e6e9759d407529d2db3cb4903',false),
      ('sophia.creative_flow_research_require_metered_end(sophia.research_reservations,text,numeric,jsonb,text)','dc640db4e023f1d6a591f4af39016e38',false),
      ('sophia.creative_flow_research_settlement_guard()','ef9edd243e0fa38483bd11ccbe2e4df9',false),
      ('sophia.end_research_reservation(uuid,uuid,text,numeric,jsonb,text)','7454cb741b574ee9ce8425283a6ce727',false),
      ('sophia.record_creative_flow_research_metered_response(uuid,jsonb)','e1808eb1d30842f7b3a570975c7739ba',false)),
     metered_research_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_research_meter_policies','518517c9f8d07ea760d1c1266968c7b26bc207d2bd80ae230031a3140c013af3','372df50c9b913f2ff5fefc8dd77cd4dda45c24dff0e2febeeb793faa54b5c19b'),
      ('creative_flow_research_sends','2c5696ad72d55d78b520aadbf863fb925451aede09ab860a8846d1cbb173b3ea','b2856fd11b7b8244eba96531f7f95212c95984559762c328c5ece46b1a59e857')),
     metered_research_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_research_meter_policies','creative_flow_research_meter_policies_pkey','d927c1b07d8ef4fbb75aa688f59da7fa',true),
      ('creative_flow_research_meter_policies','creative_flow_research_meter_policies_approval_ref_key','805dc5461fafd574ecaef747514fa154',true),
      ('creative_flow_research_meter_policies','creative_flow_research_meter_current','7821ff9ebdc70501515f954379562e39',true),
      ('creative_flow_research_sends','creative_flow_research_meter_response_once','ef6c80c148ac2cccd025781a3f0197a3',true)),
     metered_research_triggers(n,r,h) AS (VALUES
      ('creative_flow_research_meter_policy_digest','creative_flow_research_meter_policies','7e3aea07c7d2ec552ee9fca6adf20edb'),
      ('creative_flow_research_meter_policy_immutable','creative_flow_research_meter_policies','01f225353a8b57168a1d7864069fa3ff'),
      ('creative_flow_research_settlement_guard','research_reservations','ab1580430bf1dffa0046889a8684b87f')),
     sourced_eligibility_profile AS (
      SELECT ((SELECT present FROM metered_research_profile) OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
        AND (position('native_sourced_explore_eligibility' IN p.proname)>0
          OR md5(p.prosrc)='41dcae4a5ea5a404382b803d79e764cd'))) AS present),
     sourced_explore_profile AS (
      SELECT ((SELECT present FROM sourced_eligibility_profile) OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=to_regnamespace('sophia')
                  AND (starts_with(c.relname,'native_sourced_explore_')
                       OR c.relname IN ('managed_explore_session_number','managed_explore_one_native_alternative')))
       OR EXISTS(SELECT FROM pg_attribute a WHERE NOT a.attisdropped AND (
                   (a.attrelid=to_regclass('sophia.managed_explore_versions') AND a.attname='comparison_run_id')
                   OR (a.attrelid=to_regclass('sophia.managed_explore_direction_evidence')
                       AND (a.attname IN ('native_run_id','citation_source_id') OR (a.attname='turn_id' AND NOT a.attnotnull)))))
       OR (to_regclass('sophia.managed_explore_versions') IS NOT NULL AND NOT EXISTS(
           SELECT FROM pg_constraint k WHERE k.conrelid=to_regclass('sophia.managed_explore_versions')
            AND k.conname='managed_explore_versions_project_id_session_id_number_key'))
       OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (
                  position('native_sourced_explore' IN p.proname)>0
                  OR (p.proname IN ('runtime_native_interactive_result','managed_explore_version_entry',
                       'managed_explore_session_source_allowed','read_sourced_explore_pair','read_managed_explore_session')
                      AND p.prosrc ~ 'native_sourced_explore_|comparison_run_id|citation_source_id')))) AS present),
     precision_profile_defs(f,h,footprint,api) AS (
      SELECT d.f,coalesce(s.h,d.h),d.footprint,d.api FROM precision_defs d
      CROSS JOIN sourced_explore_profile p LEFT JOIN sourced_explore_defs s ON p.present AND s.f=d.f),
     precision_map AS (SELECT to_regclass('sophia.managed_explore_precision_maps') AS oid),
     precision_package_origin AS (
      SELECT pg_get_constraintdef(k.oid) AS definition,k.convalidated FROM pg_constraint k
       WHERE k.conrelid=to_regclass('sophia.managed_explore_source_packages')
        AND k.conname='managed_explore_package_origin' AND k.contype='c'),
     precision_catalog AS (
      SELECT (p.present OR m.oid IS NOT NULL
       OR EXISTS(SELECT FROM precision_defs d WHERE d.footprint AND to_regprocedure(d.f) IS NOT NULL)
       OR EXISTS(SELECT FROM precision_package_origin WHERE position('sophia.prototype-source.precision.v1' IN definition)>0)) AS present,
      (EXISTS(SELECT FROM precision_package_origin WHERE convalidated
        AND md5(definition)='57a98e90fd79eef35aadc8a1fc0e80a2')
       AND NOT EXISTS(
        SELECT FROM precision_profile_defs d LEFT JOIN pg_proc p ON p.oid=to_regprocedure(d.f)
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
         OR coalesce(c.relacl,acldefault('r',c.relowner))::text IS DISTINCT FROM
            CASE WHEN current_setting('server_version_num')='170006'
              THEN '{postgres=arwdDxtm/postgres}' ELSE '{postgres=arwdDxt/postgres}' END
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
      FROM precision_map m CROSS JOIN sourced_explore_profile p),
     -- CF-REL-GUARD: the pre-Creative Flow vectors above are unchanged. Any Creative Flow
     -- Work footprint requires the complete 0187–0193 catalog, including BOTH post-write fences.
     -- Pins are pg_get_functiondef/pg_get_triggerdef under pg_catalog after applying the exact
     -- migrations on PostgreSQL 16 as postgres. 0192 alone is not an approved vector here.
     creative_flow_execution(f,h) AS (VALUES
      ('sophia.conversation_delivery_ineligible(sophia.outbox)','2ed7a565e6a38579f9c9ed0d795418b3'),
      ('sophia.conversation_execution_claim(uuid,uuid,text,bigint)','a370b855578f3d6395595c895e05a403'),
      ('sophia.conversation_execution_go(uuid,uuid,text,bigint)','6d38a9d46246231785a84f38d0597566'),
      ('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)','195fbb6da9cd5412f899b6a24e474656')),
     creative_flow_defs_0193(f,h,api) AS (VALUES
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
     creative_flow_relations_0193(r,columns_sha,constraints_sha) AS (VALUES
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
     creative_flow_indexes_0193(r,n,h,is_unique) AS (VALUES
      ('api_accounts','api_accounts_one_root','20314f778f3067a92c021ab0360b7824',true),
      ('conversation_grants','conversation_grants_current','55aa1839cc3e8fe99e283827be15b927',true),
      ('conversation_source_bound_replies','creative_flow_knowledge_meter','7a09a3f56311e4f0c109d12f44d123a6',false)),
     creative_flow_triggers_0193(n,r,h) AS (VALUES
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
     -- 0194 is an entire optional profile. Detect partial installation without consulting a migration ledger.
     live_funding_defs(f,h) AS (VALUES
      ('sophia.claim_creative_flow(uuid,uuid,text)','fb0c6e3d4d101f5103652a66f2a8b16f'),
      ('sophia.claim_creative_flow_live(uuid,uuid,text)','a1db6a1d8704331cdaecb83d6d98f451'),
      ('sophia.creative_flow_check_payer_enrollment()','f35edf254c1b484cc94b150c2e2c519d'),
      ('sophia.creative_flow_claim_core(uuid,uuid,text,boolean)','2cce1c117d8eff8aee0e6d5bec987157'),
      ('sophia.creative_flow_fence_payer_connection()','8addf8cac077c1bfcefd567907fb64ac'),
      ('sophia.creative_flow_finish_core(uuid,uuid,text,bigint,boolean)','50979bf698f427aa6b9132522bf84459'),
      ('sophia.creative_flow_live_check(sophia.creative_flow_operations)','c77f6a051905c56d949260f6962c617f'),
      ('sophia.creative_flow_lock_payer_account(uuid)','d061341ea00058a5f61fc09b8b63cd31'),
      ('sophia.creative_flow_payer_isolated(uuid)','e8950b6a99e4fb0373913688e865b32e'),
      ('sophia.creative_flow_queue_core(uuid,text,jsonb,boolean)','31287ef69903b88c44a757343c97dfef'),
      ('sophia.finish_creative_flow(uuid,uuid,text,bigint)','9f4b87f8113073c5bb17b27ccd29df9b'),
      ('sophia.finish_creative_flow_live(uuid,uuid,text,bigint)','efd26b275cc62498e5fca945508bedf4'),
      ('sophia.queue_creative_flow(uuid,text,jsonb)','632212c8a1eb1f90dc9c114328fa00c3'),
      ('sophia.queue_creative_flow_live(uuid,text,jsonb)','fa8889c1d2dc3e59893782c4168a0c98'),
      ('sophia.read_creative_flow_live(uuid,text)','d836ae60ed37de1d907ba1a4f893daaa')),
     live_funding_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('api_connections','337db363af3f451dc399cdf0bb4c390cc8374a82ef24c8e00783c30371681b55','fcf3b0c02e78e417c1e05a20fa5681d54f55a94ecded66380de6355d0379c874'),
      ('creative_flow_live_payer','2fa5add23de3d0db547df3d66a26842d63c0671157d42e5fd00f12186acc9065','34ebb6f8f74d7c94c520743d1551d3d2ff3fd8af8f9fad940450f6503dd96f39'),
      ('creative_flow_live_stage_grants','d5e0ace55b4c2fd3a725dba278416ee2c310ccc26220601a7e7fb05230393bab','028aa6e48dc63fb6ad627d534fd104febfa421ddfedd06edfd833808814c5cca'),
      ('creative_flow_operations','d9bedffa884d2bd50fbff1232a8c8b0947705cb55d674e7b74e28ba0a12332c0','775f7ab79df748c0cb7148cb9afcbaef574a37169790294ae4c58dced2f9e811')),
     live_funding_triggers(n,r,h) AS (VALUES
      ('api_connections_fence','api_connections','cd942c6271d547256149c6e7b65316e9'),
      ('creative_flow_live_payer_connection','api_connections','5edb361cb8fe4ffa16430f7613fa104b'),
      ('creative_flow_live_payer_enrollment','creative_flow_live_payer','3f47e47ab3304966ec79c26f2dcc0b52'),
      ('creative_flow_live_payer_immutable','creative_flow_live_payer','002bcf766ea9c2f8fc7cdf8b77b10f54'),
      ('creative_flow_live_stage_immutable','creative_flow_live_stage_grants','ecdff3bdd6516c7ae26bc35f50003e24')),
     live_funding_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_live_payer','creative_flow_live_payer_pkey','5741d1e9af567f8e81765a36a896c683',true),
      ('creative_flow_live_payer','creative_flow_live_payer_resource_id_key','327f04b70dadcfaa4032aa9b76561290',true),
      ('creative_flow_live_stage_grants','creative_flow_live_stage_grants_pkey','3b8ca6add587989f8395f42018e35f59',true),
      ('creative_flow_operations','creative_flow_live_work_once','170ccd04e26fcb032129a1c119e7c966',true)),
     -- The joined Work catalog adds 0195 selection, 0197 research preflight and 0198 Ask settlement
     -- as one profile over 0193/0194. A footprint from any of the three requires the complete set.
     joined_live_defs(f,h,api) AS (VALUES
      ('sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)','d9cb3e3a8ffb9bf9a633b0521d712513',false),
      ('sophia.change_creative_flow_live_resource_selection(uuid,uuid,text,text)','bc55bbc9de76fbe8663f7a7bd4edc701',true),
      ('sophia.claim_creative_flow_live_ask(uuid,uuid,text)','5eb069111680f05a9186445a81b9ef19',false),
      ('sophia.creative_flow_live_ask_current(sophia.creative_flow_operations)','5b3f67167ae9278c469dc02972e9a59d',false),
      ('sophia.creative_flow_live_ask_locked(uuid,uuid,text)','f00a9aeeffb4161d95ab9cbb7c1fdc81',false),
      ('sophia.creative_flow_live_ask_profile(sophia.creative_flow_resources)','971dd05be42931b1bed3c0682198e9fd',false),
      ('sophia.creative_flow_live_ask_source_withdrawn()','78bce4d0869c8167547f90e838306dfe',false),
      ('sophia.creative_flow_live_research_preflight(uuid,uuid)','c90a26e447f4118aa8f229a37cf23c8f',false),
      ('sophia.creative_flow_live_research_scope(uuid,uuid)','792eda84ec33ac33579c62db22fb7ec8',false),
      ('sophia.creative_flow_live_work_transition()','8a323e83e2b3e17b3b90829fd05167e6',false),
      ('sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)','cf55d22eac3da1b472964058bb498b90',false),
      ('sophia.read_creative_flow_live_resource_selection(uuid)','928386a185a8cc2beb8c308d1906b68d',true),
      ('sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)','cdb2f4a02dd58c33826d0a5d96331790',false),
      ('sophia.send_creative_flow_live_ask(uuid,text,text,text,uuid,text)','ed4083a93fa68fd9f99966c6adca93f1',true),
      ('sophia.start_qualified_work_research(uuid,uuid,text,text)','612cad50d0fadea8b2ce2c1e7ad3d9d0',true)),
     joined_live_helpers(f,h,api) AS (VALUES
      ('sophia.can_edit(uuid)','829014cf23e60cf39ff917fcdc00f896',true),
      ('sophia.conversation_append(uuid,uuid,text,uuid,text,text,uuid)','4586ad9db87825b52ad04d4178f4bbef',false),
      ('sophia.conversation_ledger_amount(jsonb,text)','172b11b0a6b3c2e2ba91e5306ba4962b',false),
      ('sophia.conversation_locked(uuid)','03756b0ad1109aa4e67b2071a1c196ed',false),
      ('sophia.conversation_moved(uuid,uuid,text,boolean)','83b71a8d4780a566eb0a8fa88c47f49d',false),
      ('sophia.conversation_open(uuid)','1985d016eb1c1a51de9e06f07766b449',false),
      ('sophia.conversation_prior(uuid,text,text,jsonb)','0c2d4930798427875eae881c0f6d1c66',false),
      ('sophia.conversation_receipt(uuid,sophia.conversation_messages,sophia.conversation_replies)','bf7944760fa97159490c0d4612af49b8',false),
      ('sophia.conversation_text(text,integer)','2882272ecee4bed90d0872b2a5ca285d',false),
      ('sophia.conversation_writer(uuid)','7da0ab4242991a0fc6d752d51f1535b4',false),
      ('sophia.emit_project_event(uuid,text,text,uuid,bigint,text)','677cb9b0308a57ed7810bcf71625b6b0',false),
      ('sophia.native_static_design_brief(uuid,bigint,uuid)','9afd67ec04e04007a2d2082f4da57284',false),
      ('sophia.native_static_design_current_brief(uuid,bigint,uuid)','183a23b3bc7e824b1b27448b9a74a7df',false)),
     joined_live_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_live_ask_dispatches','32b0d21a2353f901eec695c1300c60633eee721b709299d9b32c00b7254c6322','601d8759aed477c76059201308ff901a0fa9cfc2550c4c40ee7a3da518231dfa'),
      ('creative_flow_live_ask_egress','ddd70a228c36b3cf8cadfa06506a113b9c2221c35a7bcf46a33846be48325e4b','c20509502434f5a0f58afdce5fdd61780047c358040d7c0a6bc875d6d77ab948'),
      ('creative_flow_live_research_reviews','56b3ba23d5a6e50abe384d40bbb76ae64a1c1c33460677958aaab497fe4b56b3','639e1f1fb0226b164d6ff0bb49b2d8eb0a2b14d7d632dc400ba6af15395082f1'),
      ('creative_flow_live_resource_selections','1563e5d2c21bd6acc8a14f499d11d81ebf72261fc68b5f48dcc60a17f01b5dc1','078c100dc52e51687ac7c4e55a9bee205d5966f3374bc4cbd85a616521e1b2e1'),
      ('creative_flow_operations','2fc7a24aab2c2478901998d8bc55c3cdc8698e35cda365202fc9b09385b87a67','66f5da4862951affe0758221cc83da653d29e54ccdb95cadfc96d6686c5f9b96')),
     joined_live_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_live_ask_dispatches','creative_flow_live_ask_dispatches_claim_id_key','efee3b086f3ce6bcb91531c1093d6737',true),
      ('creative_flow_live_ask_dispatches','creative_flow_live_ask_dispatches_pkey','e9e95c387e244ded36337a377410025d',true),
      ('creative_flow_live_ask_dispatches','creative_flow_live_ask_dispatches_response_id_key','b82b464dd01e3ea261f1bd66bdef15a0',true),
      ('creative_flow_live_ask_egress','creative_flow_live_ask_egress_approval_ref_key','173763ac2e7b6cb1a269510f32387f00',true),
      ('creative_flow_live_ask_egress','creative_flow_live_ask_egress_pkey','9fbc55844af458e6cc5dd0bdfc415fc5',true),
      ('creative_flow_live_ask_egress','creative_flow_live_ask_egress_source','e3f9cc47de174694c70ae58a724cdee7',false),
      ('creative_flow_live_research_reviews','creative_flow_live_research_reviews_pkey','46a48967238e4e9fd1c7e2adff6aac9d',true),
      ('creative_flow_live_research_reviews','creative_flow_live_research_reviews_review_ref_key','ea98ff43142703fc0a2fa8761f604745',true),
      ('creative_flow_live_resource_selections','creative_flow_live_resource_selections_pkey','de32395788b25c31727a90d5df3d15ba',true),
      ('creative_flow_operations','creative_flow_operations_pkey','ffc5443e896c35e0ee7c76da4d2411ca',true),
      ('creative_flow_operations','creative_flow_operations_project_id','9574faaaffa1d6b5615cbab8596953d7',true),
      ('creative_flow_operations','creative_flow_operations_project_id_actor_id_request_key_key','f2085371a40e72f4a23de81bb8dad4a0',true),
      ('creative_flow_operations','creative_flow_operations_project_id_reply_id_key','5fcb6000bdd191cecead2acab1196987',true)),
     joined_live_triggers(n,r,h) AS (VALUES
      ('creative_flow_live_ask_egress_immutable','creative_flow_live_ask_egress','113eb1c45ea4ddfefd92448510b50319'),
      ('creative_flow_live_research_review_immutable','creative_flow_live_research_reviews','c0e1f6ac69724e1bfe7b56736fb4174d'),
      ('creative_flow_live_work_transition','creative_flow_operations','3740619b9c5c3a1c455fd57d2d0dc1c8'),
      ('creative_flow_live_ask_source_withdrawn','source_objects','33cabb9fb1c38e4f737fabdea0855c91'),
      ('source_objects_retire_room_brief','source_objects','6c1454570ce552d39d0bf165f41cd25e'),
      ('source_objects_withdraw_work','source_objects','4c21fa39d03e608f516cfef08defb4f6')),
     -- 0200 adds funded Research to the complete 0198 Work catalog. Recognize actual objects or
     -- amended entry points, so an incomplete installation cannot use the older Work profile.
     funded_research_defs(f,h,api) AS (VALUES
      ('sophia.admit_research_task(uuid,text,text,jsonb,text,text)','bedff230032fc3e02bc5873c92dd26c2',true),
      ('sophia.attempt_consumed_sources(uuid,uuid)','21920039504df9318e8081c10727ace8',false),
      ('sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)','a95babfb9ae7de2889399d04395d9b34',false),
      ('sophia.close_creative_flow_research(uuid,uuid)','f22216d15a3106e1812eedea3029d411',false),
      ('sophia.contribution_allowance(uuid,uuid)','95e8007cfca52e5182286f9bd22a68f2',false),
      ('sophia.contribution_lineage_unbound(uuid,uuid)','fdeba7d169eac2af4b87f8790c84413b',false),
      ('sophia.contribution_project_committed(uuid)','2f445d1f05c0d20bf887ab6d13f9bd3f',false),
      ('sophia.contribution_refuse(text)','f882a6042e87c52885a2eb174a8f9494',false),
      ('sophia.contribution_resource(uuid,uuid)','7c056f7de70be558e3274e03ea344959',false),
      ('sophia.creative_flow_research_close_job()','5782da6cf6884074c16f989f6e957d5d',false),
      ('sophia.creative_flow_research_command()','d0586a655f860cb31c725939c2174015',false),
      ('sophia.creative_flow_research_current(sophia.creative_flow_research_runs)','3b0b58a50692af48f789cca53eaa3bc7',false),
      ('sophia.creative_flow_research_delivery(sophia.outbox,sophia.execution_bindings,sophia.runtime_instances)','35f0fe3cbc06f9b010ae15f2c902c730',false),
      ('sophia.creative_flow_research_executor_current(sophia.creative_flow_research_executors)','39ca3abbded8c1fb44423bed10a6e712',false),
      ('sophia.creative_flow_research_receipt(sophia.creative_flow_research_runs)','b996a7ba0f4b0006b76d903e9a2de06a',false),
      ('sophia.creative_flow_research_require_scope(uuid,uuid,uuid,uuid,boolean)','347d305d453c1199ca00874b0cf5b956',false),
      ('sophia.creative_flow_research_reserve(uuid,uuid,text,text,text,numeric,text)','457e1a4b98fed5248496cff8a2bdadd2',false),
      ('sophia.creative_flow_research_review_current(sophia.creative_flow_research_executors,uuid,bytea)','181541452944d283daaa3e0f448a8856',false),
      ('sophia.creative_flow_research_settlement_guard()','124a4bdb91cf0a30a6402aacda3336ab',false),
      ('sophia.end_research_reservation(uuid,uuid,text,numeric,jsonb,text)','5730aa71beaf485bce03d349ae102497',false),
      ('sophia.guard_design_create_funding()','fba9839523bb318fb1e20aaeb92876ff',false),
      ('sophia.guard_native_interactive_command()','a57daad11570a6fe0a9e9b60d4fd33f6',false),
      ('sophia.guard_native_static_design_command()','b57ca68ca13749055bc5d381795c1e7e',false),
      ('sophia.guard_native_static_design_reservation()','52d4ec3782c2cafe992bed1f9c34927f',false),
      ('sophia.native_delivery_ineligible(sophia.outbox,sophia.goals,sophia.commands,sophia.execution_bindings,sophia.runtime_instances)','4bd08d6cd706ca62191061394107ef52',false),
      ('sophia.native_interactive_current(sophia.native_interactive_runs,sophia.runtime_instances)','c97009982fa9010ea2175979609846b0',false),
      ('sophia.native_interactive_project_terminal_job()','13bfca7f76a6c9f13551c3f843affad1',false),
      ('sophia.notify_runtime_command()','471f3a1dc3d7ab422fb5a1cbd38b4215',false),
      ('sophia.research_own_reservation(sophia.research_scope,text)','4c590b433cdd43eb362d7abbf35982ef',false),
      ('sophia.research_readable(sophia.research_scope,uuid)','9fac263fe22724029ca04e675d637f66',false),
      ('sophia.research_scope_of(bytea,text,text,jsonb,boolean)','3dcba58f55abd4afce7de05dc2c86ae7',false),
      ('sophia.research_task_funding(uuid,uuid)','2aa902ecbedc2c540ab7c3500c31e22b',true),
      ('sophia.reserve_research(uuid,uuid,text,text,text,numeric,text)','18fb9cd3f1207c1c181d56cfe8b1051d',false),
      ('sophia.runtime_authenticate(bytea,text)','48a3c878c8fe8993b3cefe8482461a86',false),
      ('sophia.runtime_lease(bytea,text,text)','0c03b5df34b70ee5b8781ce0bdcc768d',false),
      ('sophia.runtime_poll(bytea,text,text,bigint,integer)','44c3309edcb18aac97cd3838d61cca5d',true),
      ('sophia.runtime_research_context(bytea,text,text,jsonb)','299de7697c1e5d7703d5babb427ecf35',true),
      ('sophia.runtime_research_reserve(bytea,text,text,jsonb)','28587e1f81d50129c0550ce283bccb26',true),
      ('sophia.runtime_research_reserve_v1(bytea,text,text,jsonb)','13657cfbe32832be11e38ba9cda904cd',false),
      ('sophia.runtime_research_settle(bytea,text,text,jsonb)','8fe7e044f546ae2ef2d913f3a2c605c3',true),
      ('sophia.runtime_research_submit(bytea,text,text,jsonb)','787c43f88b4e5cbf24884aa92e1a7898',true),
      ('sophia.send_conversation_addressed_input(uuid,text,text,text,text,jsonb,uuid,uuid)','9b2693092a95ccf76c3381ca4972649d',true),
      ('sophia.send_conversation_addressed_input(uuid,text,text,text,text,jsonb,uuid,uuid,jsonb)','cddc54ef6d02d483a7ac0bacc061c3bd',true),
      ('sophia.settle_denied_native_static_review()','aa2f2df66aca4991253ed8c8c5f2ba58',false),
      ('sophia.source_withdrawn(uuid,uuid)','8848b48c9844e012e494b23701cd888f',false),
      ('sophia.start_qualified_work_research(uuid,uuid,text,text)','f438e1c64c904a65f8c3d047523b4a5c',true)),
     funded_research_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_research_executors','ed2132690ffd218c8b710fe613f20337493df6fce7c6a5e5a52b8f30b05226b2','8ef6e30e260800eb1520c844752dad8b9cbcf8e854b5b53f9da879cb28bc6fa9'),
      ('creative_flow_research_runs','f1f998ca804547e1453152d74b87905f7e4da2799356e55c9299ec7bcc7dc9a5','9f1abf2f784ff9c48d8dfdcb0ab2f7a8a57fdab4a98f514d5361f2bd79f7de2b'),
      ('creative_flow_research_sends','4f6ecba937ecd438dbf00dfb3ca568d7086b52875c0a81c67cbaa1e631cb72e7','03a0d527ce1bcd73d4859f795bbcd0b8fec406dff6509cc88aa99a2ed55d5c7b')),
     funded_research_shared_storage(r,columns_sha,constraints_sha,read_roles,policies_sha) AS (VALUES
      ('jobs','d4ab9843c6b8612755e90f3f9b82c3dd5767ed5718789e992a237011f6e6d0d0','d689b2f1f44bb05580f59588b8b40d4f29d83017aadf36b99269d25dfecce907',ARRAY['sophia_api','sophia_conversation_assembler'],'e4568d6a7a228450381a8b08df9bd2a8222d84fa5718bc8841512e2615108366'),
      ('research_allowances','81ff309bf6419b129d5859d4f5417a2a6bae3aa34a4ae696fe1d27f88e776b86','9b497a73508350c19b21cab95b5e269faf0f5ebaaeb03c4b9aca48b25b400aa0',ARRAY['sophia_api'],'6a451856447734f3b62135a325ada1c565c47d394fc67c4ac8ccd5954d04a00b'),
      ('research_reservations','244a8904423ead897b852a7d037c41a1b78d5c91e5dabcdd837e262c2675684c','3d2cc40f2b49064da30cecb46ae0b28cf34e3cc5ee118a309e8b8f721a1cc9f6',ARRAY['sophia_api'],'6a451856447734f3b62135a325ada1c565c47d394fc67c4ac8ccd5954d04a00b'),
      ('runtime_commands','ce8d58a0f70eeed48368bf287a37ac2f363cd68ee05effd529cd7a9af9332dd6','0b47a8f1b2e8adbb17d2ef914c6c0a6caf20facfaaa622520a46d5a36981797d',ARRAY['sophia_api'],'6a451856447734f3b62135a325ada1c565c47d394fc67c4ac8ccd5954d04a00b')),
     funded_research_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_research_executors','creative_flow_research_execut_project_id_native_resource_id_key','033d56625cddb5f18fbca6cbc48831f2',true),
      ('creative_flow_research_executors','creative_flow_research_executors_installation_evidence_ref_key','0a75c778aed6de7ae89929f8b21c5246',true),
      ('creative_flow_research_executors','creative_flow_research_executors_model_only_evidence_ref_key','e58b217b95768283fce8fefdfb9591ee',true),
      ('creative_flow_research_executors','creative_flow_research_executors_pkey','bb6a5e049b255a4c3e71275c542125ec',true),
      ('creative_flow_research_executors','creative_flow_research_executors_project_id_id_key','1996959acc434da7bdb89365910f31c3',true),
      ('creative_flow_research_executors','creative_flow_research_executors_runtime_id_key','65eeeac6d9873514bc207dee37aa4635',true),
      ('creative_flow_research_executors','creative_flow_research_one_executor','c9d8f86b07d7a01e541a8c50da386a5c',true),
      ('creative_flow_research_runs','creative_flow_research_runs_operation_id_key','eda0f4204458f3475e206b7602a5423b',true),
      ('creative_flow_research_runs','creative_flow_research_runs_pkey','1667a45e6227d286773ac63f48082b97',true),
      ('creative_flow_research_runs','creative_flow_research_runs_project_id_allowance_id_key','e8f75ebf966f71b4541bdd0b8f89ba31',true),
      ('creative_flow_research_runs','creative_flow_research_runs_project_id_attempt_id_key','37a100bdf1a63de87c772bfab76cd355',true),
      ('creative_flow_research_sends','creative_flow_research_sends_pkey','32f43efb9580a0507f40f3088629ccee',true)),
     funded_research_triggers(n,r,h) AS (VALUES
      ('creative_flow_research_executor_immutable','creative_flow_research_executors','437c4ceacbef8431a28eea87d7c8bb62'),
      ('creative_flow_research_close_job','jobs','bd22843a2eb8e24c0255db8ecfb86b32'),
      ('native_interactive_project_terminal_job','jobs','b5b786e5f30be7bf7083d6be311ef286'),
      ('settle_denied_native_static_review','jobs','316cfb46df4397820725afc84e34791b'),
      ('creative_flow_research_settlement_guard','research_reservations','02eb6a75e884cc4d7625b006f09fee6e'),
      ('native_static_design_reservation','research_reservations','cf60f742f49798b0d52e19887ae45203'),
      ('creative_flow_research_command','runtime_commands','98194de14489a07fa5562dbcf318a2a1'),
      ('guard_design_create_funding','runtime_commands','5191bfffe015cc580cda778c764fd7e2'),
      ('native_interactive_command','runtime_commands','a7952f24a87ab64b8a9f181b5370441c'),
      ('native_static_design_command','runtime_commands','dbafed78142cb19fd511c0bb742075ee'),
      ('runtime_commands_notify','runtime_commands','92bd23646447356e4b853f47c2795658')),
     funded_research_profile AS (
      SELECT ((SELECT present FROM sourced_explore_profile)
       OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=to_regnamespace('sophia')
                  AND starts_with(c.relname,'creative_flow_research_'))
       OR EXISTS(SELECT FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
                  WHERE c.relnamespace=to_regnamespace('sophia') AND starts_with(g.tgname,'creative_flow_research_'))
       OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (
                  starts_with(p.proname,'creative_flow_research_')
                  OR p.proname IN ('claim_creative_flow_research_model_send','close_creative_flow_research')
                  OR (p.prosrc ~ 'sophia[.](creative_flow_research_|close_creative_flow_research)'
                      AND EXISTS(SELECT FROM funded_research_defs d WHERE p.oid=to_regprocedure(d.f)))))) AS present),
     joined_live_profile AS (
      SELECT ((SELECT present FROM funded_research_profile)
       OR EXISTS(SELECT FROM joined_live_defs d WHERE to_regprocedure(d.f) IS NOT NULL)
       OR EXISTS(SELECT FROM joined_live_relations d WHERE d.r<>'creative_flow_operations'
                  AND to_regclass('sophia.'||d.r) IS NOT NULL)
       OR to_regclass('sophia.creative_flow_operations_project_id') IS NOT NULL
       OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.creative_flow_operations')
                  AND NOT a.attisdropped AND a.attname='live_selection_revision')
       OR EXISTS(SELECT FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
                  JOIN joined_live_triggers d ON d.n=g.tgname AND starts_with(d.n,'creative_flow_')
                  WHERE c.relnamespace=to_regnamespace('sophia'))) AS present),
     live_funding_profile AS (
      SELECT ((SELECT present FROM joined_live_profile)
       OR to_regclass('sophia.creative_flow_live_payer') IS NOT NULL
       OR to_regclass('sophia.creative_flow_live_stage_grants') IS NOT NULL
       OR to_regclass('sophia.creative_flow_live_work_once') IS NOT NULL
       OR EXISTS(SELECT FROM live_funding_defs d WHERE to_regprocedure(d.f) IS NOT NULL
                  AND NOT EXISTS(SELECT FROM creative_flow_defs_0193 old WHERE old.f=d.f))
       OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.creative_flow_operations')
                  AND NOT a.attisdropped AND starts_with(a.attname,'live_'))
       OR EXISTS(SELECT FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid
                  WHERE c.relnamespace='sophia'::regnamespace AND starts_with(g.tgname,'creative_flow_live_'))) AS present),
     -- Generic assembler qualification still recognizes the historical joined profile. Paid Ask has a
     -- separate 0202-only gate. Either new column makes the complete four-rate catalog mandatory here.
     metered_ask_profile AS (
      SELECT ((SELECT present FROM sourced_eligibility_profile) OR EXISTS(SELECT FROM pg_attribute a WHERE NOT a.attisdropped AND (
        (a.attrelid=to_regclass('sophia.creative_flow_live_ask_egress') AND a.attname='cache_write_micros_per_million')
        OR (a.attrelid=to_regclass('sophia.creative_flow_live_ask_dispatches') AND a.attname='cache_write_input_tokens')
      ))) AS present),
     metered_ask_defs(f,h,api) AS (VALUES
      ('sophia.creative_flow_live_ask_current(sophia.creative_flow_operations)','14e0accddbbbeb66da5b403c15eccb02',false),
      ('sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)','0236ab40877d32dc339874d7e2072bc4',false)),
     metered_ask_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_live_ask_dispatches','2b4b820ca1ff1f508484ee6e6a877c74eabd0de88f3e144697888373c74b0c1f','340320a77ed40d2384c12f617f44c009c1d2ce4fd068504b7254b03ea71b134e'),
      ('creative_flow_live_ask_egress','8cb17f6e1f57ee4c5fbd3603fe8fd2044fda98852b5b8e41167f62429f591faa','904a4e2b49e74120cbefacae63da361f227467755351b3f97335982de4cdcb45')),
     research_delivery_defs(f,h,api) AS (VALUES
      ('sophia.prune_work_research_delivery()','704d19808232b92668ff64dbbb60aa17',true),
      ('sophia.read_work_research_delivery(uuid,uuid,uuid,text)','4985f4ec757453478913dbf903a40e60',true),
      ('sophia.runtime_work_research_delivery(bytea,text,text,jsonb)','719864bd61ed235438f42fa091ee8dc6',true),
      ('sophia.stage_work_research_delivery(uuid,uuid,bytea)','1addcc5ccbdedb57a8ab987b423beffd',true),
      ('sophia.start_work_research_delivery(uuid,uuid,text,text)','2784dd974d8affedccab11396d3952bc',true)),
     research_delivery_routines AS (
      SELECT p.oid FROM pg_proc p
      WHERE p.pronamespace=to_regnamespace('sophia') AND EXISTS(
       SELECT FROM research_delivery_defs d WHERE p.proname=split_part(split_part(d.f,'(',1),'.',2))),
     research_delivery_profile AS (
      SELECT (EXISTS(SELECT FROM research_delivery_routines)
       OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=to_regnamespace('sophia')
        AND starts_with(c.relname,'creative_flow_research_delivery_'))) AS present),
     research_sender_turn_def(f,h,sha,api) AS (VALUES
      ('sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)','8968e36304988542585490e23f225d4e',
       'b9c06cb3e59c148b0ae3f9ebd3edfaf6ad01a6c2e1189bd20dd5a98333901146',false)),
     research_sender_turn_routines AS (
      SELECT p.oid FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
       AND (p.proname='check_creative_flow_research_sender_turn' OR md5(p.prosrc)='5544b55786448d8c2600b23cf6bc6252')),
     research_sender_turn_profile AS (
      SELECT EXISTS(SELECT FROM research_sender_turn_routines) AS present),
     research_delivery_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_research_delivery_mailbox','6967035075375196d622d1ca46689c3f967b0867042faee6ddc4845cd181665d','705ac2fd8a635f08172a6dbe715497b3e6a9e88784eab1801a195b3f2560db47')),
     research_delivery_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_research_delivery_mailbox','creative_flow_research_delivery_mailb_project_id_attempt_id_key','f8f3615af151eb67b1365bae051fb71c',true),
      ('creative_flow_research_delivery_mailbox','creative_flow_research_delivery_mailbox_pkey','ac636fb01daa7dcafb87c46448de19d1',true)),
     sol_profile AS (
      SELECT (to_regclass('sophia.creative_flow_sol_work') IS NOT NULL
       OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
        AND (p.proname LIKE 'creative_flow_sol_%'
         OR p.proname IN ('creative_flow_stage_payer','creative_flow_live_funding_denial')
         OR p.prosrc LIKE '%creative_flow_sol_%'))
       OR EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
        WHERE c.relnamespace=to_regnamespace('sophia')
         AND (t.tgname LIKE 'creative_flow_sol_%' OR t.tgname='creative_flow_stage_payer'))) AS present),
     sol_defs(f,h,api) AS (VALUES
      ('sophia.creative_flow_claim_core(uuid,uuid,text,boolean)','354b257b7ff6188058df8d426af0b58a',false),
      ('sophia.creative_flow_finch_scope(bytea,text,text,jsonb)','4389ea04ca5a255514ee3b854f0c97ab',false),
      ('sophia.creative_flow_live_check(sophia.creative_flow_operations)','eb532dd0e8da743076009298446881d0',false),
      ('sophia.creative_flow_live_funding_denial(sophia.creative_flow_resources,sophia.creative_flow_operations,boolean)','70b3cb928cbe93ae3401a382564f927a',false),
      ('sophia.creative_flow_payer_isolated(uuid)','288356799c88108c01942e104948c7aa',false),
      ('sophia.creative_flow_queue_core(uuid,text,jsonb,boolean)','59dbd9ef7ddee0593f204b51db111e46',false),
      ('sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)','bf64633bbddf1a44f6414592a25af40b',false),
      ('sophia.creative_flow_sol_finch_grant_current(sophia.native_interactive_grants)','6e00f2920d75f9e064b97e3e1b6f4750',false),
      ('sophia.creative_flow_sol_finch_policy()','be07a534f72a995215d0043326015ea6',false),
      ('sophia.creative_flow_sol_finch_sources(sophia.native_interactive_runs,sophia.creative_flow_finch_policies,sophia.native_sourced_explore_inputs,sophia.native_interactive_revisions)','b109aa8e94a95a4d66a1521db713e08d',false),
      ('sophia.creative_flow_sol_live_check(sophia.creative_flow_operations,sophia.creative_flow_resources)','516242b5cc278246e38949f5e6b8e7ed',false),
      ('sophia.creative_flow_sol_research_current(sophia.creative_flow_research_executors,uuid)','f70089ae546139cb75f3b12b68e80102',false),
      ('sophia.creative_flow_sol_research_policy()','ad82b5613e6820357bc56b2319364447',false),
      ('sophia.creative_flow_sol_scope_current(sophia.creative_flow_sol_work,sophia.creative_flow_resources)','ec9c5594a4bd167120cf83a677d1c5be',false),
      ('sophia.creative_flow_sol_work_enroll()','85d0d7232cd8cdac46c1e785e96ab0b7',false),
      ('sophia.creative_flow_stage_payer()','db5b8940e34583e4c99110d10170d74f',false),
      ('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)','341bbdcd5b45bcae615d2acc4dbc2269',false),
      ('sophia.start_qualified_work_research(uuid,uuid,text,text)','b051a887232bc02ae2fe09577a7b3cf4',true)),
     sol_relations(r,columns_sha,constraints_sha) AS (VALUES
      ('creative_flow_finch_policies','f4fd6684db1db59f1956d74f17dbb669a7292fc52de23baf917f844a4a3e12ac','664e549dc4e5cf1986aa8378a0147e1677ec99f444b082115e52ec18ce83d708'),
      ('creative_flow_live_stage_grants','d5e0ace55b4c2fd3a725dba278416ee2c310ccc26220601a7e7fb05230393bab','c6bc2b8b1f04e877a1541c2a5dca184bee054c146c89af4a6b2a74ea70706461'),
      ('creative_flow_sol_work','39bb0d904164423c60bbeadd333ea6ed781c4691d5b457fed1c359133829d391','1bcc72fc4742c2ea8ba3359138ec9cd14998dda37e05c37d1cb799edc3696e58')),
     sol_indexes(r,n,h,is_unique) AS (VALUES
      ('creative_flow_sol_work','creative_flow_sol_work_pkey','a875af277b980b5920f10efe873a14bd',true),
      ('creative_flow_sol_work','creative_flow_sol_work_approval_ref_key','e62fc86e372c1cb1430e1595fdf11b66',true),
      ('creative_flow_sol_work','creative_flow_sol_work_current','a3517e3e556f26c3d387c0c9a313babf',true)),
     sol_triggers(n,r,h) AS (VALUES
      ('creative_flow_sol_finch_policy','creative_flow_finch_policies','a3facecb8b2fa3fa40e9e59639ba56fd'),
      ('creative_flow_stage_payer','creative_flow_live_payer','9c967ed6889a2c23b9b257e25000574a'),
      ('creative_flow_stage_payer','creative_flow_live_stage_grants','1fdb2945d72eff36aafb37e86735d89d'),
      ('creative_flow_sol_research_policy','creative_flow_research_meter_policies','fa4e716920680006ee925d829040f83e'),
      ('creative_flow_sol_work_enroll','creative_flow_sol_work','3cac727a44ad6e4ff18eaa8f2a7273fe'),
      ('creative_flow_sol_work_immutable','creative_flow_sol_work','6c4fb317d5867a73106adbd0a18eafc4')),
     creative_flow_defs_through_0209(f,h,api) AS (
      SELECT d.* FROM creative_flow_defs_0193 d, live_funding_profile f
       WHERE NOT f.present OR NOT EXISTS(SELECT FROM live_funding_defs n WHERE n.f=d.f)
      UNION ALL SELECT d.f,d.h,false FROM live_funding_defs d, live_funding_profile f WHERE f.present
      UNION ALL SELECT d.* FROM joined_live_defs d, joined_live_profile j, funded_research_profile r, metered_ask_profile a
       WHERE j.present AND (NOT r.present OR d.f<>'sophia.start_qualified_work_research(uuid,uuid,text,text)')
        AND (NOT a.present OR NOT EXISTS(SELECT FROM metered_ask_defs n WHERE n.f=d.f))
      UNION ALL SELECT d.* FROM metered_ask_defs d, metered_ask_profile a WHERE a.present
      UNION ALL SELECT d.* FROM joined_live_helpers d, joined_live_profile j WHERE j.present
      UNION ALL SELECT d.* FROM funded_research_defs d, funded_research_profile r, metered_research_profile m
       WHERE r.present AND d.f<>'sophia.runtime_poll(bytea,text,text,bigint,integer)'
        AND (NOT m.present OR NOT EXISTS(SELECT FROM metered_research_defs n WHERE n.f=d.f))
        AND (NOT (SELECT present FROM research_recovery_profile)
             OR NOT EXISTS(SELECT FROM research_recovery_defs n WHERE n.f=d.f))
      UNION ALL SELECT d.f,d.h,d.api FROM research_recovery_defs d, research_recovery_profile r WHERE r.present
       AND d.f<>'sophia.runtime_poll(bytea,text,text,bigint,integer)'
      UNION ALL SELECT d.* FROM metered_research_defs d, metered_research_profile m WHERE m.present
      UNION ALL SELECT d.* FROM sourced_explore_defs d, sourced_explore_profile s
       WHERE s.present AND d.f<>'sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)'
      UNION ALL SELECT d.* FROM sourced_eligibility_defs d, sourced_eligibility_profile s WHERE s.present
      UNION ALL SELECT d.f,d.h,false FROM metered_finch_defs d, metered_finch_profile f WHERE f.present
      UNION ALL SELECT d.f,d.h,false FROM ask_delivery_def d, ask_delivery_profile p WHERE p.present),
     creative_flow_defs(f,h,api) AS (
      SELECT d.* FROM creative_flow_defs_through_0209 d, sol_profile s
       WHERE NOT s.present OR NOT EXISTS(SELECT FROM sol_defs n WHERE n.f=d.f)
      UNION ALL SELECT d.* FROM sol_defs d, sol_profile s WHERE s.present
      UNION ALL SELECT d.* FROM research_delivery_defs d, research_delivery_profile r WHERE r.present
      UNION ALL SELECT d.f,d.h,d.api FROM research_sender_turn_def d, research_sender_turn_profile r WHERE r.present),
     creative_flow_relations_through_0209(r,columns_sha,constraints_sha) AS (
      SELECT d.* FROM creative_flow_relations_0193 d, live_funding_profile f
       WHERE NOT f.present OR NOT EXISTS(SELECT FROM live_funding_relations n WHERE n.r=d.r)
      UNION ALL SELECT d.* FROM live_funding_relations d, live_funding_profile f, joined_live_profile j
       WHERE f.present AND (NOT j.present OR NOT EXISTS(SELECT FROM joined_live_relations n WHERE n.r=d.r))
      UNION ALL SELECT d.* FROM joined_live_relations d, joined_live_profile j, metered_ask_profile a
       WHERE j.present AND (NOT a.present OR NOT EXISTS(SELECT FROM metered_ask_relations n WHERE n.r=d.r))
      UNION ALL SELECT d.* FROM metered_ask_relations d, metered_ask_profile a WHERE a.present
      UNION ALL SELECT d.* FROM funded_research_relations d, funded_research_profile r, metered_research_profile m
       WHERE r.present AND (NOT m.present OR NOT EXISTS(SELECT FROM metered_research_relations n WHERE n.r=d.r))
      UNION ALL SELECT d.* FROM metered_research_relations d, metered_research_profile m WHERE m.present
      UNION ALL SELECT d.* FROM sourced_explore_relations d, sourced_explore_profile s WHERE s.present
      UNION ALL SELECT d.* FROM sourced_eligibility_relations d, sourced_eligibility_profile s WHERE s.present
      UNION ALL SELECT d.* FROM metered_finch_relations d, metered_finch_profile f WHERE f.present),
     creative_flow_relations(r,columns_sha,constraints_sha) AS (
      SELECT d.* FROM creative_flow_relations_through_0209 d, sol_profile s
       WHERE NOT s.present OR NOT EXISTS(SELECT FROM sol_relations n WHERE n.r=d.r)
      UNION ALL SELECT d.* FROM sol_relations d, sol_profile s WHERE s.present
      UNION ALL SELECT d.* FROM research_delivery_relations d, research_delivery_profile r WHERE r.present),
     creative_flow_indexes(r,n,h,is_unique) AS (
      SELECT * FROM creative_flow_indexes_0193
      UNION ALL SELECT d.* FROM live_funding_indexes d, live_funding_profile f WHERE f.present
      UNION ALL SELECT d.* FROM joined_live_indexes d, joined_live_profile j WHERE j.present
      UNION ALL SELECT d.* FROM funded_research_indexes d, funded_research_profile r WHERE r.present
      UNION ALL SELECT d.* FROM metered_research_indexes d, metered_research_profile m WHERE m.present
      UNION ALL SELECT d.* FROM sourced_explore_indexes d, sourced_explore_profile s WHERE s.present
      UNION ALL SELECT d.* FROM sourced_eligibility_indexes d, sourced_eligibility_profile s WHERE s.present
      UNION ALL SELECT d.* FROM metered_finch_indexes d, metered_finch_profile f WHERE f.present
      UNION ALL SELECT d.* FROM sol_indexes d, sol_profile s WHERE s.present
      UNION ALL SELECT d.* FROM research_delivery_indexes d, research_delivery_profile r WHERE r.present),
     creative_flow_triggers(n,r,h) AS (
      SELECT * FROM creative_flow_triggers_0193
      UNION ALL SELECT d.* FROM live_funding_triggers d, live_funding_profile f WHERE f.present
      UNION ALL SELECT d.* FROM joined_live_triggers d, joined_live_profile j WHERE j.present
      UNION ALL SELECT d.* FROM funded_research_triggers d, funded_research_profile r, metered_research_profile m
       WHERE r.present AND (NOT m.present OR NOT EXISTS(SELECT FROM metered_research_triggers n WHERE n.n=d.n AND n.r=d.r))
      UNION ALL SELECT d.* FROM metered_research_triggers d, metered_research_profile m WHERE m.present
      UNION ALL SELECT d.* FROM sourced_explore_triggers d, sourced_explore_profile s WHERE s.present
      UNION ALL SELECT d.* FROM sourced_eligibility_triggers d, sourced_eligibility_profile s WHERE s.present
      UNION ALL SELECT d.* FROM metered_finch_triggers d, metered_finch_profile f WHERE f.present
      UNION ALL SELECT d.* FROM sol_triggers d, sol_profile s WHERE s.present),
     creative_flow_catalog AS (
      SELECT ((SELECT present FROM live_funding_profile) OR (SELECT present FROM research_delivery_profile)
       OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname='sophia' AND starts_with(c.relname,'creative_flow_'))
       OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sophia'
                  AND (position('creative_flow' IN p.proname)>0 OR p.proname IN ('prepare_knowledge_only_work','start_qualified_work_research')))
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
          k.condeferred,CASE WHEN c.relname='creative_flow_finch_policies'
            AND k.conname='creative_flow_finch_policies_expires_at_check'
          THEN replace(pg_get_constraintdef(k.oid),
            format('%L::timestamp with time zone',TIMESTAMPTZ '2027-01-10 00:00:00+00'),
            '''2027-01-10 00:00:00+00''::timestamp with time zone')
          WHEN c.relname='creative_flow_sol_work' AND k.conname='creative_flow_sol_work_expires_at_check'
          THEN replace(pg_get_constraintdef(k.oid),
            format('%L::timestamp with time zone',TIMESTAMPTZ '2027-01-09 23:00:00+00'),
            '''2027-01-09 23:00:00+00''::timestamp with time zone')
          ELSE pg_get_constraintdef(k.oid) END) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
        FROM pg_constraint k WHERE k.conrelid=c.oid) AS actual_constraints
      FROM (SELECT d.*,NULL::text[] AS read_roles,NULL::text AS policies_sha
             FROM creative_flow_relations d, creative_flow_catalog cf WHERE cf.present
            UNION ALL SELECT d.* FROM funded_research_shared_storage d, funded_research_profile r WHERE r.present) d
      LEFT JOIN pg_class c ON c.oid=to_regclass('sophia.'||d.r)),
     creative_flow_installed_triggers(n,r,h) AS (
      SELECT g.tgname::text,c.relname::text,
        CASE WHEN g.tgenabled='O' THEN md5(pg_get_triggerdef(g.oid)) END
      FROM creative_flow_catalog cf CROSS JOIN pg_trigger g
      JOIN pg_class c ON c.oid=g.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
      WHERE cf.present AND NOT g.tgisinternal AND ns.nspname='sophia'
        AND (starts_with(c.relname,'creative_flow_') OR starts_with(g.tgname,'creative_flow_')
          OR c.relname IN ('conversation_dispatch_provenance','conversation_replies','conversation_reservations')
          OR (c.relname='api_connections' AND (SELECT present FROM live_funding_profile))
          OR (c.relname='source_objects' AND (SELECT present FROM joined_live_profile))
          OR (c.relname IN ('jobs','research_reservations','runtime_commands')
              AND (SELECT present FROM funded_research_profile))
          OR ((SELECT present FROM sourced_explore_profile)
              AND EXISTS(SELECT FROM sourced_explore_relations s WHERE s.r=c.relname))
          OR ((SELECT present FROM sourced_eligibility_profile)
              AND EXISTS(SELECT FROM sourced_eligibility_relations s WHERE s.r=c.relname)))),
     fn_defs(f,h) AS (
      SELECT f,h FROM shared_defs
      UNION ALL SELECT f,CASE WHEN v.a96 THEN d.a96 WHEN v.a80 THEN d.a80 ELSE d.legacy END FROM compiler_defs d CROSS JOIN compiler v
      UNION ALL SELECT f,h FROM scoped_defs d CROSS JOIN compiler v WHERE (v.a80 OR v.a96) AND (NOT d.requires_a79 OR v.a79)
      UNION ALL SELECT d.f,CASE WHEN cf.present AND e.f IS NOT NULL THEN e.h
       WHEN r.present AND d.f='sophia.runtime_poll(bytea,text,text,bigint,integer)'
        THEN CASE WHEN (SELECT present FROM research_recovery_profile)
             THEN (SELECT n.h FROM research_recovery_defs n WHERE n.f=d.f)
             ELSE (SELECT n.h FROM funded_research_defs n WHERE n.f=d.f) END
       WHEN v.a103 AND d.f='sophia.interactive_work_packet(uuid,uuid)' THEN p.packet_sha
       WHEN q.reviewed AND d.f IN ('sophia.managed_explore_verified_package(sophia.managed_explore_versions,uuid)',
        'sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)')
        THEN (SELECT i.h FROM precision_profile_defs i WHERE i.f=d.f) ELSE d.h END
       FROM interactive_defs d LEFT JOIN creative_flow_execution e ON e.f=d.f
       CROSS JOIN creative_flow_catalog cf CROSS JOIN compiler v CROSS JOIN a103_projection p
       CROSS JOIN precision_catalog q CROSS JOIN funded_research_profile r WHERE v.a96
      UNION ALL SELECT d.f,d.h FROM creative_flow_defs d, creative_flow_catalog cf WHERE cf.present
      UNION ALL SELECT 'sophia.mark_managed_explore_preview_served(text)','1f00b112118a172050ad801aefb2f94e'
       FROM metered_finch_profile WHERE present),
     -- Exact grantees, grantors and options for the entire reviewed callable chain, not only the assembler's
     -- negative allowlist. Extra API/PUBLIC/peer grants on a SECURITY DEFINER entry point are authority too;
     -- missing required grants must hold instead of making a negative scan silently empty (automatic review).
     -- A target-local privilege for a named login requires the exact 0205 or 0206 enrollment.
     -- Bare, unprivileged logins may be preprovisioned.
     private_enrollment_names(scope,login) AS (VALUES
      ('viewer',   'sophia_creative_flow_viewer'),
      ('ask',      'sophia_creative_flow_ask_sender'),
      ('research', 'sophia_creative_flow_research_sender'),
      ('finch',    'sophia_creative_flow_finch_sender')),
     private_enrollment_defs_through_0205(scope,f,sha) AS (VALUES
      ('viewer', 'sophia.resolve_managed_explore_preview(text)', '7c59119c74a422fe296e21f5fc20257bcc65c8b672ced2b9f174156483e5c893'),
      ('viewer', 'sophia.mark_managed_explore_preview_served(text)', '140ed66c1e050a8fc9324f6d5e7a384c8af37296d0e93b685a7268c17167fec8'),
      ('ask', 'sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)', '54a8887bd2ef47b73916ac611112e42eb3569c31f206a9ed16ece8b9f08e3404'),
      ('ask', 'sophia.claim_creative_flow_live_ask(uuid,uuid,text)', '4c541a3a810d2f3d45e5a32a48f8c455a8d19116d92c879c7686e9acd01cb8ba'),
      ('ask', 'sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)', 'e9af2e502790d771c208caf545e0d46b1857f44af6453a1601dfb93ccf09491c'),
      ('ask', 'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)', 'a5c62b16cd55d4794b0d95ee8ce6d6080d59db6be2416fc2c4a2b39d03e5a0c3'),
      ('research', 'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)', '8d7bfdf96b2bd7a299eafd769cfea43e0dcbfea6bb933103633e4da4bb63e5ee'),
      ('research', 'sophia.record_creative_flow_research_metered_response(uuid,jsonb)', 'ae2846d1c20442d9c14b201dccfbe38187810d7f0bf7a13297cf740dd2a819ff'),
      ('finch', 'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)', '6ed4356ad329a7a2913ea56ef4900c2f18139000a822b60deec47d47ee2f59a3'),
      ('finch', 'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)', '57a66ed713520f7c4974e7578fa970cf394dda9e8cceef6171a98b95a7d1aaae'),
      ('finch', 'sophia.record_creative_flow_finch_outcome(uuid,jsonb)', 'c118f5be2fab210ccbbc01c4824fa51c4421d7c97a3892c691b9415807f82938')),
     private_enrollment_defs(scope,f,sha) AS (
      SELECT * FROM private_enrollment_defs_through_0205
      UNION ALL SELECT 'ask',d.f,d.sha FROM ask_delivery_def d, ask_delivery_profile p WHERE p.present
      UNION ALL SELECT 'research',d.f,d.sha FROM research_sender_turn_def d, research_sender_turn_profile p WHERE p.present),
     private_enrollment_roles AS (
      SELECT e.scope,e.login,r.* FROM private_enrollment_names e LEFT JOIN pg_roles r ON r.rolname=e.login),
     private_enrollment_objects AS (
      SELECT d.*,r.oid AS login_oid,p.oid AS routine_oid,n.nspowner,
       CASE WHEN p.prokind='f' THEN p.prosecdef AND p.proowner=n.nspowner AND pg_get_userbyid(p.proowner)='postgres'
        AND p.proconfig=CASE WHEN d.scope='ask' THEN ARRAY['search_path=pg_catalog, sophia, pg_temp']
                             ELSE ARRAY['search_path=pg_catalog, sophia'] END
        AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=d.sha END AS definition_ok,
       EXISTS(SELECT FROM aclexplode(p.proacl) x WHERE x.grantee=r.oid
        AND x.grantor=n.nspowner AND x.privilege_type='EXECUTE' AND NOT x.is_grantable) AS granted
      FROM private_enrollment_defs d JOIN private_enrollment_roles r USING(scope)
      LEFT JOIN pg_namespace n ON n.nspname='sophia' LEFT JOIN pg_proc p ON p.oid=to_regprocedure(d.f)),
     private_enrollment_dependencies AS (
      SELECT d.* FROM pg_shdepend d JOIN private_enrollment_roles r ON d.refobjid=r.oid
      WHERE d.refclassid='pg_authid'::regclass),
     private_enrollment_scope AS (
      SELECT oid FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema'),
     private_enrollment_ok AS (
      SELECT r.scope,r.login,r.oid FROM private_enrollment_roles r CROSS JOIN t
      JOIN pg_namespace n ON n.nspname='sophia'
      WHERE r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
       AND r.rolconnlimit<>0 AND (r.rolvaliduntil IS NULL OR r.rolvaliduntil>clock_timestamp())
       -- No direct edge also excludes inherited PG17 pg_maintain and other transitive authority.
       -- BEGIN PRIVATE_FINCH_MEMBERSHIP_SQL
       AND (
         WITH target AS (
           SELECT d.oid,d.datdba
           FROM pg_catalog.pg_database d WHERE d.datname=pg_catalog.current_database()
         ), private_roles AS (
           SELECT q.*,pg_catalog.shobj_description(q.oid,'pg_authid') AS marker
           FROM pg_catalog.pg_roles q WHERE q.rolname IN (
             'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
             'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')
         ), previous_expected(login,signature) AS (VALUES
           ('sophia_creative_flow_ask_sender','sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)'),
           ('sophia_creative_flow_ask_sender','sophia.claim_creative_flow_live_ask(uuid,uuid,text)'),
           ('sophia_creative_flow_ask_sender','sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)'),
           ('sophia_creative_flow_ask_sender','sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)'),
           ('sophia_creative_flow_ask_sender','sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)'),
           ('sophia_creative_flow_finch_sender','sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'),
           ('sophia_creative_flow_finch_sender','sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'),
           ('sophia_creative_flow_finch_sender','sophia.record_creative_flow_finch_outcome(uuid,jsonb)'),
           ('sophia_creative_flow_research_sender','sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'),
           ('sophia_creative_flow_research_sender','sophia.record_creative_flow_research_metered_response(uuid,jsonb)'),
           ('sophia_creative_flow_viewer','sophia.resolve_managed_explore_preview(text)'),
           ('sophia_creative_flow_viewer','sophia.mark_managed_explore_preview_served(text)')
         ), expected(login,signature,sha) AS (
           SELECT login,signature,NULL::text FROM previous_expected
           UNION ALL SELECT 'sophia_creative_flow_research_sender','sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)',
             'b9c06cb3e59c148b0ae3f9ebd3edfaf6ad01a6c2e1189bd20dd5a98333901146'
           WHERE EXISTS (
         SELECT FROM pg_catalog.pg_proc p WHERE p.pronamespace=pg_catalog.to_regnamespace('sophia')
           AND (p.proname='check_creative_flow_research_sender_turn'
         OR pg_catalog.md5(p.prosrc)='5544b55786448d8c2600b23cf6bc6252')
       )
         ), edges AS (
           SELECT q.oid AS login_oid,q.rolname,m.*
           FROM private_roles q JOIN pg_catalog.pg_auth_members m ON q.oid IN(m.member,m.roleid)
         )
         SELECT CASE WHEN NOT EXISTS (
           SELECT FROM private_roles q WHERE q.marker LIKE 'sophia:creative-flow-managed-owner:%'
         ) THEN
           NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE r.oid IN(m.member,m.roleid))
         ELSE pg_catalog.current_setting('server_version_num')='170006'
           AND EXISTS (SELECT FROM private_roles q WHERE q.oid=r.oid)
           AND EXISTS (SELECT FROM pg_catalog.pg_roles q JOIN pg_catalog.pg_namespace n ON n.nspowner=q.oid
             WHERE n.nspname='sophia' AND q.oid=target.datdba AND q.rolname='postgres' AND NOT q.rolsuper AND q.rolcreaterole)
           AND EXISTS (SELECT FROM pg_catalog.pg_roles q WHERE q.oid=10 AND q.rolname='supabase_admin' AND q.rolsuper)
           AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.roleid=target.datdba)
           AND (SELECT count(*) FROM private_roles)=4
           AND (SELECT count(*) FROM edges)=4 AND (SELECT count(DISTINCT login_oid) FROM edges)=4
           AND NOT EXISTS (SELECT FROM edges e WHERE
             (e.roleid=e.login_oid AND e.member=target.datdba AND e.grantor=10
              AND e.admin_option AND NOT e.inherit_option AND NOT e.set_option) IS DISTINCT FROM TRUE)
           AND NOT EXISTS (SELECT FROM edges e JOIN private_roles q ON q.oid=e.login_oid WHERE q.marker IS DISTINCT FROM
             'sophia:creative-flow-managed-owner:v1 db='||target.oid||' owner='||target.datdba||
             ' role='||q.oid||' edge='||e.oid)
           AND NOT EXISTS (
             SELECT FROM private_roles q WHERE NOT q.rolcanlogin OR q.rolinherit OR q.rolconnlimit=0
               OR q.rolvaliduntil<=pg_catalog.clock_timestamp()
               OR q.rolsuper OR q.rolcreatedb OR q.rolcreaterole OR q.rolreplication OR q.rolbypassrls
               OR NOT pg_catalog.has_database_privilege(q.oid,target.oid,'CONNECT')
               OR pg_catalog.has_database_privilege(q.oid,target.oid,'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
               OR EXISTS (SELECT FROM pg_catalog.pg_shdepend d WHERE d.refclassid='pg_catalog.pg_authid'::regclass
                 AND d.refobjid=q.oid AND d.deptype='o')
               OR EXISTS (SELECT FROM pg_catalog.pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) c(setting)
                 WHERE s.setdatabase IN (0,target.oid) AND s.setrole IN (0,q.oid)
                   AND c.setting ~ '^(sophia[.]actor_id|role|session_authorization|session_replication_role)=')
               OR NOT EXISTS (SELECT FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a
                 WHERE n.nspname='sophia' AND a.grantee=q.oid AND a.grantor=target.datdba
                   AND a.privilege_type='USAGE' AND NOT a.is_grantable)
               OR EXISTS (SELECT FROM pg_catalog.pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
                 AND pg_catalog.has_schema_privilege(q.oid,n.oid,'CREATE, USAGE WITH GRANT OPTION'))
               OR EXISTS (SELECT FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND CASE
                   WHEN c.relkind='S' THEN pg_catalog.has_sequence_privilege(q.oid,c.oid,'USAGE,SELECT,UPDATE')
                   WHEN c.relkind IN ('r','p','v','m','f') THEN
                     pg_catalog.has_table_privilege(q.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
                     OR pg_catalog.has_any_column_privilege(q.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
                   ELSE false END AND NOT (
         pg_catalog.current_setting('server_version_num')='170006'
         AND c.relkind='v' AND c.relname IN ('pg_stat_statements','pg_stat_statements_info')
         AND EXISTS (
           SELECT FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_extension e ON e.extnamespace=n.oid
           JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
           WHERE n.oid=c.relnamespace AND n.nspname='extensions'
             AND e.extname='pg_stat_statements' AND e.extversion='1.11'
             AND c.relowner=d.datdba AND n.nspowner=d.datdba AND e.extowner=d.datdba
             AND (SELECT count(*) FROM pg_catalog.pg_depend x
               WHERE x.classid='pg_catalog.pg_class'::regclass AND x.objid=c.oid AND x.deptype='e')=1
             AND EXISTS (SELECT FROM pg_catalog.pg_depend x
               WHERE x.classid='pg_catalog.pg_class'::regclass AND x.objid=c.oid AND x.objsubid=0
                 AND x.refclassid='pg_catalog.pg_extension'::regclass AND x.refobjid=e.oid
                 AND x.refobjsubid=0 AND x.deptype='e')
             AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(n.nspacl) x
               WHERE x.grantee=0 AND x.privilege_type IN ('CREATE','USAGE'))
             AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles q WHERE q.rolname IN (
                 'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
                 'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')
               AND (pg_catalog.shobj_description(q.oid,'pg_authid') LIKE 'sophia:creative-flow-managed-owner:%'
                 AND NOT pg_catalog.has_schema_privilege(q.oid,n.oid,'USAGE,CREATE')) IS DISTINCT FROM TRUE)
         )
         AND EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) x
           WHERE x.grantee=0 AND x.grantor=c.relowner AND x.privilege_type='SELECT' AND NOT x.is_grantable)
         AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) x WHERE
           (x.grantee=0 AND (x.grantor<>c.relowner OR x.privilege_type<>'SELECT' OR x.is_grantable))
           OR x.grantee IN (SELECT q.oid FROM pg_catalog.pg_roles q WHERE q.rolname IN (
             'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
             'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')))
         AND NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
       ))
               OR EXISTS (SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
                 WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
                   AND pg_catalog.has_schema_privilege(q.oid,n.oid,'USAGE') AND pg_catalog.has_function_privilege(q.oid,p.oid,'EXECUTE')
                   AND NOT EXISTS (SELECT FROM expected f WHERE f.login=q.rolname AND pg_catalog.to_regprocedure(f.signature)=p.oid))
           )
           AND NOT EXISTS (
             SELECT FROM expected f JOIN private_roles q ON q.rolname=f.login
             WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_proc p CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) a
               WHERE p.oid=pg_catalog.to_regprocedure(f.signature) AND p.prosecdef AND p.proowner=target.datdba
                 AND (f.sha IS NULL OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
                   pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')=f.sha)
                 AND a.grantee=q.oid AND a.grantor=target.datdba AND a.privilege_type='EXECUTE' AND NOT a.is_grantable
                 AND NOT pg_catalog.has_function_privilege(q.oid,p.oid,'EXECUTE WITH GRANT OPTION')
                 AND (f.login<>'sophia_creative_flow_viewer' OR EXISTS (
                   SELECT FROM pg_catalog.aclexplode(p.proacl) api WHERE api.grantee=pg_catalog.to_regrole('sophia_api')
                     AND api.grantor=target.datdba AND api.privilege_type='EXECUTE' AND NOT api.is_grantable))
                 AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(p.proacl) other
                   WHERE other.privilege_type='EXECUTE' AND other.grantee NOT IN (q.oid,p.proowner)
                     AND (f.login='sophia_creative_flow_viewer' AND other.grantee=pg_catalog.to_regrole('sophia_api')
                       AND other.grantor=target.datdba AND NOT other.is_grantable) IS DISTINCT FROM TRUE))
           )
         END FROM target
       ) IS TRUE
       -- END PRIVATE_FINCH_MEMBERSHIP_SQL
       AND has_database_privilege(r.oid,t.oid,'CONNECT')
       AND NOT has_database_privilege(r.oid,t.oid,'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
       AND NOT EXISTS(SELECT FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) x
        WHERE d.oid=t.oid AND x.grantee=r.oid
         AND (x.grantor<>d.datdba OR x.privilege_type<>'CONNECT' OR x.is_grantable))
       AND NOT EXISTS(SELECT FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) c(setting)
        WHERE s.setdatabase IN(0,t.oid) AND s.setrole IN(0,r.oid)
         AND c.setting ~ '^(sophia[.]actor_id|role|session_authorization|session_replication_role)=')
       AND EXISTS(SELECT FROM aclexplode(n.nspacl) x
        WHERE x.grantee=r.oid AND x.grantor=n.nspowner AND x.privilege_type='USAGE' AND NOT x.is_grantable)
       AND NOT EXISTS(SELECT FROM aclexplode(n.nspacl) x WHERE x.grantee=0
        OR (x.grantee=r.oid AND (x.grantor<>n.nspowner OR x.privilege_type<>'USAGE' OR x.is_grantable)))
       AND NOT EXISTS(SELECT FROM private_enrollment_dependencies d WHERE d.refobjid=r.oid AND NOT (
        d.deptype='a' AND d.objsubid=0 AND (
          (d.dbid=0 AND d.classid='pg_database'::regclass AND d.objid=t.oid)
          OR (d.dbid=t.oid AND (
             (d.classid='pg_namespace'::regclass AND d.objid=n.oid)
             OR (d.classid='pg_proc'::regclass AND EXISTS(SELECT FROM private_enrollment_objects e
                  WHERE (e.login_oid,e.routine_oid)=(r.oid,d.objid))))))))
       AND NOT EXISTS(SELECT FROM private_enrollment_scope s
        WHERE has_schema_privilege(r.oid,s.oid,'CREATE, USAGE WITH GRANT OPTION'))
       AND NOT EXISTS(SELECT FROM pg_proc p JOIN private_enrollment_scope s ON s.oid=p.pronamespace
        WHERE has_schema_privilege(r.oid,s.oid,'USAGE') AND has_function_privilege(r.oid,p.oid,'EXECUTE')
         AND NOT EXISTS(SELECT FROM private_enrollment_objects e WHERE (e.login_oid,e.routine_oid)=(r.oid,p.oid)))
       AND NOT EXISTS(SELECT FROM pg_class c JOIN private_enrollment_scope s ON s.oid=c.relnamespace
        WHERE (EXISTS(SELECT FROM aclexplode(c.relacl) x WHERE x.grantee IN(0,r.oid))
         OR EXISTS(SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
            WHERE a.attrelid=c.oid AND x.grantee IN(0,r.oid)))
        -- BEGIN MANAGED_FINCH_EXTENSION_VIEW_SQL
        AND NOT (
          pg_catalog.current_setting('server_version_num')='170006'
          AND c.relkind='v' AND c.relname IN ('pg_stat_statements','pg_stat_statements_info')
          AND EXISTS (
            SELECT FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_extension e ON e.extnamespace=n.oid
            JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
            WHERE n.oid=c.relnamespace AND n.nspname='extensions'
              AND e.extname='pg_stat_statements' AND e.extversion='1.11'
              AND c.relowner=d.datdba AND n.nspowner=d.datdba AND e.extowner=d.datdba
              AND (SELECT count(*) FROM pg_catalog.pg_depend x
                WHERE x.classid='pg_catalog.pg_class'::regclass AND x.objid=c.oid AND x.deptype='e')=1
              AND EXISTS (SELECT FROM pg_catalog.pg_depend x
                WHERE x.classid='pg_catalog.pg_class'::regclass AND x.objid=c.oid AND x.objsubid=0
                  AND x.refclassid='pg_catalog.pg_extension'::regclass AND x.refobjid=e.oid
                  AND x.refobjsubid=0 AND x.deptype='e')
              AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(n.nspacl) x
                WHERE x.grantee=0 AND x.privilege_type IN ('CREATE','USAGE'))
              AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles q WHERE q.rolname IN (
                  'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
                  'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')
                AND (pg_catalog.shobj_description(q.oid,'pg_authid') LIKE 'sophia:creative-flow-managed-owner:%'
                  AND NOT pg_catalog.has_schema_privilege(q.oid,n.oid,'USAGE,CREATE')) IS DISTINCT FROM TRUE)
          )
          AND EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) x
            WHERE x.grantee=0 AND x.grantor=c.relowner AND x.privilege_type='SELECT' AND NOT x.is_grantable)
          AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) x WHERE
            (x.grantee=0 AND (x.grantor<>c.relowner OR x.privilege_type<>'SELECT' OR x.is_grantable))
            OR x.grantee IN (SELECT q.oid FROM pg_catalog.pg_roles q WHERE q.rolname IN (
              'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
              'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')))
          AND NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
        )
        -- END MANAGED_FINCH_EXTENSION_VIEW_SQL
       )
       AND NOT EXISTS(SELECT FROM pg_largeobject_metadata x CROSS JOIN LATERAL aclexplode(x.lomacl) d WHERE d.grantee=0)
       AND NOT current_setting('lo_compat_privileges')::boolean),
     private_enrollment AS (
      SELECT (EXISTS(SELECT FROM private_enrollment_roles r
        WHERE shobj_description(r.oid,'pg_authid') LIKE 'sophia:creative-flow-managed-owner:%')
       OR EXISTS(SELECT FROM private_enrollment_dependencies d CROSS JOIN t WHERE d.dbid=t.oid)
       OR ((SELECT present FROM metered_finch_profile) AND (
        EXISTS(SELECT FROM private_enrollment_roles r WHERE r.rolsuper OR r.rolbypassrls
         OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
         OR EXISTS(SELECT FROM pg_auth_members m WHERE r.oid IN(m.member,m.roleid)))
        OR EXISTS(SELECT FROM private_enrollment_dependencies d CROSS JOIN t
           WHERE d.dbid<>0 OR d.classid<>'pg_database'::regclass OR d.objid<>t.oid)
        OR EXISTS(SELECT FROM private_enrollment_roles r CROSS JOIN t JOIN pg_database d ON d.oid=t.oid
           CROSS JOIN LATERAL aclexplode(d.datacl) x WHERE x.grantee=r.oid
            AND (x.grantor<>d.datdba OR x.privilege_type<>'CONNECT' OR x.is_grantable))))) AS present,
       ((SELECT present FROM metered_finch_profile) AND (
         current_setting('server_version_num')::integer/10000=16
         OR (current_setting('server_version_num')='170006'
          AND EXISTS(SELECT FROM pg_database d JOIN t ON d.oid=t.oid WHERE d.datdba=to_regrole('postgres'))
          -- Built-in defaults and PUBLIC database TEMP keep their existing treatment.
          AND NOT EXISTS(SELECT FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) x
           WHERE x.grantee=0 AND (d.defaclnamespace=0
             OR d.defaclnamespace IN (SELECT oid FROM private_enrollment_scope)))))
        AND (SELECT count(*) FROM private_enrollment_ok)=4
        AND NOT EXISTS(SELECT FROM private_enrollment_objects e WHERE e.definition_ok IS DISTINCT FROM true OR NOT e.granted)) AS reviewed),
     fn_acl_expected(f,grantee,grantor,privilege_type,is_grantable) AS (
      SELECT f,'postgres'::text,'postgres'::text,'EXECUTE'::text,false FROM fn_defs
      UNION ALL SELECT 'sophia.mark_managed_explore_preview_served(text)','sophia_api','postgres','EXECUTE',false
       FROM metered_finch_profile WHERE present
      UNION ALL SELECT d.f,r.login,'postgres','EXECUTE',false
       FROM private_enrollment_defs d JOIN private_enrollment_names r USING(scope)
       CROSS JOIN private_enrollment a WHERE a.present AND a.reviewed
      UNION ALL SELECT f,'sophia_api','postgres','EXECUTE',false
       FROM interactive_defs d CROSS JOIN compiler v WHERE v.a96 AND d.api
      UNION ALL SELECT d.f,'sophia_api','postgres','EXECUTE',false
       FROM creative_flow_defs d, creative_flow_catalog cf WHERE cf.present AND d.api
      UNION ALL SELECT 'sophia.can_edit(uuid)','sophia_worker','postgres','EXECUTE',false
       FROM joined_live_profile j WHERE j.present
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
UNION ALL SELECT 'hold','semantic: private Creative Flow enrollment incomplete or changed'
 FROM private_enrollment WHERE present AND NOT reviewed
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
UNION ALL SELECT 'hold','semantic: Research delivery requires the complete Sol Work profile'
 FROM research_delivery_profile d, sol_profile s WHERE d.present AND NOT s.present
UNION ALL SELECT 'hold','semantic: Research sender turn requires the complete Research delivery profile'
 FROM research_sender_turn_profile s, research_delivery_profile d WHERE s.present AND NOT d.present
UNION ALL SELECT 'hold','semantic: Creative Flow scoped storage or authority changed: '||s.r
 FROM creative_flow_storage s
 WHERE s.oid IS NULL OR pg_get_userbyid(s.relowner) IS DISTINCT FROM 'postgres'
  OR s.relkind<>'r' OR s.relpersistence<>'p' OR NOT s.relrowsecurity OR s.relforcerowsecurity
  OR CASE WHEN s.read_roles IS NULL THEN
      coalesce(s.relacl,acldefault('r',s.relowner)) IS DISTINCT FROM acldefault('r',s.relowner)
     ELSE ARRAY(SELECT x::text FROM unnest(coalesce(s.relacl,acldefault('r',s.relowner))) x ORDER BY x::text COLLATE "C")
      IS DISTINCT FROM ARRAY(SELECT x::text FROM unnest(acldefault('r',s.relowner)||ARRAY(
        SELECT makeaclitem(to_regrole(role),s.relowner,'SELECT',false) FROM unnest(s.read_roles) AS read_role(role)
      )) x ORDER BY x::text COLLATE "C") END
  OR s.actual_columns IS DISTINCT FROM s.columns_sha OR s.actual_constraints IS DISTINCT FROM s.constraints_sha
  OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=s.oid AND a.attacl IS NOT NULL)
  OR (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,
        ARRAY(SELECT x::regrole::text FROM unnest(p.polroles) x ORDER BY x::regrole::text COLLATE "C"),
        pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname COLLATE "C")::text,'UTF8')),'hex')
      FROM pg_policy p WHERE p.polrelid=s.oid) IS DISTINCT FROM s.policies_sha
  OR EXISTS(SELECT FROM pg_constraint k WHERE k.conrelid=s.oid AND k.contype='f'
    AND (SELECT count(*) FROM pg_trigger g WHERE g.tgconstraint=k.oid AND g.tgisinternal AND g.tgenabled='O')<>4)
UNION ALL SELECT 'hold','semantic: Creative Flow index changed: '||d.r||'.'||d.n
 FROM creative_flow_catalog cf CROSS JOIN creative_flow_indexes d
 LEFT JOIN pg_index x ON x.indexrelid=to_regclass('sophia.'||d.n) AND x.indrelid=to_regclass('sophia.'||d.r)
 WHERE cf.present AND (x.indexrelid IS NULL OR NOT x.indisready OR NOT x.indisvalid OR NOT x.indislive
  OR x.indisunique IS DISTINCT FROM d.is_unique OR md5(pg_get_indexdef(x.indexrelid)) IS DISTINCT FROM d.h)
UNION ALL SELECT 'hold','semantic: unexpected Creative Flow funding index: '||c.relname||'.'||i.relname
 FROM live_funding_profile f CROSS JOIN pg_class c JOIN pg_index x ON x.indrelid=c.oid
 JOIN pg_class i ON i.oid=x.indexrelid
 WHERE f.present AND c.relnamespace='sophia'::regnamespace
  AND c.relname IN ('creative_flow_live_payer','creative_flow_live_stage_grants')
  AND NOT EXISTS(SELECT FROM live_funding_indexes d WHERE (d.r,d.n)=(c.relname,i.relname))
UNION ALL SELECT 'hold','semantic: unexpected joined Creative Flow index: '||c.relname||'.'||i.relname
 FROM (SELECT d.r FROM joined_live_relations d, joined_live_profile j WHERE j.present
       UNION ALL SELECT d.r FROM funded_research_relations d, funded_research_profile r WHERE r.present
       UNION ALL SELECT d.r FROM metered_research_relations d, metered_research_profile m
         WHERE m.present AND d.r<>'creative_flow_research_sends'
       UNION ALL SELECT d.r FROM sourced_explore_relations d, sourced_explore_profile s WHERE s.present
       UNION ALL SELECT d.r FROM sourced_eligibility_relations d, sourced_eligibility_profile s WHERE s.present
       UNION ALL SELECT d.r FROM metered_finch_relations d, metered_finch_profile f WHERE f.present
       UNION ALL SELECT 'creative_flow_sol_work' FROM sol_profile s WHERE s.present
       UNION ALL SELECT d.r FROM research_delivery_relations d, research_delivery_profile r WHERE r.present) scoped
 JOIN pg_class c ON c.oid=to_regclass('sophia.'||scoped.r)
 JOIN pg_index x ON x.indrelid=c.oid JOIN pg_class i ON i.oid=x.indexrelid
 WHERE NOT EXISTS(SELECT FROM creative_flow_indexes d WHERE (d.r,d.n)=(c.relname,i.relname))
UNION ALL SELECT 'hold','semantic: unexpected Creative Flow relation: '||c.relname
 FROM joined_live_profile j CROSS JOIN pg_class c
 WHERE j.present AND c.relnamespace=to_regnamespace('sophia') AND (starts_with(c.relname,'creative_flow_')
       OR starts_with(c.relname,'native_sourced_explore_'))
  AND c.relkind NOT IN ('i','I') AND NOT EXISTS(SELECT FROM creative_flow_relations d WHERE d.r=c.relname)
UNION ALL SELECT 'hold','semantic: Creative Flow trigger set changed: '||r||'.'||n
 FROM ((SELECT * FROM creative_flow_triggers WHERE (SELECT present FROM creative_flow_catalog)
        EXCEPT SELECT * FROM creative_flow_installed_triggers)
       UNION
       (SELECT * FROM creative_flow_installed_triggers EXCEPT SELECT * FROM creative_flow_triggers)) delta
UNION ALL SELECT 'hold','semantic: unexpected Creative Flow function: '||p.oid::regprocedure::text
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace, creative_flow_catalog cf
 WHERE cf.present AND n.nspname='sophia'
  AND (position('creative_flow' IN p.proname)>0 OR position('native_sourced_explore' IN p.proname)>0
       OR md5(p.prosrc) IN ('41dcae4a5ea5a404382b803d79e764cd','9e979d159cdf71775b90bc1544c21594','0fce77abf790f7d6cc322a76217c92e7')
       OR EXISTS(SELECT FROM metered_finch_defs d WHERE d.body_sha=md5(p.prosrc))
       OR p.oid IN (SELECT oid FROM ask_delivery_routines)
       OR p.oid IN (SELECT oid FROM research_delivery_routines)
       OR p.oid IN (SELECT oid FROM research_sender_turn_routines)
       OR (p.oid IN (SELECT oid FROM research_recovery_routines)
         AND p.oid IS DISTINCT FROM to_regprocedure('sophia.runtime_poll(bytea,text,text,bigint,integer)'))
       OR p.proname IN ('prepare_knowledge_only_work','start_qualified_work_research'))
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
