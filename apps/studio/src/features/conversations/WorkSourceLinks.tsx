import type { ConversationMessage, WorkGitHubSourceReceipt, WorkSourceReceipts } from '@sophia/contracts'
import { routePath } from '../../app/route.ts'
import { KNOWLEDGE_WORK } from '../../app/vision.ts'
import { passageLink } from '../artifacts/passage-link.ts'

/** The receipt's link must name its own immutable GitHub coordinates. */
export function githubSourceHref(receipt: WorkGitHubSourceReceipt): string | null {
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

export function WorkMessageEvidence({ message, projectId }: { message: ConversationMessage; projectId: string }) {
  if (message.withdrawn || message.text === null) return null
  if (message.author === 'sophia' && message.replyTo && message.sourceReceipts) {
    return <WorkSourceLinks receipts={message.sourceReceipts} projectId={projectId} />
  }
  if (!KNOWLEDGE_WORK) return null
  if (message.ask?.state === 'pending') return <p className="conv-ask-ended">Accepted · Waiting for Sophia</p>
  if (message.ask?.state === 'running') return <p className="conv-ask-ended">Sophia is checking the sources…</p>
  return null
}

function WorkSourceLinks({ receipts, projectId }: { receipts: WorkSourceReceipts; projectId: string }) {
  const { knowledge, github } = receipts
  if (knowledge.projectId !== projectId) return null
  const report = { artifactId: knowledge.artifactId, versionId: knowledge.artifactVersionId }
  const route = routePath({ projectId, view: 'knowledge' })
  const knowledgeHref = passageLink(
    { origin: window.location.origin, pathname: route, search: '', hash: '' },
    report,
    knowledge.locator,
  )
  const githubHref = githubSourceHref(github)
  const lines = github.startLine === github.endLine ? String(github.startLine) : `${github.startLine}–${github.endLine}`
  return (
    <ul className="work-source-links" aria-label="Sources for this answer">
      <li>
        <a href={knowledgeHref}>Knowledge passage</a>
      </li>
      <li>
        {githubHref ? (
          <a href={githubHref} target="_blank" rel="noopener noreferrer">
            GitHub fixture · {github.path} · lines {lines}
          </a>
        ) : (
          <span>GitHub citation unavailable</span>
        )}
        <span className="work-source-commit">{github.commitSha}</span>
      </li>
    </ul>
  )
}
