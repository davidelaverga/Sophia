import type {
  ConversationMessage,
  WorkGitHubSourceReceipt,
  WorkSourceExcerpt,
  WorkSourceReceipts,
} from '@sophia/contracts'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../../api/client.ts'
import { readWorkSourceExcerpt } from '../../api/knowledge-work.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { routePath } from '../../app/route.ts'
import { KNOWLEDGE_WORK } from '../../app/vision.ts'
import { passageLink } from '../artifacts/passage-link.ts'
import { listKey, messagesKey, NOT_ASSESSED, type ReadPages } from './conversation-list.ts'
import { setListsData } from './list-data.ts'

const GITHUB_PRESENTATION = {
  synthetic_github_v1: { label: 'GitHub fixture', title: 'GitHub fixture source', transport: null },
  github_contents_loopback_v1: {
    label: 'GitHub source',
    title: 'GitHub source',
    transport: 'Local GitHub Contents simulation',
  },
  github_contents_public_https_v1: {
    label: 'Public GitHub source',
    title: 'Public GitHub source',
    transport: 'Anonymous GitHub Contents HTTPS read',
  },
} satisfies Record<WorkGitHubSourceReceipt['provider'], { label: string; title: string; transport: string | null }>

/** The receipt's link must name its own immutable GitHub coordinates. */
function githubSourceHref(receipt: WorkGitHubSourceReceipt): string | null {
  const { permalink, commitSha, path, startLine, endLine } = receipt
  try {
    const url = new URL(permalink)
    const lines = startLine === endLine ? `#L${startLine}` : `#L${startLine}-L${endLine}`
    if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash !== lines)
      return null
    if (!matchesSource(url.pathname, commitSha, path)) return null
    return url.href
  } catch {
    return null
  }
}

function matchesSource(urlPath: string, commitSha: string, path: string): boolean {
  const [, owner, repo, blob, sha, ...parts] = urlPath.split('/')
  const slug = /^[a-z0-9_.-]+$/iu
  if (!owner || !repo || !slug.test(owner) || !slug.test(repo) || blob !== 'blob' || sha !== commitSha) return false
  return parts.map((part) => decodeURIComponent(part)).join('/') === path
}

interface WorkLocation {
  identity: Identity
  projectId: string
  conversationId: string
}

export type OpenWorkSource = (answerId: string, receipt: WorkGitHubSourceReceipt) => void

export function WorkMessageEvidence({
  message,
  projectId,
  onReadSource,
}: {
  message: ConversationMessage
  projectId: string
  onReadSource: OpenWorkSource
}) {
  if (message.withdrawn || message.text === null) return null
  if (message.author === 'sophia' && message.replyTo && message.sourceReceipts) {
    return (
      <WorkSourceLinks
        receipts={message.sourceReceipts}
        projectId={projectId}
        onReadSource={(receipt) => onReadSource(message.id, receipt)}
      />
    )
  }
  if (!KNOWLEDGE_WORK) return null
  if (message.ask?.state === 'pending')
    return (
      <p className="conv-ask-ended" role="status">
        Accepted · Waiting for Sophia
      </p>
    )
  if (message.ask?.state === 'running')
    return (
      <p className="conv-ask-ended" role="status">
        Sophia is checking the sources…
      </p>
    )
  return null
}

function WorkSourceLinks({
  receipts,
  projectId,
  onReadSource,
}: {
  receipts: WorkSourceReceipts
  projectId: string
  onReadSource: (receipt: WorkGitHubSourceReceipt) => void
}) {
  const { knowledge, github } = receipts
  if (knowledge.projectId !== projectId) return null
  const report = { artifactId: knowledge.artifactId, versionId: knowledge.artifactVersionId }
  const route = routePath({ projectId, view: 'knowledge' })
  const knowledgeHref = passageLink(
    { origin: window.location.origin, pathname: route, search: '', hash: '' },
    report,
    knowledge.locator,
    { keepOnReload: true },
  )
  return (
    <ul className="work-source-links" aria-label="Sources for this answer">
      <li>
        <a href={knowledgeHref}>Knowledge passage</a>
      </li>
      {github && (
        <li>
          {hasGitHubProvenance(github) && githubSourceHref(github) ? (
            <button type="button" className="text-button" onClick={() => onReadSource(github)}>
              {GITHUB_PRESENTATION[github.provider].label} · {github.path} · lines {linesOf(github)}
            </button>
          ) : (
            <span>GitHub citation unavailable</span>
          )}
        </li>
      )}
    </ul>
  )
}

type ExcerptRead =
  { state: 'loading' } | { state: 'denied' | 'unavailable' } | { state: 'ready'; data: WorkSourceExcerpt }

const linesOf = (github: WorkGitHubSourceReceipt): string =>
  github.startLine === github.endLine ? String(github.startLine) : `${github.startLine}–${github.endLine}`

