import { createHash, createPublicKey, randomUUID, verify, type KeyObject } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { request } from 'node:http'
import { dirname, isAbsolute } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { CreativeFlowPilotScope } from '@sophia/contracts'

export const prototypeSwitch = 'SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE'
export const prototypeError =
  prototypeSwitch + ': prototype_host_unqualified; qualified Prototype host, payer and catalog required'
export const finchPrototypeCutoff = Date.parse('2027-01-09T23:00:00.000Z')
const domain = 'sophia.finch-prototype-admission.v1\n'
const wireLimit = 8192
const leaseMs = 5000
const hash = /^[a-f0-9]{64}$/
export const prototypeUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const unit = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}$/
const base64url = /^[A-Za-z0-9_-]+$/

export interface PrototypeAuthority {
  socketPath: string
  publicKey: KeyObject
}
export interface AdmissionContext {
  action: 'startup' | 'ready' | 'create' | 'revise'
  grantId: string | null
  requestSha256: string | null
  target: { sessionId: string; versionId: string; bindingSha256: string | null } | null
}
export const prototypeDigest = (value: string) => createHash('sha256').update(value).digest('hex')

const privateSocketPath = (path: string) => isAbsolute(path) && Buffer.byteLength(path) <= 103 && !path.includes('\0')

export function prototypeAuthorityFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): PrototypeAuthority | undefined {
  if (env[prototypeSwitch]?.trim() !== 'on') return undefined
  const socketPath = env.SOPHIA_FINCH_PROTOTYPE_AUTHORITY_SOCKET
  const spki = env.SOPHIA_FINCH_PROTOTYPE_AUTHORITY_ED25519
  if (!socketPath || !privateSocketPath(socketPath) || !spki || spki.length !== 59 || !base64url.test(spki))
    throw new Error(prototypeError)
  try {
    const publicKey = createPublicKey({ key: Buffer.from(spki, 'base64url'), format: 'der', type: 'spki' })
    if (
      publicKey.asymmetricKeyType !== 'ed25519' ||
      publicKey.export({ format: 'der', type: 'spki' }).toString('base64url') !== spki
    )
      throw new Error(prototypeError)
    return { socketPath, publicKey }
  } catch {
    throw new Error(prototypeError)
  }
}

function exchange(socketPath: string, body: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath,
        path: '/v1/finch-prototype/qualify',
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
        signal: AbortSignal.timeout(2500),
      },
      (res) => {
        if (res.statusCode !== 200 || res.headers['content-type'] !== 'application/json') {
          res.destroy()
          return reject(new Error(prototypeError))
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > wireLimit) req.destroy(new Error(prototypeError))
          else chunks.push(chunk)
        })
        res.on('error', reject)
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}

export function asPrototypeRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value))
}

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value)
}

