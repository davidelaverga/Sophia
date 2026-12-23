# CF-R43 managed private logins for PostgreSQL 17.6

The two operator checks and five service catalog gates normally require zero membership edges on their dedicated private logins. The managed profile is an explicit opt-in for PostgreSQL `170006` only. It moves the administrative trust boundary to include the non-superuser `postgres` that owns this database and the `sophia` schema. The separate signed local-only gate keeps its zero-membership rule.

A managed login must have one membership edge, for that private role granted to the reviewed owner by bootstrap superuser `supabase_admin` (OID 10). The edge has ADMIN and neither SET nor INHERIT. No other edge can touch a private role. No role may be a member of the owner role. All four roles must match, even when a caller uses just one.

The opt-in is four exact role comments of the form:

```text
sophia:creative-flow-managed-owner:v1 db=<database OID> owner=<postgres role OID> role=<marked role OID> edge=<membership OID>
```

The owner needs CREATEROLE and the direct ADMIN edge to comment on a non-superuser role. The bootstrap superuser remains trusted by PostgreSQL. Admin authority can change role authentication or delegate authority, so the profile requires an explicit decision to trust the owner. The comment binds the existing edge and role by OID. This code issues no comments. An unrelated database comment is never used. Use dedicated private roles with no existing comments in the managed design. A reserved-prefix marker on any named role requires four exact markers in this database, so incomplete and stale enrollment holds.

The gates preserve all existing catalog and definition checks, including the S3 TEMP hold. The managed predicate checks the 5/3/2/2 private routine set and retains the two separately scoped stock API preview EXECUTEs. It grants no privileges and adds no schema objects. Run both SQL checks as documented in their headers against the exact migrated catalog, then run each service's qualification under its actual restricted login where applicable. Independent verification should separately confirm owner proxy absence, direct login scope, data-access denial, unmarked and partial enrollment refusal and restoration of the zero-edge default. Hosted admission, operator credentials, the viewer's live transport and any model dispatch require their own qualification.


## Managed PostgreSQL extension views

The managed profile recognizes the owner-issued, nondelegable PUBLIC SELECT ACL on `extensions.pg_stat_statements` and `extensions.pg_stat_statements_info` from the exact `pg_stat_statements` 1.11 extension. The current database owner must also own the schema, extension and both views. The catalog must show the exact extension membership for each qualifying view. PUBLIC and every private Finch login must lack schema USAGE and CREATE. No private login can have a direct view ACL, and any column ACL or other PUBLIC view privilege holds. This is a read-only catalog qualification. The strict profile keeps its original rules.