function hasGitHubProvenance(github: WorkGitHubSourceReceipt): boolean {
  return (
    github.provider === 'synthetic_github_v1' ||
    (github.connectionId !== undefined && github.blobSha !== undefined && github.httpStatus === 200)
  )
}

/** The API conceals revoked access as a lost source. Fence both views before asking again. */
export function refreshAfterSourceRefusal(client: QueryClient, work: WorkLocation): void {
  const account = accountOf(work.identity)
  const history = { queryKey: messagesKey(work.conversationId, account), exact: true }
  const list = { queryKey: listKey(work.projectId, account), exact: true }
  void client.cancelQueries(history, { revert: false, silent: true })
  void client.cancelQueries(list, { revert: false, silent: true })
  const thread = client.getQueryCache().find<ReadPages<ConversationMessage>>(history)
  const data = thread?.state.data
  if (data) {
    const pages = data.pages.map((page) => ({
      ...page,
      messages: page.messages.filter((message) => !message.sourceReceipts),
    }))
    thread.setState({ data: { ...data, pages } })
  }
  setListsData(client, list.queryKey, (value) => ({
    ...value,
    conversations: value.conversations.map((row) =>
      row.id === work.conversationId
        ? {
            ...row,
            summary: null,
            summaryCoverage: NOT_ASSESSED,
            lastMessage: row.lastMessage?.author === 'sophia' ? null : row.lastMessage,
          }
        : row,
    ),
  }))
  void client.invalidateQueries(history)
  void client.invalidateQueries(list)
}

const sourceRefusal = (error: unknown) =>
  error instanceof ApiError &&
  (error.code === 'not_found' || error.status === 401 || error.status === 403 || error.status === 404)

export function useWorkSource(work: WorkLocation, messages: readonly ConversationMessage[]) {
  const client = useQueryClient()
  const [read, setRead] = useState<{
    answerId: string
    provider: WorkGitHubSourceReceipt['provider']
    result: ExcerptRead
  } | null>(null)
  const inFlight = useRef<AbortController | null>(null)
  useEffect(() => () => inFlight.current?.abort(), [])
  const close = () => {
    inFlight.current?.abort()
    inFlight.current = null
    setRead(null)
  }
  const open: OpenWorkSource = (answerId, receipt) => {
    if (inFlight.current) return
    const controller = new AbortController()
    inFlight.current = controller
    const show = (result: ExcerptRead) => setRead({ answerId, provider: receipt.provider, result })
    show({ state: 'loading' })
    void readWorkSourceExcerpt(work.identity.token, work.conversationId, answerId, receipt, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) show({ state: 'ready', data })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        const refused = sourceRefusal(error)
        show({ state: refused ? 'denied' : 'unavailable' })
        if (refused) refreshAfterSourceRefusal(client, work)
      },
    )
  }
  const stillServed = read && messages.some((message) => message.id === read.answerId && message.sourceReceipts?.github)
  useEffect(() => {
    if (!read || stillServed || read.result.state === 'denied') return
    inFlight.current?.abort()
    setRead({ ...read, result: { state: 'denied' } })
  }, [read, stillServed])
  const sheet =
    read &&
    createPortal(
      <Sheet
        id="work-github-excerpt"
        title={GITHUB_PRESENTATION[read.provider].title}
        onClose={close}
        returnTo={() => document.querySelector<HTMLElement>('.conv-open .conv-head h3')}
      >
        <ExcerptContents read={stillServed ? read.result : { state: 'denied' }} />
      </Sheet>,
      document.body,
    )
  return { open, sheet }
}

function ExcerptContents({ read }: { read: ExcerptRead }) {
  if (read.state === 'loading') return <p role="status">Reading the saved source…</p>
  if (read.state === 'denied') return <p role="alert">This saved source can no longer be read.</p>
  if (read.state !== 'ready') return <p role="alert">This saved source is unavailable. Close and try again.</p>
  const { github, excerpt } = read.data
  const { transport } = GITHUB_PRESENTATION[github.provider]
  return (
    <div className="work-source-excerpt">
      {transport && (
        <p>
          {transport} · HTTP {github.httpStatus}
        </p>
      )}
      <p>
        {github.path} · lines {linesOf(github)}
      </p>
      <dl>
        <dt>Commit</dt>
        <dd>
          <code>{github.commitSha}</code>
        </dd>
        {transport && (
          <>
            <dt>Git blob</dt>
            <dd>
              <code>{github.blobSha}</code>
            </dd>
            <dt>Retrieved</dt>
            <dd>
              <time dateTime={github.fetchedAt}>{github.fetchedAt}</time>
            </dd>
          </>
        )}
        <dt>{transport ? 'GitHub permalink' : 'Fixture permalink'}</dt>
        <dd>
          <code>{github.permalink}</code>
        </dd>
      </dl>
      <pre aria-label="Source excerpt">
        <code>{excerpt}</code>
      </pre>
    </div>
  )
}
