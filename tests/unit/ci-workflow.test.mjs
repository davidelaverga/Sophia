// INC-COORD-1119-SUPABASE-ISOLATION-MAIN-001 preserves 8e323 auth isolation on b81e61c8 and the Personal CI invocation.
// The lifecycle assertions below are reused from 8e323. No PR519 runner or runtime/bootstrap import.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { parse } from 'yaml'

const source = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')
const BASE_AUTH_BLOCK =
  '  supabase-live:\n    name: Live auth on local Supabase\n    runs-on: ubuntu-24.04\n    timeout-minutes: 20\n    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0 (reads packageManager)\n      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0\n        with:\n          node-version-file: .node-version\n      - run: pnpm install --frozen-lockfile\n      # Supabase in Docker: ES256 signing key, db/migrations through the ledger runner, the API login.\n      - run: pnpm supabase:local\n      # Real GoTrue tokens verified through JWKS; tampered, legacy HS256 and publishable-key tokens rejected.\n      - run: pnpm test:supabase\n\n'
const BASE_WORKFLOW_SHA256 = '563dee616e8a31875fd359aee16ed50c9e060f7cd5f5b4c43339749d8d902468'
const baseJob = parse(BASE_AUTH_BLOCK)['supabase-live']

const DATABASE_BLOCK = /^  database:\n[\s\S]*?(?=^  room-media:\n)/m
// Exact PostgreSQL 16 loopback job from 38daef743, with the reviewed 75-minute timeout and comment from 1b221ce0f.
const REVIEWED_DATABASE_SHA256 = '14dd5b1b8a12604205d58a9146482f0a53c348b43c263a5e7c2f4151e1ffb044'
const BASE_DATABASE_BLOCK = `  database:
    name: SQL, persistence and API on PostgreSQL 16
    runs-on: ubuntu-24.04
    timeout-minutes: 40
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: ci
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s --health-timeout 5s --health-retries 10
    env:
      SOPHIA_DISPOSABLE_DATABASE_URL: postgres://postgres:ci@localhost:5432/postgres
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0 (reads packageManager)
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version-file: .node-version
      - id: install
        run: pnpm install --frozen-lockfile
      # The pack's migrations and SQL test as imported, then this repository's migrations and the same test.
      - id: sql-pack
        run: pnpm test:sql --source pack
      - id: sql
        run: pnpm test:sql
      # Two-connection races, lease fencing, idempotent retries, SSE and revocation over real HTTP.
      - id: db
        run: pnpm test:db
      # S1-05A crossing: the real pinned dsh runtime against the real API, PostgreSQL and worker dispatch; and CON-01's
      # service-mode replies on the same path, the context recorded by the worker with the dispatcher never paused,
      # against a local provider double (no credential or provider call). One file at a time.
      - id: artifacts
        run: pnpm build && pnpm artifacts
      - id: crossing
        run: >-
          node --test --test-concurrency=1 --test-timeout=180000 tests/integration/runtime-service.test.mjs
          tests/integration/conversation-service.test.mjs
          tests/integration/contribution-runtime-host.test.mjs
      # Q13's exclusive admission and install groups, which the shared service above cannot qualify (they skip there):
      # a PostgreSQL 16 cluster of their own, made in this service's image with no network, as its postgres user, the
      # repository and this Node read-only. Its census, version and stages are printed; a skip or a missing stage fails.
      # Then D-Q13's trusted-creator group on a second such cluster, whose postgres is a plain installer, as on Supabase.
      - id: q13
        run: scripts/q13-owned-pg16.sh '\${{ job.services.postgres.id }}'
        timeout-minutes: 6
      # When a phase above fails, its name goes into the check's annotations: the log's tail is the PostgreSQL service's
      # own output at cleanup, which does not say which phase failed (B53, run 39283483704). It reads only the phases'
      # outcomes, prints no environment, and runs only after a failure, which already fails the job; the log is unchanged.
      - name: Name the failed phase
        if: failure()
        env:
          PHASES: >-
            install=\${{ steps.install.outcome }} sql-pack=\${{ steps.sql-pack.outcome }} sql=\${{ steps.sql.outcome }}
            db=\${{ steps.db.outcome }} artifacts=\${{ steps.artifacts.outcome }} crossing=\${{ steps.crossing.outcome }}
            q13=\${{ steps.q13.outcome }}
        run: |
          failed=$(printf '%s\\n' $PHASES | sed -n 's/=failure$//p' | tr '\\n' ' ')
          echo "::error title=Failed phase::\${failed:-a setup step before install} (outcomes: $PHASES)"

`

