import assert from 'node:assert/strict'
import http from 'node:http'
import https from 'node:https'
import type { TestContext } from 'node:test'
import { checkServerIdentity } from 'node:tls'

export interface ObservedResponsesRequest {
  readonly body: string
  readonly headers: http.IncomingHttpHeaders
}

/** Tests replace only the socket destination. The production adapter constructs the HTTPS request. */
export async function loopbackResponses(
  t: TestContext,
  reply: (response: http.ServerResponse, request: ObservedResponsesRequest) => void,
) {
  const observed: ObservedResponsesRequest[] = []
  const server = http.createServer((request, response) => {
    assert.equal(request.method, 'POST')
    assert.equal(request.url, '/v1/responses')
    request.setEncoding('utf8')
    let body = ''
    request.on('data', (chunk: string) => {
      body += chunk
    })
    request.on('end', () => {
      const current = { body, headers: request.headers }
      observed.push(current)
      reply(response, current)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.closeAllConnections()
    return new Promise<void>((resolve) => server.close(() => resolve()))
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const dial = t.mock.method(
    https,
    'request',
    (options: https.RequestOptions, receive: (response: http.IncomingMessage) => void) => {
      assert.equal(options.protocol, 'https:')
      assert.equal(options.hostname, 'api.openai.com')
      assert.equal(options.servername, 'api.openai.com')
      assert.equal(options.port, 443)
      assert.equal(options.path, '/v1/responses')
      assert.equal(options.rejectUnauthorized, true)
      assert.equal(options.checkServerIdentity, checkServerIdentity)
      assert.ok(options.agent instanceof https.Agent)
      assert.deepEqual(options.agent.options.proxyEnv, undefined)
      return http.request(
        {
          hostname: '127.0.0.1',
          port: address.port,
          path: options.path,
          method: options.method,
          signal: options.signal,
          headers: options.headers,
          agent: false,
        },
        receive,
      )
    },
  )
  return { observed, dial }
}
