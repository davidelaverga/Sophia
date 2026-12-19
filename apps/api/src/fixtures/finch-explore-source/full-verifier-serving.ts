import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type pg from 'pg'
import { finchClient, type startFinchBackend, type ServedFinch } from './full-verifier-app.ts'
import { createServingCheckout, type VerifierCheckout } from './full-verifier-checkout.ts'

async function localTls(root: string) {
  const config = join(root, 'fixture-tls.cnf')
  const cert = join(root, 'fixture-cert.pem')
  const key = join(root, 'fixture-key.pem')
  await writeFile(
    config,
    '[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN=Finch disposable fixture\n[ext]\nsubjectAltName=IP:127.0.0.1\n',
  )
  execFileSync(
    'openssl',
    [
      'req',
      '-new',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-config',
      config,
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  )
  return { cert: await readFile(cert), key: await readFile(key) }
}

export async function createVerifierServing(checkout: VerifierCheckout, owner: pg.Pool) {
  const tls = await localTls(checkout.root)
  let live: ServedFinch | undefined
  let port = 0
  let reviewCount = 0

  async function open(generation: 1 | 2 | 'source', requestedPort: number) {
    const label = generation === 'source' ? 'source-' + String(++reviewCount) : String(generation)
    const cwd = await createServingCheckout(checkout, 'served-' + label)
    const entry = join(cwd, 'finch-backend.ts')
    await writeFile(
      join(cwd, 'finch-serving.json'),
      JSON.stringify({
        environment: generation === 'source' ? 'source-review-fixture' : 'disposable-finch',
        deploymentId: 'fixture-generation-' + label,
        storage:
          generation === 'source' ? 'finch_fixture_source' : generation === 1 ? 'finch_fixture_v1' : 'finch_fixture_v2',
      }),
    )
    if (generation === 2) {
      // The second deployed artifact serves a different build header without changing the domain rules.
      const original = await readFile(entry, 'utf8')
      const replaced = original.replace(
        "const assembly = 'fixture-build-original'",
        "const assembly = 'fixture-build-replacement'",
      )
      assert.notEqual(replaced, original)
      await writeFile(entry, replaced)
    }
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- entry is the staged test module, loaded from its serving checkout to measure the executed bytes.
    const backend: { startFinchBackend: typeof startFinchBackend } = await import(pathToFileURL(entry).href)
    const server = await backend.startFinchBackend(owner, tls, requestedPort)
    return { server, client: finchClient(server.origin, tls.cert) }
  }

  async function start(generation: 1 | 2) {
    await live?.close()
    live = undefined
    const active = await open(generation, port)
    live = active.server
    port = Number(new URL(live.origin).port)
    return active
  }

  return {
    start,
    openSource: () => open('source', 0),
    close: async () => {
      await live?.close()
    },
  }
}
