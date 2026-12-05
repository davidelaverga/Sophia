import type { ConversationMessage, WorkGitHubSourceReceipt, WorkSourceReceipts } from '@sophia/contracts'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../../api/client.ts'
import { readWorkSourceExcerpt, type WorkSourceExcerpt } from '../../api/knowledge-work.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { routePath } from '../../app/route.ts'
import { KNOWLEDGE_WORK } from '../../app/vision.ts'
import { passageLink } from '../artifacts/passage-link.ts'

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

export function WorkMessageEvidence({ message, work }: { message: ConversationMessage; work: WorkLocation }) {
  if (message.withdrawn || message.text === null) return null
  if (message.author === 'sophia' && message.replyTo && message.sourceReceipts) {
    return <WorkSourceLinks receipts={message.sourceReceipts} work={work} answerId={message.id} />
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
  work,
  answerId,
}: {
  receipts: WorkSourceReceipts
  work: WorkLocation
  answerId: string
}) {
  const { projectId } = work
  const { knowledge, github } = receipts
  if (knowledge.projectId !== projectId) return null
  const report = { artifactId: knowledge.artifactId, versionId: knowledge.artifactVersionId }
  const route = routePath({ projectId, view: 'knowledge' })
  const knowledgeHref = passageLink(
    { origin: window.location.origin, pathname: route, search: '', hash: '' },
    report,
    knowledge.locator,
  )
  return (
    <ul className="work-source-links" aria-label="Sources for this answer">
      <li>
        <a href={knowledgeHref}>Knowledge passage</a>
      </li>
      <li>
        <WorkGitHubSource work={work} answerId={answerId} receipt={github} />
      </li>
    </ul>
  )
}

type ExcerptRead =
  { state: 'loading' } | { state: 'denied' | 'unavailable' } | { state: 'ready'; data: WorkSourceExcerpt }

const linesOf = (github: WorkGitHubSourceReceipt): string =>
  github.startLine === github.endLine ? String(github.startLine) : `${github.startLine}–${github.endLine}`

function WorkGitHubSource({
  work,
  answerId,
  receipt,
}: {
  work: WorkLocation
  answerId: string
  receipt: WorkGitHubSourceReceipt
}) {
  const [read, setRead] = useState<ExcerptRead | null>(null)
  const inFlight = useRef<AbortController | null>(null)
  useEffect(() => () => inFlight.current?.abort(), [])
  const close = () => {
    inFlight.current?.abort()
    inFlight.current = null
    setRead(null)
  }
  const open = () => {
    if (inFlight.current) return
    const controller = new AbortController()
    inFlight.current = controller
    setRead({ state: 'loading' })
    void readWorkSourceExcerpt(work.identity.token, work.conversationId, answerId, receipt, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setRead({ state: 'ready', data })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        const denied = error instanceof ApiError && (error.status === 401 || error.status === 403)
        setRead({ state: denied ? 'denied' : 'unavailable' })
      },
    )
  }
  if (!githubSourceHref(receipt)) return <span>GitHub citation unavailable</span>
  return (
    <>
      <button type="button" className="text-button" onClick={open}>
        GitHub fixture · {receipt.path} · lines {linesOf(receipt)}
      </button>
      {read &&
        createPortal(
          <Sheet id="work-github-excerpt" title="GitHub fixture source" onClose={close}>
            <ExcerptContents read={read} />
          </Sheet>,
          document.body,
        )}
    </>
  )
}

function ExcerptContents({ read }: { read: ExcerptRead }) {
  if (read.state === 'loading') return <p role="status">Reading the saved source…</p>
  if (read.state === 'denied') return <p role="alert">You no longer have permission to read this source.</p>
  if (read.state !== 'ready') return <p role="alert">This saved source is unavailable. Close and try again.</p>
  const { github, excerpt } = read.data
  return (
    <div className="work-source-excerpt">
      <p>
        {github.path} · lines {linesOf(github)}
      </p>
      <dl>
        <dt>Commit</dt>
        <dd>
          <code>{github.commitSha}</code>
        </dd>
        <dt>Fixture permalink</dt>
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
