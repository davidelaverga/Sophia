# CF-T19 local Finch catalog qualification

The starting commit is `dfcec9c5cee42732eedff3874071a67b71befb22` with tree `fe53a19c911fc66791b513186c11e8dc94cc2cab`. This slice covers the local API database guard on disposable PostgreSQL. Production remains on hold.

The guard pairs each full seven-section fingerprint with the server version reported in the same SQL statement. PostgreSQL 16 retains its existing fingerprints. PostgreSQL 17 accepts exactly `170006` with measured catalogs at 0193 and 0200 through 0205. All supported local Finch modes use the same pairs. The local scope, mode restrictions and restricted-login opt-in still apply.

Independent PG16.16 and PG17.6 measurements found one additional owner-to-owner `MAINTAIN` entry per scoped relation, without grant option. Routines, columns, constraints, indexes, policies and triggers matched across both engines. The relation hash includes the complete exploded ACL. The API guard rejects direct and transitive `pg_maintain` membership. Private restricted logins continue to require zero role memberships, which also excludes inherited maintenance authority. The PG17 regression runs the stock API, checks its effective table privilege and expects readiness to hold during direct table grants, direct and transitive built-in role grants, and catalog drift.

The independent source-pin measurements are in `.runtime/finch-dec19/db/pg16-catalog.json`, `pg17-catalog.json` and `acl-proof.txt`. They qualify the measured disposable fixture catalogs. A managed database or a different PostgreSQL 17 server version requires its own qualification.

## Reproduce locally

Run the same suite against separate fresh loopback PG16.16 and PG17.6 clusters with the pinned offline Node and workspace dependencies. Set `SOPHIA_DISPOSABLE_DATABASE_URL` to the current disposable cluster and stop and remove it after the run. The added PG17.6 regression skips on PG16.

```sh
node --test --test-timeout=240000 apps/api/src/local-creative-flow.db.test.ts
node --test apps/api/src/local-creative-flow.test.ts
```

In the author sandbox, the first PG17.6 `initdb` attempt failed at `shmget` with `Operation not permitted`. Database tests therefore require the independent disposable runner. The author verified the candidate's full fingerprints against both baseline captures and exercised the local configuration tests and static checks.
