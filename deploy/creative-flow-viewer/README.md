# Creative Flow viewer function

This package serves the fixed-path Explore viewer for `https://studio.sophia-ei.com` on `https://frontend-psi-eight-75.vercel.app`. Its only public paths are `/preview/entry` for GET, HEAD and OPTIONS, `/preview/shell` for GET, and `/preview/document` for POST. A capability travels in the entry request header or document form body. The attachment and digest checks leave the served receipt untouched. The document requires verified inline HTML and a successful, current served receipt.

## Build the viewer project

Use the existing pinned Sophia dependencies and Node 24.21.0. Provide the full commit SHA containing the reviewed 01I fixed handler and a fresh destination directory. The packaging ref defaults to the current commit. In the joined tree, use its SHA for both inputs.

```sh
/absolute/path/to/node deploy/creative-flow-viewer/build.ts <01i-or-joined-sha> <fresh-directory> [<packaging-sha>]
```

The builder reads a fixed set of tracked source paths at those pins. It emits one Node function and the Vercel Build Output routing files under `<fresh-directory>/.vercel/output`. The output is the viewer project root. It contains neither an API or Studio entrypoint nor environment files. The function uses the project's existing locked dependencies bundled at build time.

## Bind and qualify

- Leave `SOPHIA_CREATIVE_FLOW_VIEWER` unset to keep the function closed. The only enabling value is `fixed-v1`. The matching signed API transport is `SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT=fixed-v1` with preview origin `https://frontend-psi-eight-75.vercel.app` and Studio origin `https://studio.sophia-ei.com`.
- Supply `SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_URL` through the viewer project's secret binding. Use a PostgreSQL connection URL without query parameters and authenticate to the database hostname via verified TLS. Use one fixed login named `sophia_creative_flow_viewer` with CONNECT, `sophia` schema USAGE, and EXECUTE on `sophia.resolve_managed_explore_preview(text)` and `sophia.mark_managed_explore_preview_served(text)`. The viewer checks the actual login, memberships, ownership, direct data access and executable application routines. It never uses an API login, member identity or byte-store binding. The production login and its effective permissions are operator prerequisites.
- Qualify the exact installed ingress and alias before enabling. Verify the raw request target and original single Host and Origin reach the function unchanged, and the platform passes the unconsumed Node body stream. Exercise the three paths and verify the site serves no other application routes. Run the signed Studio relay in a browser and verify the receipt. Confirm that hosted capacity covers concurrent function instances with one database connection per instance.
- Configure ingress, function, database and tracing logs to exclude permit headers, body content and SQL parameter values, including errors. Avoid automatic retries of document POSTs. A new user action may obtain a fresh permit after a failed open.

## Local PostgreSQL proof

Run `viewer.db.test.ts` directly with Node's test runner and `--test-concurrency=1`, confined to loopback only. Set `CF_VIEWER_TEST_BUNDLE` to the generated `index.mjs`, `SOPHIA_DISPOSABLE_DATABASE_URL` to a fresh TLS-enabled PostgreSQL 16 or 17 loopback fixture, and `CF_VIEWER_TLS_FIXTURE` to the fixture directory containing `ca.crt`, `server.crt` and `server.key`. The disposable leaf needs SANs for `127.0.0.1` and `aws-0-us-west-1.pooler.supabase.com` so the loopback bridge can exercise both TLS names. Set `NODE_EXTRA_CA_CERTS` to the fixture `ca.crt`. The test bootstraps through 0137, creates isolated inline data and applies the remaining migration files before minting permits and exercising the compiled handler. It denies broader grants, both membership directions, object-store-only content, revoked sources and unavailable permits.

## Opt-in Sophia Next session transport

`SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_TRANSPORT` defaults to `direct`. If the operator separately qualifies the fixed Sophia Next session endpoint, use `supavisor-session-v1` with the exact port-5432 session URL from the approved Sophia Next binding. The URL must use the bare `postgres` database, explicitly name port `5432`, and authenticate as `sophia_creative_flow_viewer.ikigawvpaxnvdjzzzhws` at `aws-0-us-west-1.pooler.supabase.com`. Supply only the viewer credential via the viewer project's secret injection. The build carries the tracked Supabase Root 2021 public CA and verifies its fingerprint before using the named endpoint. TLS chain and hostname checks remain enabled. The role seen by PostgreSQL must be exactly `sophia_creative_flow_viewer` for both session and current identity. The viewer requires an encrypted pooler-to-PostgreSQL session as shown by `pg_stat_ssl` and zero memberships in either direction. A separate operator qualification must establish that Supavisor verifies the upstream certificate and hostname. On the pooler route the server sets transaction-local bounds and search path before attestation so it can safely refuse without depending on forwarded startup options. Unknown transport values and incompatible bindings keep the viewer closed.

The local TLS bridge in `session-pooler.fixture.ts` exercises the documented username split against a disposable PostgreSQL backend. It never connects to Supabase. Provider routing, certificate chain, backend policy, logs and permissions still require separate operator proof before enabling the mode. Reuse the fixed viewer and Studio origins from this document.
