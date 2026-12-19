import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync,
  constants,
  createReadStream,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readlinkSync,
  readSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { release, tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { DSH_ENTRY, sanitizedEnv } from '../../../scripts/lib/common.mjs'

const python = '/usr/bin/python3'
const helper = fileURLToPath(new URL('./creative-flow-finch-linux.py', import.meta.url))
const opensslConfigPath = '/etc/ssl/openssl.cnf'
const refused = () => new Error('CF-I18 Linux x64 confinement is unavailable')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const fingerprint = (value) => 'sha256:' + digest(JSON.stringify(value))

const boundaries = new WeakSet()
export const finchLinuxRelayGraceMs = 4000

export function isFinchLinuxBoundary(value) {
  return boundaries.has(value)
}

export function finchLinuxAbi() {
  if (process.platform !== 'linux' || process.arch !== 'x64' || process.getuid() === 0) throw refused()
  const check = spawnSync(python, ['-I', '-B', helper, '--abi'], {
    env: { PATH: '/usr/bin:/bin' },
    timeout: 5000,
    encoding: 'utf8',
  })
  const abi = Number(check.stdout?.trim())
  if (check.status !== 0 || !Number.isInteger(abi) || abi < 4) throw refused()
  return abi
}

function directoryInside(root, path) {
  mkdirSync(path, { mode: 0o700, recursive: true })
  const actual = realpathSync(path)
  if (
    actual !== path ||
    relative(root, path).split(sep)[0] === '..' ||
    path === root ||
    lstatSync(path).uid !== process.getuid() ||
    (lstatSync(path).mode & 0o022) !== 0
  )
    throw refused()
  return actual
}

function privateInputs(layout, unit) {
  const root = realpathSync(layout.root)
  const expected = { home: join(root, 'home'), cwd: join(root, 'work'), dshHome: join(root, 'dsh-home') }
  if (
    layout.root !== root ||
    Object.entries(expected).some(([field, path]) => layout[field] !== path) ||
    statSync(root).uid !== process.getuid() ||
    (statSync(root).mode & 0o077) !== 0
  )
    throw refused()
  const profile = join(layout.dshHome, 'profiles', unit.dsh.profile)
  if (realpathSync(profile) !== profile) throw refused()
  return { root, profile }
}

function inodePin(path, metadata, owner, forbiddenMode) {
  if (!metadata.isFile() || metadata.uid !== owner || metadata.nlink !== 1n || (metadata.mode & forbiddenMode) !== 0n)
    throw refused()
  return { path, dev: String(metadata.dev), ino: String(metadata.ino) }
}

function systemOpensslConfig() {
  if (realpathSync(opensslConfigPath) !== opensslConfigPath) throw refused()
  const fd = openSync(opensslConfigPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const metadata = fstatSync(fd, { bigint: true })
    const pin = inodePin(opensslConfigPath, metadata, 0n, 0o022n)
    if (metadata.size <= 0n || metadata.size > 256_000n) throw refused()
    const bytes = Buffer.alloc(Number(metadata.size) + 1)
    if (readSync(fd, bytes) !== Number(metadata.size)) throw refused()
    return { ...pin, sha256: digest(bytes.subarray(0, Number(metadata.size))) }
  } finally {
    closeSync(fd)
  }
}

function namespaceOf(pid, type) {
  return readlinkSync('/proc/' + pid + '/ns/' + type)
}

function startTicks(pid) {
  return readFileSync('/proc/' + pid + '/stat', 'utf8')
    .split(')')
    .at(-1)
    .trim()
    .split(/\s+/)[19]
}

function inspectAuthor(receipt, node) {
  const { pid } = receipt
  const namespaces = Object.fromEntries(['net', 'pid', 'user', 'ipc'].map((type) => [type, namespaceOf(pid, type)]))
  const fields = new Map(
    readFileSync('/proc/' + pid + '/status', 'utf8')
      .split('\n')
      .map((line) => {
        const [key, ...value] = line.split(':')
        return [key, value.join(':').trim()]
      }),
  )
  const executable = statSync('/proc/' + pid + '/exe')
  const observedTicks = startTicks(pid)
  if (
    observedTicks !== receipt.startTicks ||
    readlinkSync('/proc/' + pid + '/exe') !== node.path ||
    executable.dev !== node.dev ||
    executable.ino !== node.ino ||
    fields.get('NoNewPrivs') !== '1' ||
    fields.get('Seccomp') !== '2' ||
    Number(fields.get('Seccomp_filters')) < 1 ||
    !['CapEff', 'CapPrm', 'CapInh', 'CapAmb'].every((name) => /^0+$/.test(fields.get(name) ?? '')) ||
    fields.get('NSpid')?.split(/\s+/).at(-1) !== '1' ||
    Object.entries(namespaces).some(([type, id]) => id === namespaceOf('self', type)) ||
    !fields
      .get('Uid')
      ?.split(/\s+/)
      .every((uid) => uid === String(process.getuid())) ||
    !fields
      .get('Gid')
      ?.split(/\s+/)
      .every((gid) => gid === String(process.getgid()))
  )
    throw refused()
  return {
    ...receipt,
    namespaces,
    mountNamespace: namespaceOf(pid, 'mnt'),
    noNewPrivs: true,
    seccompFilters: Number(fields.get('Seccomp_filters')),
    uid: process.getuid(),
    gid: process.getgid(),
    kernel: release(),
  }
}

function sameGeneration(pid, ticks) {
  try {
    return startTicks(pid) === ticks
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ESRCH') return false
    throw error
  }
}

async function readReceipt(stream) {
  let wire = ''
  for await (const bytes of stream) {
    wire += bytes
    if (wire.length > 4096) throw refused()
  }
  return JSON.parse(wire)
}

function measuredTermination(value, identity) {
  const failure = value?.relayFailure
  if (
    !identity ||
    value?.pid !== identity.pid ||
    value.startTicks !== identity.startTicks ||
    value.generation !== identity.generation ||
    ![value.stopRequested, value.termSent, value.killSent].every((field) => typeof field === 'boolean') ||
    !Number.isSafeInteger(value.unexpectedListenerAccepts) ||
    value.unexpectedListenerAccepts < 0 ||
    (failure !== null &&
      (!['author-readiness', 'policy-receipt', 'forwarding'].includes(failure?.stage) ||
        (failure.errno !== null && (!Number.isInteger(failure.errno) || failure.errno <= 0)))) ||
    !(
      (value.signal === null && Number.isInteger(value.exitCode) && value.exitCode >= 0 && value.exitCode <= 255) ||
      (value.exitCode === null && Number.isInteger(value.signal) && value.signal > 0 && value.signal <= 64)
    )
  )
    return null
  return value
}

/** Launch and measure the private Linux author process. The caller owns signed admission and sender authority. */
export async function makeFinchLinuxBoundary({ layout, unit, runtimeDir }) {
  const abi = finchLinuxAbi()
  const { root, profile } = privateInputs(layout, unit)
  const opensslConfig = systemOpensslConfig()
  const nodePath = realpathSync(process.execPath)
  const { dev, ino } = statSync(nodePath)
  const nodeHasher = createHash('sha256')
  for await (const chunk of createReadStream(nodePath)) nodeHasher.update(chunk)
  const node = Object.freeze({ path: nodePath, dev, ino, sha256: nodeHasher.digest('hex') })
  const runtime = realpathSync(runtimeDir)
  if (runtime !== runtimeDir) throw refused()
  const generation = randomUUID()
  const scratch = mkdtempSync(join(realpathSync(tmpdir()), 'fi18-'))
  const unixPath = join(scratch, 'supervisor.sock')
  const siblingProbe = join(scratch, 'sibling-sentinel')
  writeFileSync(siblingProbe, 'CF-I18 read/write excluded fixture', { mode: 0o600, flag: 'wx' })
  const siblingValue = readFileSync(siblingProbe, 'utf8')
  let closing
  let prepared
  let launched = false
  let receipt
  let generatedProfileRoot
  const close = () =>
    (closing ??= (async () => {
      const integrity = readFileSync(siblingProbe, 'utf8') === siblingValue
      rmSync(scratch, { recursive: true })
      if (generatedProfileRoot) rmSync(generatedProfileRoot)
      if (prepared) {
        rmSync(prepared.spec.inputProbe, { force: true })
        rmSync(prepared.spec.writeProbe, { force: true })
        rmSync(prepared.spec.writeProbe + '-descendant', { force: true })
      }
      if (!integrity) throw refused()
    })())

  const boundary = {
    unixPath,
    close,
    async prepare(bridgeUrl, patch) {
      if (prepared || closing) throw refused()
      const port = Number(new URL(bridgeUrl).port)
      const overlay = join(root, 'overlay-' + generation + '.yml')
      const workspace = join(root, 'workspace')
      const writeDirs = [
        layout.cwd,
        layout.home,
        workspace,
        ...['logs', 'sessions', 'storages', 'sophia-bridge'].map((name) => join(layout.dshHome, name)),
      ]
      for (const dir of writeDirs) directoryInside(root, dir)
      const profileRootPath = join(profile, 'cordis.yml')
      writeFileSync(profileRootPath, '[]\n', { mode: 0o600, flag: 'wx' })
      generatedProfileRoot = profileRootPath
      const profileRoot = inodePin(
        profileRootPath,
        lstatSync(profileRootPath, { bigint: true }),
        BigInt(process.getuid()),
        0o077n,
      )
      const inputDirs = [runtime, layout.dshHome]
      const policyIdentity = digest(readFileSync(helper))
      const sandboxDigest = fingerprint({
        generation,
        abi,
        policyIdentity,
        nodeSha256: node.sha256,
        kernel: release(),
        inputDirs,
        overlay,
        profile,
        profileRoot,
        opensslConfig,
        writeDirs,
      })
      const egressDigest = fingerprint({
        generation,
        abi,
        policyIdentity,
        transport: 'private-ipv4-loopback-relay',
        port,
      })
      const selected = patch({ sandboxDigest, egressDigest })
      writeFileSync(overlay, selected, { mode: 0o600, flag: 'wx' })
      prepared = {
        sandboxDigest,
        egressDigest,
        selected,
        overlaySha256: digest(selected),
        policyIdentity,
        workspace,
        spec: {
          parentPid: process.pid,
          generation,
          node: node.path,
          unixPath,
          port,
          cwd: layout.cwd,
          args: [join(runtimeDir, DSH_ENTRY), '--profile', unit.dsh.profile, '--patch', overlay],
          inputDirs,
          inputFiles: [overlay],
          writeDirs,
          profileRoot,
          opensslConfig,
          inputProbe: overlay,
          siblingProbe,
          writeProbe: join(layout.cwd, '.cf-i18-write-' + generation),
        },
      }
      return { sandboxDigest, egressDigest, selected }
    },
    launch({ bridgeUrl, runtimeCapability, modelCapability, closure, fundedPolicy }) {
      if (
        !prepared ||
        closing ||
        launched ||
        Number(new URL(bridgeUrl).port) !== prepared.spec.port ||
        digest(readFileSync(helper)) !== prepared.policyIdentity ||
        (fundedPolicy && fundedPolicy.executorDigest !== closure)
      )
        throw refused()
      launched = true
      const env = {
        ...sanitizedEnv({ dshHome: layout.dshHome, home: layout.home }),
        SOPHIA_RUNTIME_UNIT: unit.id,
        SOPHIA_WORKSPACE: prepared.workspace,
        SOPHIA_BRIDGE_URL: bridgeUrl,
        SOPHIA_BRIDGE_TOKEN: runtimeCapability,
        ...(fundedPolicy
          ? {
              SOPHIA_FUNDED_FINCH_CAPABILITY: modelCapability,
              SOPHIA_FUNDED_FINCH_POLICY: JSON.stringify(fundedPolicy),
            }
          : {
              FIXTURE_FINCH_MODEL: modelCapability,
              FIXTURE_FINCH_CLOSURE: closure,
              FIXTURE_FINCH_REVISION_CLOSURE: closure,
            }),
      }
      const child = spawn(python, ['-I', '-B', helper, '--launch'], {
        cwd: layout.cwd,
        env,
        stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe'],
      })
      let log = ''
      for (const stream of [child.stderr, child.stdout])
        stream.on('data', (data) => {
          if (log.length < 65536) log += data
        })
      let relayExit = null
      const exited = new Promise((resolve) => {
        child.once('close', (code, signal) => {
          relayExit = { code, signal }
          resolve(relayExit)
        })
        child.once('error', () => resolve(null))
      })
      child.stdin.on('error', () => undefined)
      child.stdin.end(JSON.stringify(prepared.spec) + '\n')
      const termination = readReceipt(child.stdio[4]).catch(() => null)
      const measure = (async () => {
        receipt = await readReceipt(child.stdio[3])
        if (
          !Number.isSafeInteger(receipt.pid) ||
          receipt.pid <= 1 ||
          !/^\d+$/.test(receipt.startTicks) ||
          receipt.generation !== generation ||
          receipt.landlockAbi !== abi ||
          receipt.checksPassed !== true ||
          receipt.descendantChecksPassed !== true ||
          receipt.onlyLoopbackRoutes !== true ||
          receipt.opensslConfigSha256 !== opensslConfig.sha256 ||
          receipt.sameNamespaceControlAccepted !== true ||
          receipt.unexpectedListenerAccepts !== 0 ||
          !Number.isInteger(receipt.deniedLocalPort) ||
          receipt.deniedLocalPort <= 0 ||
          receipt.deniedLocalPort > 65535 ||
          receipt.deniedLocalPort === prepared.spec.port
        )
          throw refused()
        const deadline = Date.now() + 10_000
        for (;;) {
          try {
            if (readlinkSync('/proc/' + receipt.pid + '/exe') === node.path) break
          } catch (error) {
            if (!['EACCES', 'EPERM'].includes(error?.code)) throw error
          }
          if (Date.now() >= deadline || !sameGeneration(receipt.pid, receipt.startTicks)) throw refused()
          await delay(25)
        }
        const observed = inspectAuthor(receipt, node)
        if (
          readFileSync(siblingProbe, 'utf8') !== siblingValue ||
          readFileSync(prepared.spec.writeProbe, 'utf8') !== 'CF-I18' ||
          readFileSync(prepared.spec.writeProbe + '-descendant', 'utf8') !== 'CF-I18'
        )
          throw refused()
        return Object.freeze({
          ...observed,
          generation,
          nodeSha256: node.sha256,
          policySha256: prepared.policyIdentity,
          runtimeTree: unit.dsh.artifacts_by_platform['linux-x64'].digest,
          overlaySha256: prepared.overlaySha256,
          supervisorPort: prepared.spec.port,
          scopeDigest: fingerprint([observed, closure, unit.id, prepared.sandboxDigest, prepared.egressDigest]),
        })
      })()
      const attestation = Promise.race([
        measure,
        delay(30000, undefined, { ref: false }).then(() => {
          throw refused()
        }),
      ])
      void attestation.catch(() => undefined)
      return {
        child,
        exited,
        stderr: () => log,
        stop(signal = 'SIGTERM') {
          if (child.exitCode === null && child.signalCode === null) child.kill(signal)
          return exited
        },
        confinement: {
          attestation,
          observe() {
            return inspectAuthor(receipt, node)
          },
          async stopped() {
            const deadline = Date.now() + 2000
            let authorExited = false
            if (receipt) {
              for (;;) {
                authorExited = !sameGeneration(receipt.pid, receipt.startTicks)
                if (authorExited || Date.now() >= deadline) break
                await delay(25)
              }
            }
            return {
              authorExited,
              relayExit,
              authorTermination: relayExit ? measuredTermination(await termination, receipt) : null,
            }
          },
        },
      }
    },
  }
  boundaries.add(boundary)
  return Object.freeze(boundary)
}
