# CF-A19 private enrollment checks

The starting commit is `82977120453ad3b035df2efed51cbd67090d92a6` with tree `b8338ed9a87737af6df37fc09e1483f6d0c5f4b6`. The two operator queries remain read-only. This change qualifies the complete 0205 footprint for private enrollment on exact PostgreSQL 17.6 `170006` and preserves PostgreSQL 16 qualification.

On exact 17.6, the precision check expects the complete owner-only `{postgres=arwdDxtm/postgres}` entry, including the owner's plain `MAINTAIN`. The same ACL applies across the otherwise reviewed precision profiles, including 0203 and 0204. All existing catalog pins and partial-install holds still apply. Private enrollment still requires the complete 0205 profile. The 17.6 enrollment also requires the target database owner to be `postgres` and holds on explicit PUBLIC default ACL grants with global or application-schema scope. The four logins must have no direct role edges, which also prevents inherited or SET access through `pg_maintain`. Existing built-in defaults and S3's effective `TEMPORARY` check retain their behavior.

## Permission proposal for separate approval

After an independent exact-source and installer rehearsal, review the delta for four individually bound logins. The maximum schema grant is one owner-issued, non-grantable `USAGE` on `sophia` per login. Routine grants are owner-issued, non-grantable `EXECUTE` on the following reviewed signatures.

| Login                                  | Routines in `sophia`                                                                                                                                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sophia_creative_flow_viewer`          | `resolve_managed_explore_preview(text)`, `mark_managed_explore_preview_served(text)`                                                                                                                                                          |
| `sophia_creative_flow_ask_sender`      | `read_creative_flow_live_ask_authorization(uuid,uuid,text)`, `claim_creative_flow_live_ask(uuid,uuid,text)`, `authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)`, `record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)` |
| `sophia_creative_flow_research_sender` | `claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)`, `record_creative_flow_research_metered_response(uuid,jsonb)`                                                                                                        |
| `sophia_creative_flow_finch_sender`    | `claim_creative_flow_finch_send(bytea,text,text,jsonb)`, `authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)`, `record_creative_flow_finch_outcome(uuid,jsonb)`                                                                   |

The CF-M19 snapshot observed plain PUBLIC CONNECT. Confirm it still supplies effective CONNECT to all four logins and add zero direct CONNECT grants. If effective CONNECT is absent, hold the proposal for separate review. Role provisioning and membership repair also require separate review. Preserve existing viewer API execution. Record exact owner, grantor, login and function identities, options, expiry, prior ACLs and the transaction outcome. A rollback restores only the verified prior entries. Production and managed actions remain on hold.

## Local verification

Run the test below on fresh disposable loopback PG16.16 and PG17.6 clusters with Node 24.21.0 and cached dependencies. The fixture rolls back the private grants and its S3 TEMP probe.

```sh
node --test --test-timeout=240000 --test-name-pattern='both operator .*0205' \
  packages/persistence/src/conversation-fixed-assembly.db.test.ts
```

Separately run both complete operator statements with `search_path=pg_catalog` against their own fixed and S3 topologies. Require zero holds before and after exact enrollment. For S3, retain a control with effective PUBLIC TEMP to verify that it still holds. Use only a disposable cluster for the contrasting TEMP case. The stock regression uses the owned-cluster bootstrap pattern to provision its S3 fixture login. The trusted installer admission routine requires a non-superuser owner and has a separate fixture. The first author runtime attempt was blocked by the local sandbox at the loopback bind.
