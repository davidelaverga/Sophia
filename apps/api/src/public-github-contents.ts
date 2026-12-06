import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import https from 'node:https'
import { join } from 'node:path'
import type { GitHubContentsWorkSource } from '@sophia/persistence'
import {
  isPinnedGitHubContentsSource,
  pinnedGitHubContentsTarget,
  publicContentsProvider,
  readPinnedGitHubContents,
  type GitHubContentsPurpose,
  type GitHubContentsScope,
  type ProjectGitHubContents,
} from './project-github-contents.ts'
import type { GitHubSourceRead } from './synthetic-github-source.ts'

const target = pinnedGitHubContentsTarget
const contentsUrl = `https://api.github.com/repos/${target.repository}/contents/${target.path}?ref=${target.commitSha}`
export const publicContentsProjectTitle = 'SOPHIA-MELIH-SYN-01'
export const publicContentsRoute = 'local-public-github-contents-work'

export interface PublicContentsBinding extends GitHubContentsScope {
  connectionId: string
}

export interface PublicContentsPilot {
  auditDirectory: string
  binding: PublicContentsBinding
}

function syncDirectory(directory: string) {
  const descriptor = openSync(directory, 'r')
  try {
    fsyncSync(descriptor)
  } finally {
    closeSync(descriptor)
  }
}

function writeOnce(directory: string, name: string, record: object) {
  writeFileSync(join(directory, name + '.json'), JSON.stringify(record) + '\n', {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  })
  syncDirectory(directory)
}

function validateDirectory(directory: string) {
  const stats = lstatSync(directory)
  if (
    directory !== realpathSync(directory) ||
    !stats.isDirectory() ||
    (stats.mode & 0o077) !== 0 ||
    stats.uid !== process.getuid?.()
  )
    throw new Error('Public GitHub audit requires a canonical private directory')
}

type Outcome =
  | { status: 'verified'; fetchedAt: string }
  | { status: 'timeout' | 'rate_limited' | 'provider_denied' | 'unsupported_reference' | 'denied' }

function outcomeOf(result: GitHubSourceRead): Outcome {
  if (result.status === 'verified') return { status: 'verified', fetchedAt: result.receipt.fetchedAt }
  if (result.status === 'denied') return { status: 'denied' }
  if (result.reason === 'no_supporting_lines') return { status: 'unsupported_reference' }
  return { status: result.reason }
}

function verifiedInitial(directory: string, fetchedAt: string): boolean {
  try {
    const saved: unknown = JSON.parse(readFileSync(join(directory, 'retrieval-outcome.json'), 'utf8'))
    return (
      saved !== null &&
      typeof saved === 'object' &&
      'status' in saved &&
      saved.status === 'verified' &&
      'fetchedAt' in saved &&
      saved.fetchedAt === fetchedAt
    )
  } catch {
    return false
  }
}

/** A slot is allocated durably before any socket opens, with separate immutable outcome evidence. */
function claimAttempt(directory: string, purpose: GitHubContentsPurpose): boolean {
  if (purpose.kind === 'reopen' && !verifiedInitial(directory, purpose.initialFetchedAt)) return false
  try {
    writeOnce(directory, purpose.kind + '-attempt', {
      ...purpose,
      method: 'GET',
      url: contentsUrl,
      provider: publicContentsProvider,
      at: new Date().toISOString(),
    })
    return true
  } catch {
    // Includes an existing claim and interrupted/uncertain writes. Neither permits another request.
    return false
  }
}

function sameScope(binding: PublicContentsBinding, source: GitHubContentsWorkSource, purpose: GitHubContentsPurpose) {
  return (
    source.provider === publicContentsProvider &&
    source.connectionId === binding.connectionId &&
    purpose.projectId === binding.projectId &&
    purpose.actorId === binding.actorId &&
    purpose.conversationId === binding.conversationId
  )
}

const digits = (value: string | string[] | undefined) =>
  typeof value === 'string' && /^[0-9]{1,14}$/u.test(value) ? Number(value) : null

function sanitizedResponse(response: IncomingMessage) {
  const { headers, statusCode } = response
  const requestId = headers['x-github-request-id']
  return {
    httpStatus: statusCode ?? null,
    githubRequestId: typeof requestId === 'string' && /^[0-9a-f:]{1,100}$/iu.test(requestId) ? requestId : null,
    limit: digits(headers['x-ratelimit-limit']),
    remaining: digits(headers['x-ratelimit-remaining']),
    used: digits(headers['x-ratelimit-used']),
    resetEpoch: digits(headers['x-ratelimit-reset']),
    retryAfterSeconds: digits(headers['retry-after']),
  }
}

function requestPublicContents(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  if (url.href !== contentsUrl) throw new Error('Unexpected public GitHub Contents URL')
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        agent: false,
        signal,
        rejectUnauthorized: true,
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'Sophia-Local-Work-Pilot',
          'x-github-api-version': '2022-11-28',
        },
      },
      resolve,
    )
    request.once('error', reject)
  })
}

async function readOnce(
  pilot: PublicContentsPilot,
  source: GitHubContentsWorkSource,
  purpose: GitHubContentsPurpose,
): Promise<GitHubSourceRead> {
  const { binding, auditDirectory } = pilot
  if (
    !sameScope(binding, source, purpose) ||
    !isPinnedGitHubContentsSource(source) ||
    !claimAttempt(auditDirectory, purpose)
  )
    return { status: 'denied' }
  let responseMetadata: ReturnType<typeof sanitizedResponse> | null = null
  const result = await readPinnedGitHubContents(
    new URL(contentsUrl),
    source,
    async (url, signal) => {
      const response = await requestPublicContents(url, signal)
      responseMetadata = sanitizedResponse(response)
      return response
    },
    4000,
  )
  try {
    writeOnce(auditDirectory, purpose.kind + '-outcome', {
      ...outcomeOf(result),
      metadata: responseMetadata,
      at: new Date().toISOString(),
    })
    return result
  } catch {
    // The attempted slot stays consumed even if the outcome cannot be recorded.
    return { status: 'unavailable', reason: 'unsupported_reference' }
  }
}

export function createPublicGitHubContents(pilot: PublicContentsPilot): ProjectGitHubContents {
  const { auditDirectory, binding } = pilot
  validateDirectory(auditDirectory)
  writeOnce(auditDirectory, 'binding', {
    ...binding,
    projectTitle: publicContentsProjectTitle,
    provider: publicContentsProvider,
    route: publicContentsRoute,
    ...target,
    url: contentsUrl,
    requestBudget: 2,
    purposes: ['retrieval', 'reopen'],
  })
  return { provider: publicContentsProvider, read: (source, purpose) => readOnce(pilot, source, purpose) }
}