function verifiedPayload(raw: string, key: KeyObject): Record<string, unknown> {
  const { payload, signature } = asPrototypeRecord(JSON.parse(raw))
  if (!matches(payload, base64url) || !matches(signature, base64url)) throw new Error(prototypeError)
  const signed = Buffer.from(signature, 'base64url')
  if (signed.length !== 64 || !verify(null, Buffer.from(domain + payload), key, signed)) throw new Error(prototypeError)
  return asPrototypeRecord(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')))
}

function validTime(receipt: Record<string, unknown>, now: number): boolean {
  const { issuedAt, validUntil, expiresAt } = receipt
  return (
    typeof issuedAt === 'number' &&
    Number.isSafeInteger(issuedAt) &&
    issuedAt <= now &&
    typeof validUntil === 'number' &&
    Number.isSafeInteger(validUntil) &&
    now < validUntil &&
    validUntil <= issuedAt + leaseMs &&
    typeof expiresAt === 'number' &&
    Number.isSafeInteger(expiresAt) &&
    validUntil <= expiresAt &&
    expiresAt <= finchPrototypeCutoff
  )
}

function approvedPresets(roles: unknown) {
  if (!Array.isArray(roles) || roles.length !== 2) throw new Error(prototypeError)
  const b1 = asPrototypeRecord(roles[0])
  const b2 = asPrototypeRecord(roles[1])
  if (
    !qualifiedRole(b1, 'sophia-native-interactive-v1', 'native-interactive-v1') ||
    !qualifiedRole(b2, 'sophia-native-interactive-revision-v1', 'native-interactive-revision-v1')
  )
    throw new Error(prototypeError)
  return [b1.presetDigest, b2.presetDigest]
}

function approvalIdentity(receipt: Record<string, unknown>): string {
  const {
    payerResourceId,
    payerAccountId,
    nativeResourceId,
    runtimeUnitId,
    executorDigest,
    bundleSha256,
    sandboxDigest,
    egressDigest,
    nodeSha256,
    roles,
    expiresAt,
    maxMicros,
    senderRole,
    stageRoute,
  } = receipt
  if (
    ![payerResourceId, payerAccountId, nativeResourceId].every((v) => matches(v, prototypeUuid)) ||
    !matches(runtimeUnitId, unit) ||
    ![executorDigest, bundleSha256, sandboxDigest, egressDigest, nodeSha256].every((v) => matches(v, hash)) ||
    maxMicros !== 150_000_000 ||
    senderRole !== 'sophia_creative_flow_finch_sender' ||
    stageRoute !== 'creative-flow-finch-prototype-v1'
  )
    throw new Error(prototypeError)
  return prototypeDigest(
    JSON.stringify([
      payerResourceId,
      payerAccountId,
      nativeResourceId,
      runtimeUnitId,
      executorDigest,
      bundleSha256,
      sandboxDigest,
      egressDigest,
      nodeSha256,
      ...approvedPresets(roles),
      expiresAt,
      maxMicros,
      senderRole,
      stageRoute,
    ]),
  )
}

function qualifiedRole(role: Record<string, unknown>, id: string, route: string): boolean {
  return role.id === id && role.route === route && matches(role.presetDigest, /^sha256:[a-f0-9]{64}$/)
}

function validReadyIdentity(receipt: Record<string, unknown>, context: AdmissionContext): boolean {
  const { runtimeId, leaseId, bridgeInstanceId, generation, roles } = receipt
  if (
    ![runtimeId, leaseId, bridgeInstanceId, generation].every((v) => matches(v, prototypeUuid)) ||
    !Array.isArray(roles)
  )
    return false
  const b1 = asPrototypeRecord(roles[0]).grantId
  const b2 = asPrototypeRecord(roles[1]).grantId
  if (!matches(b1, prototypeUuid) || !matches(b2, prototypeUuid) || b1 === b2) return false
  return context.grantId === null || context.grantId === (context.action === 'revise' ? b2 : b1)
}

export async function qualifyPrototype(
  authority: PrototypeAuthority,
  pilot: CreativeFlowPilotScope,
  context: AdmissionContext,
  pinned?: string,
): Promise<string> {
  const [socket, directory] = await Promise.all([lstat(authority.socketPath), lstat(dirname(authority.socketPath))])
  if (!socket.isSocket() || (socket.mode & 0o007) !== 0 || !directory.isDirectory() || (directory.mode & 0o002) !== 0)
    throw new Error(prototypeError)
  const nonce = randomUUID()
  const challenge = { protocol: 'sophia.finch-prototype-admission.v1', nonce, pilot, ...context }
  const receipt = verifiedPayload(await exchange(authority.socketPath, JSON.stringify(challenge)), authority.publicKey)
  if (
    !isDeepStrictEqual(receipt.challenge, challenge) ||
    !validTime(receipt, Date.now()) ||
    receipt.state !== (context.action === 'startup' ? 'approved' : 'ready')
  )
    throw new Error(prototypeError)
  const identity = approvalIdentity(receipt)
  if (context.action !== 'startup' && (pinned !== identity || !validReadyIdentity(receipt, context)))
    throw new Error(prototypeError)
  return identity
}
