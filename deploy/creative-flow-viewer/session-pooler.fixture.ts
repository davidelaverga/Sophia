import assert from 'node:assert/strict'
import { X509Certificate } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import net, { type Socket } from 'node:net'
import { join } from 'node:path'
import { mock } from 'node:test'
import tls from 'node:tls'

const endpoint = 'aws-0-us-west-1.pooler.supabase.com'
const username = 'sophia_creative_flow_viewer.ikigawvpaxnvdjzzzhws'
const bare = 'sophia_creative_flow_viewer'
const certificateFingerprint =
  '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'
const sslRequest = Buffer.from('0000000804d2162f', 'hex')

async function read(socket: Socket, size: number): Promise<Buffer> {
  for (;;) {
    const data: unknown = socket.read(size)
    if (Buffer.isBuffer(data) && data.length === size) return data
    if (socket.destroyed || socket.readableEnded || data) throw new Error('Incomplete fixture PostgreSQL frame')
    await Promise.race([once(socket, 'readable'), once(socket, 'close')])
  }
}

async function sessionStartup(incoming: Socket, database: URL) {
  const length = (await read(incoming, 4)).readUInt32BE()
  assert.ok(length >= 10 && length <= 2048)
  const startup = await read(incoming, length - 4)
  assert.equal(startup.readUInt32BE(), 196608)
  const terms = startup.subarray(4).toString('utf8').split('\0')
  assert.deepEqual(terms.splice(-2), ['', ''])
  const fields = new Map<string, string>()
  for (let i = 0; i < terms.length; i += 2) {
    const name = terms[i]
    const value = terms[i + 1]
    assert.ok(name && value !== undefined)
    fields.set(name, value)
  }
  assert.deepEqual([fields.get('user'), fields.get('database')], [username, 'postgres'])
  fields.set('user', bare)
  fields.set('database', database.pathname.slice(1))
  // The viewer must set transaction-local controls even when startup settings are discarded.
  fields.delete('options')
  fields.delete('statement_timeout')
  const payload = Buffer.from([...fields].flat().join('\0') + '\0\0')
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + payload.length)
  header.writeUInt32BE(196608, 4)
  return Buffer.concat([header, payload])
}

function fixtureSockets() {
  const sockets = new Set<Socket>()
  return {
    hold(socket: Socket) {
      sockets.add(socket)
      socket.setTimeout(20_000, () => socket.destroy())
      socket.once('close', () => sockets.delete(socket))
      socket.on('error', () => {})
    },
    close() {
      for (const socket of sockets) socket.destroy()
    },
  }
}

function redirectTestClient(port: number, ca: Buffer) {
  const originalConnect: unknown = Object.getOwnPropertyDescriptor(net.Socket.prototype, 'connect')?.value
  assert.ok(typeof originalConnect === 'function')
  const tcp = mock.method(net.Socket.prototype, 'connect', function (this: Socket, ...args: unknown[]) {
    let target = args
    if (args[1] === endpoint) {
      assert.equal(Number(args[0]), 5432)
      target = [port, '127.0.0.1']
    }
    const socket: unknown = Reflect.apply(originalConnect, this, target)
    assert.ok(socket instanceof net.Socket)
    return socket
  })
  const originalTls = tls.connect
  const transport = mock.method(tls, 'connect', function (...args: unknown[]) {
    const options = args[0]
    if (options && typeof options === 'object' && 'servername' in options && options.servername === endpoint) {
      assert.ok('rejectUnauthorized' in options && options.rejectUnauthorized === true)
      assert.ok('ca' in options && typeof options.ca === 'string')
      assert.equal(new X509Certificate(options.ca).fingerprint256, certificateFingerprint)
      // Preserve hostname verification with the isolated CA only at the fixture socket.
      args[0] = { ...options, ca }
    }
    const socket: unknown = Reflect.apply(originalTls, tls, args)
    assert.ok(socket instanceof tls.TLSSocket)
    return socket
  })
  return () => {
    tcp.mock.restore()
    transport.mock.restore()
  }
}

/** Test-only emulator for the documented single startup mapping. All sockets are loopback. */
export async function sessionPoolerFixture(database: URL, directory: string) {
  assert.equal(database.hostname, '127.0.0.1')
  const [ca, cert, key] = await Promise.all(
    ['ca.crt', 'server.crt', 'server.key'].map((name) => readFile(join(directory, name))),
  )
  assert.ok(ca && cert && key)
  const context = tls.createSecureContext({ cert, key })
  const sockets = fixtureSockets()
  const negotiated: Array<{ user: string; database: string }> = []
  async function relay(client: Socket) {
    assert.deepEqual(await read(client, 8), sslRequest)
    client.write('S')
    const incoming = new tls.TLSSocket(client, { isServer: true, secureContext: context })
    sockets.hold(incoming)
    const startup = await sessionStartup(incoming, database)
    negotiated.push({ user: username, database: 'postgres' })
    const outgoing = net.connect(Number(database.port), database.hostname)
    sockets.hold(outgoing)
    await once(outgoing, 'connect')
    outgoing.write(sslRequest)
    assert.equal((await read(outgoing, 1)).toString(), 'S')
    const upstream = tls.connect({
      socket: outgoing,
      ca,
      rejectUnauthorized: true,
      checkServerIdentity: (_hostname, peer) => tls.checkServerIdentity('127.0.0.1', peer),
    })
    sockets.hold(upstream)
    await once(upstream, 'secureConnect')
    upstream.write(startup)
    incoming.pipe(upstream).pipe(incoming)
    incoming.once('close', () => upstream.destroy())
    upstream.once('close', () => incoming.destroy())
  }
  const failures: unknown[] = []
  const server = net.createServer((socket) => {
    sockets.hold(socket)
    void relay(socket).catch((error: unknown) => {
      failures.push(error)
      socket.destroy()
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const restore = redirectTestClient(address.port, ca)
  return {
    binding: `postgresql://${username}:${database.password}@${endpoint}:5432/postgres`,
    negotiated,
    async close() {
      restore()
      sockets.close()
      await new Promise<void>((done) => server.close(() => done()))
      assert.deepEqual(failures, [])
    },
  }
}