const ISOLATION_ENV = { SOPHIA_SUPABASE_ISOLATION: '${{ github.run_id }}-${{ github.run_attempt }}' }
const ISOLATED_START = { id: 'supabase', run: 'pnpm supabase:local' }
const ISOLATED_STOP = {
  name: "Stop this attempt's Supabase project",
  if: "always() && steps.supabase.outcome != 'skipped'",
  'timeout-minutes': 3,
  run: 'node scripts/supabase-local.ts --stop',
}

/**
 * Where the reviewed start and stop are, asserted: exactly one start, immediately before the one auth test, and exactly
 * one stop, immediately after it and last. Any other step that stops Supabase (a duplicate, or one moved before the
 * auth test, even with another name or condition) fails here, before any normalization.
 */
function isolationAt(steps) {
  const where = (predicate) => steps.flatMap((step, i) => (predicate(step) ? [i] : []))
  const auth = where((step) => step.run === 'pnpm test:supabase')
  const starts = where((step) => isDeepStrictEqualTo(step, ISOLATED_START))
  const stops = where((step) => isDeepStrictEqualTo(step, ISOLATED_STOP))
  const stopping = where((step) => /supabase-local\.ts --stop|supabase stop/.test(step.run ?? ''))
  assert.equal(auth.length, 1, 'one auth test step')
  assert.deepEqual(stops, [auth[0] + 1], 'exactly one reviewed stop, immediately after the auth test')
  assert.deepEqual(stopping, stops, 'no other step stops Supabase')
  assert.equal(stops[0], steps.length - 1, 'the owned cleanup is the last step')
  assert.deepEqual(starts, [auth[0] - 1], 'exactly one reviewed start, immediately before the auth test')
  return { start: starts[0], stop: stops[0] }
}

/** supabase-live as b81e61c8 had it: only the verified start's id and the verified stop are taken out. */
function withoutSupabaseIsolation(job) {
  const { env, ...rest } = job
  if (!isDeepStrictEqualTo(env, ISOLATION_ENV)) return job
  const { start, stop } = isolationAt(rest.steps)
  const steps = rest.steps.filter((_, i) => i !== stop).map((step, i) => (i === start ? { run: step.run } : step))
  return { ...rest, steps }
}
function isDeepStrictEqualTo(a, b) {
  try {
    assert.deepStrictEqual(a, b)
    return true
  } catch {
    return false
  }
}

