# SOPHIA-MELIH-SYN-01 local P7 API handoff

The local candidate starts from #605 at `1cb67cc25bf5a4544b621d68e234b51c0b13944e`. It uses the actual Work addressed Send and read routes with a restricted database login and synthetic actors. The source adapter performs an anonymous HTTP GET over loopback. GitHub and model-provider access remain outside this run.

## Launch for independent Chrome verification

Run from the clean candidate checkout with Node 24.21.0, pnpm 11.7.0 and a disposable local PostgreSQL 16 database owner URL for `postgres` in `SOPHIA_DISPOSABLE_DATABASE_URL`. The launcher migrates a fresh child database, builds ordinary Studio, and only binds to loopback. Stop the launcher with Ctrl-C to remove the synthetic session and its database.

```sh
pnpm install --frozen-lockfile
p7_session_dir="$(mktemp -d /private/tmp/sophia-p7-browser.XXXXXX)"
node apps/api/scripts/synthetic-work-served.ts \
  --github-contents-loopback \
  --session "$p7_session_dir/session.json" --studio-port 5298 --api-port 5299
```

The same command can run under the coordinator's disposable PostgreSQL wrapper.

```sh
python3 /private/tmp/sophia-pr604.zTjhIi/local-db-run.py p7-independent-chrome \
  node apps/api/scripts/synthetic-work-served.ts --github-contents-loopback \
  --session "$p7_session_dir/session.json" --studio-port 5298 --api-port 5299
```

In Studio at `http://127.0.0.1:5298`, use **Synthetic Member**, **P7 GitHub Contents project**, **Synthetic report delivery**, and the v1 report passage “two days” from the existing P1–P6 Work flow. The private session contains the exact project, conversation, artifact/version and identity fields. Keep it outside evidence and Git. The connection is named **Sophia public source (loopback P7)**. The existing P1–P6 launcher mode remains available by omitting the P7 flag.

## Receipt and acceptance observations

- The opening Work input uses the existing addressed Send and `knowledgePassage`. The answer in normal conversation history retains the existing knowledge receipt and a GitHub receipt with provider `github_contents_loopback_v1`, UUID `connectionId`, verified `blobSha`, `httpStatus: 200` and the actual UTC `fetchedAt`. The UUID changes when a revoked connection is reopened for new inputs.
- The stub serves the pinned file from the local Git object. The immutable repository ID is `1386374983`, repository `davidelaverga/Sophia`, commit `6e06ddd870221dc0360d807a664ad8193578eb2a`, path `apps/studio/src/api/conversation.ts`, lines 28–34, blob `5002090855b58bd0212c14b846b7f8a8b743e148` and 1,651 file bytes.
- Expect one `GET /repositories/1386374983/contents/apps/studio/src/api/conversation.ts?ref=6e06ddd870221dc0360d807a664ad8193578eb2a` with status 200 for a fresh answered Send. Reload and replay use the saved reply without another request. A permitted citation open issues one new GET, preserves the initial receipt and returns the exact seven lines from the blob.
- The answer describes how Studio passes the project and native task in its rendition path and the token and idempotency key to its API client. The source establishes that call at the cited commit. It establishes no completed render, deployment or tool action.
- After `github deny`, the actor retains project membership. History and the list redact derived content, the saved citation endpoint returns the Work source unavailable error with HTTP 422, and the stub sees no new request. A new send settles denied. Restoring the connection creates a new generation for new sends.
- The wire and citation endpoint are compatible with existing Studio parsing. Studio owns how it labels the provider discriminator. The base Studio UI labels synthetic citations “GitHub fixture” and its code was outside this change.

Run these in a second shell using the canonical private session path from launch.

```sh
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" contents-requests
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" evidence
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" github deny
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" contents-requests
node apps/api/scripts/synthetic-work-control.ts "$p7_session_dir/session.json" github allow
```

The stub log reports only allowlisted request coordinates, status and UTC time. Initial Work retrieval attempts remain distinct from explicit citation opens in the persisted evidence.
