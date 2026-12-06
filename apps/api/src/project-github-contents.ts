import { createHash } from 'node:crypto'
import { get, type IncomingMessage } from 'node:http'
import type { GitHubContentsWorkSource } from '@sophia/persistence'
import type { GitHubSourceRead } from './synthetic-github-source.ts'

export const pinnedGitHubContentsTarget = {
  repositoryId: '1386374983',
  repository: 'davidelaverga/Sophia',
  commitSha: '6e06ddd870221dc0360d807a664ad8193578eb2a',
  path: 'apps/studio/src/api/conversation.ts',
  startLine: 28,
  endLine: 34,
  blobSha: '5002090855b58bd0212c14b846b7f8a8b743e148',
  byteLength: 1651,
} as const

export const loopbackContentsProvider = 'github_contents_loopback_v1'
export const publicContentsProvider = 'github_contents_public_https_v1'
const maxFileBytes = 12 * 1024
const maxResponseBytes = 24 * 1024

export interface GitHubContentsScope {
  projectId: string
  actorId: string
  conversationId: string
}

export type GitHubContentsPurpose = (
  { kind: 'retrieval'; inputId: string } | { kind: 'reopen'; answerId: string; initialFetchedAt: string }
) &
  GitHubContentsScope

export interface ProjectGitHubContents {
  provider: GitHubContentsWorkSource['provider']
  read(source: GitHubContentsWorkSource, purpose: GitHubContentsPurpose): Promise<GitHubSourceRead>
}

type ContentsRequest = (url: URL, signal: AbortSignal) => Promise<IncomingMessage>

export function gitBlobSha(bytes: Buffer): string {
  return createHash('sha1')
    .update(`blob ${String(bytes.length)}\0`)
    .update(bytes)
    .digest('hex')
}

export function isPinnedGitHubContentsSource(source: GitHubContentsWorkSource): boolean {
  const target = pinnedGitHubContentsTarget
  return (
    source.repositoryId === target.repositoryId &&
    source.repository === target.repository &&
    source.commitSha === target.commitSha &&
    source.path === target.path &&
    source.startLine === target.startLine &&
    source.endLine === target.endLine &&
    source.blobSha === target.blobSha
  )
}

export function githubContentsPath({
  repositoryId,
  path,
  commitSha,
}: Pick<GitHubContentsWorkSource, 'repositoryId' | 'path' | 'commitSha'>): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  return `/repositories/${repositoryId}/contents/${encoded}?ref=${commitSha}`
}

function loopbackOrigin(origin: string): URL {
  // Reject names, alternate IP spellings, non-HTTP origins, credentials and path/query overrides.
  if (!/^http:\/\/127[.]0[.]0[.]1:[0-9]{1,5}\/?$/u.test(origin))
    throw new Error('GitHub Contents requires a literal IPv4 loopback origin with a private test port')
  const url = new URL(origin)
  if (Number(url.port) < 1024) throw new Error('Expected an unprivileged GitHub Contents test port')
  return url
}

function requestContents(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    // Node HTTP neither follows Location nor consumes proxy environment with a one-use agent.
    const request = get(url, { agent: false, signal, headers: { accept: 'application/vnd.github+json' } }, resolve)
    request.once('error', reject)
  })
}

async function readContentsResponse(response: IncomingMessage): Promise<unknown> {
  const media = response.headers['content-type']?.split(';')[0]
  if (media !== 'application/json' && media !== 'application/vnd.github+json') return null
  const parts: Buffer[] = []
  let length = 0
  for await (const chunk of response.iterator()) {
    if (!Buffer.isBuffer(chunk)) return null
    length += chunk.length
    if (length > maxResponseBytes) return null
    parts.push(chunk)
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts, length)))
}

function isBoundedSize(size: unknown): size is number {
  return typeof size === 'number' && Number.isSafeInteger(size) && size >= 1 && size <= maxFileBytes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isContentsFile(value: unknown): value is { content: string; path: string; sha: string; size: number } {
  return (
    isRecord(value) &&
    value.type === 'file' &&
    value.encoding === 'base64' &&
    typeof value.content === 'string' &&
    typeof value.path === 'string' &&
    typeof value.sha === 'string' &&
    isBoundedSize(value.size)
  )
}

function boundedExcerpt(value: unknown, source: GitHubContentsWorkSource): string | null {
  if (!isContentsFile(value) || value.path !== source.path || value.sha !== source.blobSha) return null
  const content = value.content.replaceAll(/[\r\n]/gu, '')
  const bytes = Buffer.from(content, 'base64')
  if (bytes.length !== value.size || bytes.toString('base64') !== content || gitBlobSha(bytes) !== source.blobSha)
    return null
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (text.includes('\0')) return null
  const lines = text.split(/\r?\n/u)
  if (text.endsWith('\n')) lines.pop()
  const excerpt = lines.slice(source.startLine - 1, source.endLine).join('\n')
  return lines.length >= source.endLine && excerpt.trim() && Buffer.byteLength(excerpt) <= maxFileBytes ? excerpt : null
}

function contentsHttpFailure(response: IncomingMessage): GitHubSourceRead | null {
  const { statusCode, headers } = response
  if (statusCode === 429 || (statusCode === 403 && headers['x-ratelimit-remaining'] === '0'))
    return { status: 'unavailable', reason: 'rate_limited' }
  if (statusCode === 401 || statusCode === 403) return { status: 'unavailable', reason: 'provider_denied' }
  if (statusCode !== 200 || headers['content-encoding'])
    return { status: 'unavailable', reason: 'unsupported_reference' }
  return null
}

export async function readPinnedGitHubContents(
  url: URL,
  source: GitHubContentsWorkSource,
  request: ContentsRequest,
  timeoutMs: number,
): Promise<GitHubSourceRead> {
  if (!isPinnedGitHubContentsSource(source)) return { status: 'denied' }
  const signal = AbortSignal.timeout(timeoutMs)
  let response: IncomingMessage | undefined
  try {
    response = await request(url, signal)
    const failure = contentsHttpFailure(response)
    if (failure) return failure
    const excerpt = boundedExcerpt(await readContentsResponse(response), source)
    if (!excerpt) return { status: 'unavailable', reason: 'unsupported_reference' }
    const { connectionId, repositoryId, repository, commitSha, path, startLine, endLine, blobSha } = source
    return {
      status: 'verified',
      receipt: {
        provider: source.provider,
        connectionId,
        repositoryId,
        commitSha,
        path,
        startLine,
        endLine,
        blobSha,
        fetchedAt: new Date().toISOString(),
        httpStatus: 200,
        permalink: `https://github.com/${repository}/blob/${commitSha}/${path}#L${String(startLine)}-L${String(endLine)}`,
      },
      excerpt,
    }
  } catch {
    return { status: 'unavailable', reason: signal.aborted ? 'timeout' : 'unsupported_reference' }
  } finally {
    response?.destroy()
  }
}

export function createLoopbackGitHubContents(origin: string): ProjectGitHubContents {
  const base = loopbackOrigin(origin)
  return {
    provider: loopbackContentsProvider,
    read: (source) =>
      readPinnedGitHubContents(new URL(githubContentsPath(source), base), source, requestContents, 1500),
  }
}
