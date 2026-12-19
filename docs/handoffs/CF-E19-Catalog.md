# CF-E19 · Ask delivery catalog

Davide owns the release. The signed-in Codex worker performed the catalog assignment on `private/finch-exec-catalog-dec19` from `0075aff9822129f1784b469b1f3f9795caaf89ed`, tree `a0b1fa0ffcd36363783e584562225af2e83ed0c8`. The native session ID was unavailable.

## Outcome

Local Finch startup and both operator activation checks recognize the exact 0206 Ask delivery resolver over the existing 0205 catalog. A bare catalog keeps the resolver owner-only. Enrolled Ask requires all five signature-specific, owner-issued EXECUTEs without grant option on the dedicated Ask login. The 0205 catalog keeps its existing four-routine profile. Viewer, Research and Finch role checks retain their existing authority, and the S3 TEMP hold still applies.

The guards refuse mixed installation, definition and owner drift, unexpected overloads and widened routine ACLs. The API continues to allow restricted private grants only for the existing signed local profile. No migration or operator grant is included in this catalog change.

## Exact dependency

- Copy only the separately authored migration `0206_creative_flow_ask_delivery.sql` at SHA-256 `57bdf363c298516b736d007e580b9d1b8682125ab3d93d7b2003bcdff462bc4c` into a disposable test checkout, or run the tests on the integrated candidate.
- The pinned `pg_get_functiondef` SHA-256 for `sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)` is `7fe9050c82c1513d89d735278e7b7b584e3964a6b40dd6d5b2fdd0a549de1722`. The definition is SECURITY DEFINER with fixed `search_path=pg_catalog, sophia, pg_temp`. Both operator checks bind the owner and exact ACL. API readiness pins the full catalog, including the resolver definition, ownership and ACL.
- Confirm the migration receipt and resolver on an intended 0206 installation. Complete absence of this additive routine leaves the observable catalog at 0205. The existing 0205 profile cannot resolve queued Ask via this routine.

## Checks

Use the repository's existing disposable PostgreSQL harness or an owned loopback PostgreSQL 16.16 or 17.6 cluster with `SOPHIA_DISPOSABLE_DATABASE_URL` set and Node 24.21.0.

```sh
node --test --test-concurrency=1 --test-name-pattern='0193|020[0-6]' \
  apps/api/src/local-creative-flow-catalog.db.test.ts \
  packages/persistence/src/conversation-fixed-assembly.db.test.ts
```

The focused run passed 16/16 on each engine. Prettier, type-aware lint, and API and persistence type checks passed.

The catalog fixtures install the real migration and inspect the actual PostgreSQL ACLs. Mutations check refusal and restoration. The separate Ask worker owns the signed delivery and sender evidence. CF-R19's operator binding, hosted installer and funding qualification remain outside this slice.
