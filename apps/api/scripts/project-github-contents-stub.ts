// The private local stub serves the canonical Git blob using the GitHub Contents file response.
import { execFileSync } from 'node:child_process'
import { createServer, type ServerResponse } from 'node:http'
import { githubContentsPath, gitBlobSha, pinnedGitHubContentsTarget } from '../src/project-github-contents.ts'

export type ContentsStubMode =
  'normal' | 'forbidden' | 'rate_limit' | 'stall' | 'redirect' | 'changed_blob' | 'oversize'

export interface ContentsStubRequest {
  method: 'GET' | 'other'
  path: string | null
  status: number | null
  at: string
}

export function readPinnedGitBlob(): Buffer {
  const { commitSha, path, blobSha, byteLength } = pinnedGitHubContentsTarget
  const blob = execFileSync('git', ['cat-file', 'blob', `${commitSha}:${path}`], { maxBuffer: 12 * 1024 })
  if (blob.length !== byteLength || gitBlobSha(blob) !== blobSha)
    throw new Error('The local pinned Git blob did not verify')
  return blob
}

function respond(response: ServerResponse, mode: ContentsStubMode, body: string, contentsPath: string): number | null {
  switch (mode) {
    case 'forbidden':
      response.writeHead(403).end()
      return 403
    case 'rate_limit':
      response.writeHead(403, { 'x-ratelimit-remaining': '0' }).end()
      return 403
    case 'stall':
      break
    case 'redirect':
      response.writeHead(302, { location: contentsPath }).end()
      return 302
    case 'normal':
    case 'changed_blob':
    case 'oversize':
      response.writeHead(200, { 'content-type': 'application/json' }).end(body)
      return 200
  }
  return null
}

function wireBody(bytes: Buffer): string {
  const { path, blobSha } = pinnedGitHubContentsTarget
  return JSON.stringify({
    type: 'file',
    encoding: 'base64',
    name: path.split('/').at(-1),
    path,
    sha: blobSha,
    size: bytes.length,
    content: (bytes.toString('base64').match(/.{1,60}/gu) ?? []).join('\n') + '\n',
  })
}

export async function servePinnedGitHubContents(
  observe: (event: ContentsStubRequest) => void,
  mode: () => ContentsStubMode = () => 'normal',
) {
  const contentsPath = githubContentsPath(pinnedGitHubContentsTarget)
  const bodies = {
    normal: wireBody(readPinnedGitBlob()),
    changed_blob: wireBody(Buffer.from('Different bytes under the same claimed blob ID.')),
    oversize: wireBody(Buffer.alloc(25 * 1024)),
  }
  const server = createServer((request, response) => {
    const expected = request.method === 'GET' && request.url === contentsPath && !request.headers.authorization
    const action = mode()
    const status = expected
      ? respond(
          response,
          action,
          bodies[action === 'changed_blob' || action === 'oversize' ? action : 'normal'],
          contentsPath,
        )
      : 404
    if (!expected) response.writeHead(404).end()
    observe({
      method: request.method === 'GET' ? 'GET' : 'other',
      path: request.url === contentsPath ? contentsPath : null,
      status,
      at: new Date().toISOString(),
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Expected the GitHub Contents stub to listen on IPv4 loopback')
  }
  return {
    origin: `http://127.0.0.1:${String(address.port)}`,
    close: async () => {
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    },
  }
}
