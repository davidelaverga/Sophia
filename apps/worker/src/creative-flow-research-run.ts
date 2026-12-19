// Trusted local operator entry. The stock worker never imports it or loads its bootstrap.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ChildProcess } from 'node:child_process'
import type { ResearchLaunch } from './creative-flow-research-runtime.ts'

interface LaunchOptions {
  root: string
  bootstrapPath: string
  expiresAt: string
  expectedDigest: string
}

interface Unit {
  id: string
  dsh: { profile: string; package_version: string; artifacts_by_platform: Record<string, { digest: string }> }
  sophia_bundle: { name: string; version: string; archive_sha256: string }
}
interface Layout {
  root: string
  dshHome: string
  home: string
  cwd: string
}
interface InstalledRuntime {
  child: ChildProcess
  exited: Promise<unknown>
  stop(signal?: string): Promise<unknown>
  stderr(): string
}

function scriptExports<T>(value: unknown, fields: Record<keyof T, 'string' | 'function'>): value is T {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.entries(fields).every(([key, kind]) => typeof Reflect.get(value, key) === kind)
  )
}
async function script<T>(name: string, fields: Record<keyof T, 'string' | 'function'>): Promise<T> {
  const value: unknown = await import(new URL('../../../scripts/lib/' + name + '.mjs', import.meta.url).href)
  if (!scriptExports<T>(value, fields)) throw new Error('Private Research launcher module unavailable')
  return value
}
const { RUNTIME_DIR, loadRuntimeUnit } = await script<{
  RUNTIME_DIR: string
  loadRuntimeUnit: () => Unit
}>('common', { RUNTIME_DIR: 'string', loadRuntimeUnit: 'function' })
const { verifyProfile } = await script<{
  verifyProfile: (input: Layout & { unit: Unit; runtimeDir: string }) => { ok: boolean }
}>('gate', { verifyProfile: 'function' })
const { assertRecordedArtifacts, homeLayout } = await script<{
  assertRecordedArtifacts: (unit: Unit, runtimeDir: string) => void
  homeLayout: (root: string) => Layout
}>('profile', { assertRecordedArtifacts: 'function', homeLayout: 'function' })
const { launchRuntime } = await script<{
  launchRuntime: (input: {
    unit: Unit
    runtimeDir: string
    layout: Layout
    extraEnv: Record<string, string>
    overlays: string[]
  }) => InstalledRuntime
}>('runtime', { launchRuntime: 'function' })

const plugin = new URL('./creative-flow-research-runtime.ts', import.meta.url)
const ownedModules = [
  plugin,
  new URL(import.meta.url),
  new URL('./creative-flow-research-gateway.ts', import.meta.url),
  ...['private', 'ledger', 'sender', 'metering'].map(
    (name) => new URL('./creative-flow-research-' + name + '.ts', import.meta.url),
  ),
]
const unavailable = () => new Error('Private Research launch unavailable')
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')

/** Verify the recorded runtime tree and installed profile/archive before granting a generation its digest. */
export function measurePrivateResearchRuntime(root: string, bootstrapPath: string) {
  if (
    !isAbsolute(root) ||
    realpathSync(root) !== root ||
    !isAbsolute(bootstrapPath) ||
    realpathSync(bootstrapPath) !== bootstrapPath ||
    !statSync(bootstrapPath).isFile()
  )
    throw unavailable()
  const unit = loadRuntimeUnit()
  const layout = homeLayout(root)
  assertRecordedArtifacts(unit, RUNTIME_DIR)
  if (!verifyProfile({ unit, runtimeDir: RUNTIME_DIR, ...layout }).ok) throw unavailable()
  const profile = join(layout.dshHome, 'profiles', unit.dsh.profile)
  const config = ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'cordis.patch.yml']
  const unitId = process.platform + '-' + process.arch
  const runtime = unit.dsh.artifacts_by_platform[unitId]
  if (!runtime) throw unavailable()
  const bundleDir = join(profile, 'node_modules', unit.sophia_bundle.name)
  const bundleEntry = pathToFileURL(join(bundleDir, 'dist/index.js')).href
  const executorDigest = hash(
    JSON.stringify([
      'sophia-private-research-runtime-v1',
      unit.id,
      runtime.digest,
      unit.sophia_bundle.archive_sha256,
      process.version,
      unitId,
      ...config.map((file) => hash(readFileSync(join(profile, file)))),
      ...ownedModules.map((file) => hash(readFileSync(file))),
      hash(readFileSync(bootstrapPath)),
    ]),
  )
  return { unit, layout, bundleEntry, executorDigest }
}

export function launchPrivateResearchRuntime({ root, bootstrapPath, expiresAt, expectedDigest }: LaunchOptions) {
  const duration = Date.parse(expiresAt) - Date.now()
  if (!(duration > 0) || duration > 900_000 || !/^[a-f0-9]{64}$/.test(expectedDigest)) throw unavailable()
  const { unit, layout, bundleEntry, executorDigest } = measurePrivateResearchRuntime(root, bootstrapPath)
  if (executorDigest !== expectedDigest) throw unavailable()
  return launchRuntime({
    unit,
    runtimeDir: RUNTIME_DIR,
    layout,
    extraEnv: {
      SOPHIA_PRIVATE_RESEARCH_BOOT: JSON.stringify({
        bootstrap: pathToFileURL(bootstrapPath).href,
        bundleEntry,
        executorDigest,
        expiresAt,
        runtimeUnitId: unit.id,
        bundle: unit.sophia_bundle.name + '@' + unit.sophia_bundle.version,
        dshVersion: unit.dsh.package_version,
        journal: join(layout.dshHome, 'private-research-journal'),
        workspace: layout.cwd,
      } satisfies ResearchLaunch),
    },
    overlays: [
      JSON.stringify([
        { id: 'sophia-control-bridge', disabled: true },
        { insert: [{ id: 'private-research-operator', name: plugin.href, config: {} }] },
      ]),
    ],
  })
}

async function run(args: readonly string[]) {
  const [root, bootstrapPath, expiresAt, expectedDigest] = args
  if (args.length === 3 && root === '--measure' && bootstrapPath && expiresAt) {
    const { executorDigest } = measurePrivateResearchRuntime(bootstrapPath, expiresAt)
    process.stdout.write(JSON.stringify({ executorDigest }) + '\n')
    return 0
  }
  if (args.length !== 4 || !root || !bootstrapPath || !expiresAt || !expectedDigest) throw unavailable()
  const child = launchPrivateResearchRuntime({ root, bootstrapPath, expiresAt, expectedDigest })
  let force: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    if (force !== undefined) return
    void child.stop()
    force = setTimeout(() => {
      void child.stop('SIGKILL')
    }, 5000)
  }
  const expiry = setTimeout(stop, Math.max(0, Date.parse(expiresAt) - Date.now()))
  const spawnFailed = new Promise<never>((_, reject) => child.child.once('error', reject))
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    await Promise.race([child.exited, spawnFailed])
  } finally {
    clearTimeout(expiry)
    clearTimeout(force)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
  process.stdout.write('{"state":"closed","result":"requires_signed_readback"}\n')
  return 3
}

if (import.meta.main) {
  process.exitCode = await run(process.argv.slice(2)).catch(() => {
    process.stdout.write('{"state":"blocked","reason":"private_research_launch_unavailable"}\n')
    return 2
  })
}
