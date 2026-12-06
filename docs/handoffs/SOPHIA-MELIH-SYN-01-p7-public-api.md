# SOPHIA-MELIH-SYN-01 public GitHub Work pilot

The isolated launcher composes the regular addressed Work Send, history and citation reopen handlers with a synthetic actor, disposable PostgreSQL and ordinary Studio. The public mode has a distinct anonymous HTTPS receipt. The modes selected without this flag keep their existing synthetic or loopback transports.

## Launch and prove the binding

From the exact clean integration checkout, use Node 24.21.0, pnpm 11.7.0 and set `SOPHIA_DISPOSABLE_DATABASE_URL` to an operator-owned disposable local PostgreSQL 16 `postgres` database. Run the authorized smoke only under the coordinator's sequencing. The following launch creates the isolated project and makes no Contents request before an authorized Work action.

```sh
pnpm install --frozen-lockfile
p7_session_dir="$(mktemp -d /private/tmp/sophia-p7-public.XXXXXX)"
node apps/api/scripts/synthetic-work-served.ts \
  --session "$p7_session_dir/session.json" \
  --github-contents-public-audit "$p7_session_dir/contents-audit" \
  --studio-port 5298 --api-port 5299
```

The same command can run under the coordinator's disposable PostgreSQL wrapper.

```sh
python3 /private/tmp/sophia-pr604.zTjhIi/local-db-run.py p7-public-approved \
  node apps/api/scripts/synthetic-work-served.ts \
  --session "$p7_session_dir/session.json" \
  --github-contents-public-audit "$p7_session_dir/contents-audit" \
  --studio-port 5298 --api-port 5299
```

Before sending, run the binding check in a second shell and keep its redacted JSON. It queries the migrated disposable database and verifies the exact audit binding.

```sh
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" binding
```

Require the intended API SHA and matching Studio build, environment `disposable-local`, project title `SOPHIA-MELIH-SYN-01`, the generated project UUID and open Work conversation UUID, synthetic actor UUID with editor role, current Work grant `local-public-github-contents-work`, connection name `Sophia public source (anonymous HTTPS P7)` and UUID, and provider `github_contents_public_https_v1`. Require repository `1386374983`, resolved commit `6e06ddd870221dc0360d807a664ad8193578eb2a`, path `apps/studio/src/api/conversation.ts`, lines 28–34, and blob `5002090855b58bd0212c14b846b7f8a8b743e148`. The bound actor in Studio is **Synthetic Member**, the conversation is **Synthetic report delivery**, and the existing synthetic Knowledge passage starts with “two days.” The private session contains synthetic authentication and database details. Share the binding and audit receipts only.

## Two attempted request slots

- Send the selected Knowledge question once and inspect the saved answer. The source receipt uses `github_contents_public_https_v1` with `connectionId`, `blobSha`, `httpStatus` and the real UTC `fetchedAt`. The answer describes Studio's rendition request and keeps the original fixed synthetic Knowledge passage.
- Open the answer's citation once. The existing excerpt endpoint checks current access, makes a fresh request and returns seven pinned lines with the original retrieval receipt. Reload and replay read the saved answer without making a provider request.
- The two named slots are reserved to disk before network I/O and each can be attempted once. They remain consumed on redirects, provider errors, timeouts, missing outcomes and API rollbacks. Reopening requires a verified retrieval matching the stored receipt. The launcher refuses an existing audit directory. Keep the assigned audit directory for the life of this authorization.
- The only destination is the fixed canonical `https://api.github.com/repos/davidelaverga/Sophia/contents/apps/studio/src/api/conversation.ts?ref=6e06ddd870221dc0360d807a664ad8193578eb2a` URL. The public reader sends no credentials, follows no redirects and makes no automatic retries. If the first read fails, the permitted reopen cannot happen.

Capture the existing stored Work evidence before shutdown.

```sh
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" evidence
```

The private audit directory contains `binding.json` and the separate `retrieval-{attempt,outcome}.json` and `reopen-{attempt,outcome}.json` that exist for the completed steps. The attempt records bind the input or answer UUID and scope to the fixed destination. Outcomes contain status, timestamp, and strictly allowlisted GitHub request ID and rate-limit fields. They contain no auth headers, cookies or source body. The session, Studio bundle and database are cleaned up on orderly shutdown. The redacted audit survives shutdown and cannot be reused by the launcher.
