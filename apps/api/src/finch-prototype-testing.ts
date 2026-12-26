import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { once } from 'node:events'
import { chmod, mkdtemp, rmdir, unlink } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import type pg from 'pg'
import { finchPrototypeCutoff, prototypeDigest, asPrototypeRecord } from './finch-prototype-authority.ts'

export const finchTestSender = 'sophia_creative_flow_finch_sender'
export async function provisionFinchTestSender(owner: pg.Pool): Promise<void> {
  await owner.query(`CREATE ROLE ${finchTestSender} LOGIN;
    GRANT USAGE ON SCHEMA sophia TO ${finchTestSender};
    GRANT EXECUTE ON FUNCTION sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb),
      sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb),
      sophia.record_creative_flow_finch_outcome(uuid,jsonb) TO ${finchTestSender}`)
}

function fictionalReceipt(grants: { b1: string; b2: string }) {
  const expiresAt = finchPrototypeCutoff
  return {
    expiresAt,
    payerResourceId: randomUUID(),
    payerAccountId: randomUUID(),
    nativeResourceId: randomUUID(),
    runtimeUnitId: 'private-fictional-finch',
    executorDigest: prototypeDigest('fictional executor'),
    bundleSha256: prototypeDigest('fictional package'),
    sandboxDigest: prototypeDigest('fictional isolation'),
    egressDigest: prototypeDigest('fictional egress'),
    maxMicros: 150_000_000,
    senderRole: finchTestSender,
    stageRoute: 'creative-flow-finch-prototype-v1',
    runtimeId: randomUUID(),
    leaseId: randomUUID(),
    bridgeInstanceId: randomUUID(),
    generation: randomUUID(),
    nodeSha256: prototypeDigest('fictional Node'),
    roles: [
      { id: 'sophia-native-interactive-v1', route: 'native-interactive-v1', grantId: grants.b1 },
      { id: 'sophia-native-interactive-revision-v1', route: 'native-interactive-revision-v1', grantId: grants.b2 },
    ].map((role) => ({ ...role, presetDigest: 'sha256:' + prototypeDigest(role.id) })),
  }
}

async function readChallenge(req: IncomingMessage) {
  const buffers: Uint8Array[] = []
  for await (const chunk of req) if (Buffer.isBuffer(chunk)) buffers.push(chunk)
  return asPrototypeRecord(JSON.parse(Buffer.concat(buffers).toString('utf8')))
}

export async function prototypeTestAuthority(grants = { b1: randomUUID(), b2: randomUUID() }) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const dir = await mkdtemp('/tmp/finch-api-')
  const socket = join(dir, 'authority')
  const receipt = fictionalReceipt(grants)
  const state = {
    unavailable: false,
    stale: false,
    mismatch: false,
    badSignature: false,
    replay: false,
    grants,
  }
  const challenges: Record<string, unknown>[] = []
  let previous: unknown
  async function answer(req: IncomingMessage, res: ServerResponse) {
    if (state.unavailable) return res.writeHead(503).end()
    const challenge = await readChallenge(req)
    challenges.push(challenge)
    const now = Date.now()
    const payload = {
      ...receipt,
      challenge: state.replay ? previous : challenge,
      state: challenge.action === 'startup' ? 'approved' : 'ready',
      issuedAt: now - (state.stale ? 6000 : 0),
      validUntil: now + (state.stale ? -1000 : 4000),
      executorDigest: state.mismatch ? prototypeDigest('wrong host') : receipt.executorDigest,
      roles: receipt.roles.map((role, i) => ({ ...role, grantId: i === 0 ? state.grants.b1 : state.grants.b2 })),
    }
    previous = challenge
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
    const signature = sign(null, Buffer.from('sophia.finch-prototype-admission.v1\n' + encoded), privateKey).toString(
      'base64url',
    )
    return res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ payload: encoded, signature: state.badSignature ? 'a'.repeat(86) : signature }))
  }
  const server = createServer((req, res) => {
    void answer(req, res).catch(() => res.destroy())
  })
  server.listen(socket)
  await once(server, 'listening')
  await chmod(socket, 0o600)
  return {
    env: {
      SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: 'on',
      SOPHIA_FINCH_PROTOTYPE_AUTHORITY_SOCKET: socket,
      SOPHIA_FINCH_PROTOTYPE_AUTHORITY_ED25519: publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
    },
    challenges,
    state,
    async close() {
      server.close()
      await once(server, 'close')
      await unlink(socket).catch(() => undefined)
      await rmdir(dir)
    },
  }
}
