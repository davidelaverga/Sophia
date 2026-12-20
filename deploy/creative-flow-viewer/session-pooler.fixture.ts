import assert from 'node:assert/strict'
import { X509Certificate } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import net, { type Socket } from 'node:net'
import { join } from 'node:path'
import tls from 'node:tls'
import { mock } from 'node:test'

const endpoint = 'aws-0-us-west-1.pooler.supabase.com'
const username = 'sophia_creative_flow_viewer.ikigawvpaxnvdjzzzhws'
const bare = 'sophia_creative_flow_viewer'
const certificateFingerprint =
  '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'
const sslRequest = Buffer.from('0000000804d2162f', 'hex')

async function read(socket: Socket, size: number): Promise<Buffer> {
  for (;;) {
    const data: Buffer | null = socket.read(size)
    if (data?.length === size) return data
    if (socket.destroyed || socket.readableEnded || data) throw new Error('Incomplete fixture PostgreSQL frame')
    await Promise.race([once(socket, 'readable'), once(socket, 'close')])
  }
}

/** Test-only emulator: terminate verified local TLS and map one documented startup identity to disposable PostgreSQL. */
export async function sessionPoolerFixture(database: URL, directory: string) {
  assert.equal(database.hostname, '127.0.0.1')
  const [ca, cert, key] = await Promise.all(
    ['ca.crt', 'server.crt', 'server.key'].map((name) => readFile(join(directory, name))),
  )
  const context = tls.createSecureContext({ cert, key })
  const sockets = new Set<Socket>()
  const negotiated: Array<{ user: string; database: string }> = []
  function hold(socket: Socket) {
    sockets.add(socket)
    socket.setTimeout(20_000, () => socket.destroy())
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => {})
  }
  async function relay(client: Socket) {
    const request = await read(client, 8)
    assert.deepEqual(request, sslRequest)
    client.write('S')
    const incoming = new tls.TLSSocket(client, { isServer: true, secureContext: context })
    hold(incoming)
    const length = (await read(incoming, 4)).readUInt32BE()
    assert.ok(length >= 10 && length <= 2048)
    const startup = await read(incoming, length - 4)
    assert.equal(startup.readUInt32BE(), 196608)
    const terms = startup.subarray(4).toString('utf8').split('\0')
    assert.deepEqual(terms.splice(-2), ['', ''])
    const fields = new Map<string, string>()
    for (let i = 0; i < terms.length; i += 2) fields.set(terms[i]!, terms[i + 1]!)
    assert.deepEqual([fields.get('user'), fields.get('database')], [username, 'postgres'])
    negotiated.push({ user: username, database: 'postgres' })
    fields.set('user', bare)
    fields.set('database', database.pathname.slice(1))
    // Managed Supavisor can discard client startup settings. The viewer must set transaction-local controls itself.
    fields.delete('options')
    fields.delete('statement_timeout')
    const payload = Buffer.from([...fields].flat().join('\0') + '\0\0')
    const header = Buffer.alloc(8)
    header.writeUInt32BE(8 + payload.length)
    header.writeUInt32BE(196608, 4)
    const outgoing = net.connect(Number(database.port), database.hostname)
    hold(outgoing)
    await once(outgoing, 'connect')
    outgoing.write(sslRequest)
    assert.equal((await read(outgoing, 1)).toString(), 'S')
    const upstream = tls.connect({
      socket: outgoing,
      ca,
      rejectUnauthorized: true,
      checkServerIdentity: (_hostname, peer) => tls.checkServerIdentity('127.0.0.1', peer),
    })
    hold(upstream)
    await once(upstream, 'secureConnect')
    upstream.write(Buffer.concat([header, payload]))
    incoming.pipe(upstream).pipe(incoming)
    incoming.once('close', () => upstream.destroy())
    upstream.once('close', () => incoming.destroy())
  }
  const failures: unknown[] = []
  const server = net.createServer((socket) => {
    hold(socket)
    void relay(socket).catch((error: unknown) => {
      failures.push(error)
      socket.destroy()
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const originalConnect = net.Socket.prototype.connect
  const tcp = mock.method(net.Socket.prototype, 'connect', function (this: Socket, ...args: unknown[]) {
    if (args[1] === endpoint) {
      assert.equal(Number(args[0]), 5432)
      return Reflect.apply(originalConnect, this, [address.port, '127.0.0.1'])
    }
    return Reflect.apply(originalConnect, this, args)
  })
  const originalTls = tls.connect
  const transport = mock.method(tls, 'connect', function (...args: unknown[]) {
    const options = args[0] as tls.ConnectionOptions
    if (options.servername === endpoint) {
      assert.equal(options.rejectUnauthorized, true)
      assert.equal(typeof options.ca, 'string')
      // Preserve hostname verification and substitute the deliberately isolated certificate authority only at the fixture socket.
      const supplied = options.ca as string
      assert.equal(new X509Certificate(supplied).fingerprint256, certificateFingerprint)
      return Reflect.apply(originalTls, tls, [{ ...options, ca }, ...args.slice(1)])
    }
    return Reflect.apply(originalTls, tls, args)
  })
  return {
    binding: `postgresql://${username}:${database.password}@${endpoint}:5432/postgres`,
    negotiated,
    async close() {
      tcp.mock.restore()
      transport.mock.restore()
      for (const socket of sockets) socket.destroy()
      await new Promise<void>((done) => server.close(() => done()))
      assert.deepEqual(failures, [])
    },
  }
}