function assertIsolationJob(job) {
  assert.deepEqual(job.env, ISOLATION_ENV)
  isolationAt(job.steps)
  assert.deepEqual(withoutSupabaseIsolation(job), baseJob, 'only the reviewed isolation changes the main auth job')
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function restoreDatabaseJob(text) {
  const block = DATABASE_BLOCK.exec(text)
  assert.ok(block, 'one bounded database job')
  assert.equal(sha256(block[0]), REVIEWED_DATABASE_SHA256, 'the reviewed PostgreSQL 16 job bytes stay unchanged')
  return text.replace(DATABASE_BLOCK, () => BASE_DATABASE_BLOCK)
}

function assertSource(text) {
  const ci = parse(text)
  assertIsolationJob(ci.jobs['supabase-live'])
  const block = /^  supabase-live:\n[\s\S]*?(?=^  [a-z][a-z0-9-]*:\n)/m.exec(text)
  assert.ok(block, 'one bounded auth job')
  const restoredAuth = text.slice(0, block.index) + BASE_AUTH_BLOCK + text.slice(block.index + block[0].length)
  assert.equal(
    sha256(restoreDatabaseJob(restoredAuth)),
    BASE_WORKFLOW_SHA256,
    'every unrelated b81 workflow byte stays unchanged',
  )
}

describe('reviewed Supabase and PostgreSQL CI jobs on the exact b81 workflow baseline', () => {
  it('admits both reviewed jobs and preserves every unrelated b81 workflow byte', () => assertSource(source))
  it('rejects the original main job before isolation', () => assert.throws(() => assertIsolationJob(baseJob)))
  const cases = [
    [
      'missing environment',
      (j) => {
        delete j.env
      },
    ],
    [
      'wrong attempt identity',
      (j) => {
        j.env.SOPHIA_SUPABASE_ISOLATION = 'shared'
      },
    ],
    [
      'extra environment policy',
      (j) => {
        j.env.EXTRA = '1'
      },
    ],
    [
      'missing start id',
      (j) => {
        delete j.steps.find((s) => s.id === 'supabase').id
      },
    ],
    [
      'duplicate start',
      (j) => {
        j.steps.unshift(structuredClone(ISOLATED_START))
      },
    ],
    [
      'duplicate auth test',
      (j) => {
        j.steps.push({ run: 'pnpm test:supabase' })
      },
    ],
    [
      'missing cleanup',
      (j) => {
        j.steps.pop()
      },
    ],
    [
      'duplicate cleanup before auth',
      (j) => {
        j.steps.unshift(structuredClone(ISOLATED_STOP))
      },
    ],
    [
      'moved cleanup before auth',
      (j) => {
        const stop = j.steps.pop()
        j.steps.splice(j.steps.length - 1, 0, stop)
      },
    ],
    [
      'duplicate cleanup last',
      (j) => {
        j.steps.push(structuredClone(ISOLATED_STOP))
      },
    ],
    [
      'unreviewed stop command',
      (j) => {
        j.steps.unshift({ run: 'supabase stop --all' })
      },
    ],
    [
      'conditional cleanup weakened',
      (j) => {
        j.steps.at(-1).if = 'success()'
      },
    ],
    [
      'cleanup timeout changed',
      (j) => {
        j.steps.at(-1)['timeout-minutes'] = 4
      },
    ],
    [
      'cleanup continues on error',
      (j) => {
        j.steps.at(-1)['continue-on-error'] = true
      },
    ],
    [
      'auth command bypass',
      (j) => {
        j.steps.find((s) => s.run === 'pnpm test:supabase').run = 'true'
      },
    ],
    [
      'job timeout changed',
      (j) => {
        j['timeout-minutes'] = 21
      },
    ],
    [
      'extra runtime bootstrap',
      (j) => {
        j.steps.unshift({ run: 'pnpm artifacts' })
      },
    ],
    [
      'action pin changed',
      (j) => {
        j.steps[0].uses = 'actions/checkout@main'
      },
    ],
  ]
  for (const [name, change] of cases)
    it('rejects ' + name, () => {
      const job = structuredClone(parse(source).jobs['supabase-live'])
      change(job)
      assert.throws(() => assertIsolationJob(job))
    })
  it('rejects a changed trigger outside the auth job', () =>
    assert.throws(() => assertSource(source.replace('  push:', '  workflow_dispatch:'))))
  it('rejects an unrelated workflow comment edit', () => assert.throws(() => assertSource('// drift\n' + source)))
  it('rejects permissions drift outside both reviewed jobs', () => {
    const changed = source.replace('  contents: read\n', '  contents: write\n')
    assert.notEqual(changed, source)
    assert.throws(() => assertSource(changed), /every unrelated b81 workflow byte stays unchanged/)
  })

  const databaseCases = [
    ['job timeout drift', 'timeout-minutes: 75', 'timeout-minutes: 76'],
    ['non-loopback binding', 'listen_addresses=127.0.0.1', 'listen_addresses=0.0.0.0'],
    ['database test bypass', 'run: pnpm test:db', 'run: pnpm --version'],
    ['cleanup condition drift', 'if: always() &&', 'if: success() &&'],
    ['comment drift', '# Finch checks both addresses', '# Finch checks the addresses'],
  ]
  for (const [name, before, after] of databaseCases)
    it('rejects PostgreSQL 16 ' + name, () => {
      const changed = source.replace(DATABASE_BLOCK, (block) => block.replace(before, after))
      assert.notEqual(changed, source)
      assert.throws(() => assertSource(changed), /the reviewed PostgreSQL 16 job bytes stay unchanged/)
    })
})
