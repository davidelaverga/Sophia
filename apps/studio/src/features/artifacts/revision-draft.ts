// A revision draft and any admitted request belong to an account cache and one exact report version. A pane can go
// away while a request is live. A late reply cannot recreate an entry cleared by sign-out or attach to another version.
import { createContext, useCallback, useLayoutEffect, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import type {
  ArtifactVersion,
  DesignEditReceipt,
  DesignEditRequest,
  Membership,
  NativeTaskDetail,
} from '@sophia/contracts'
import { requestDesignEdit } from '../../api/artifacts.ts'
import { getNativeTask } from '../../api/conversation.ts'
import { currentTaskRead, stampedTaskRead, taskAuthority } from './task-detail-read.ts'
import { ApiError } from '../../api/client.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { REVISION_PART } from '../../app/revision-retention.ts'
import { stillSignedIn } from '../../app/signed-in.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { canInvite, membershipKey } from '../access/useAccess.ts'
import { fencedNow } from './report-read.ts'
import { reportVersionsKey } from './report-versions.ts'
import { readRevision, saveRevision, type Draft, type Attempt, type Revision } from './revision-tab.ts'
import {
  emptySelection,
  MOST_CHARACTERS,
  MOST_SECTIONS,
  type RevisionVersion,
  type RevisionScope,
} from './revision-target.ts'

/** A12 has no readiness read. Only evidence bound to this actor and exact route target can qualify the write. */
export interface RevisionAdmission {
  actorId: string
  projectId: string
  artifactId: string
  versionId: string
  payer: string
  cap: string
  enforcement: string
}

export const RevisionAdmissionContext = createContext<RevisionAdmission | null>(null)

export type BlockedRevision = 'retained' | 'report' | 'unverified'
const EMPTY: Draft = { state: 'draft', selection: emptySelection, instruction: '' }
type Cache = { revision: Revision; storage: 'ready' | 'page' | 'blocked' }

interface Owner {
  version: RevisionVersion
  actorId: string
  identity: Identity
}

export function exactAdmission(owner: Owner, evidence: RevisionAdmission | null): RevisionAdmission | null {
  const { actorId, version } = owner
  if (
    evidence?.actorId !== actorId ||
    evidence.projectId !== version.projectId ||
    evidence.artifactId !== version.artifactId ||
    evidence.versionId !== version.versionId
  ) {
    return null
  }
  return evidence.payer.trim() && evidence.cap.trim() && evidence.enforcement.trim() ? evidence : null
}

function tabOf(owner: Owner): HeldAt {
  const { actorId, version, identity } = owner
  return {
    account: accountOf(identity),
    part: REVISION_PART,
    project: version.projectId,
    path: [actorId, version.artifactId, version.versionId],
  }
}

const draftKey = (at: HeldAt) => [REVISION_PART, at.project, ...(at.path ?? [])] as const

/** A user action or late acknowledgement must still have this account's authority. */
function mayKeep(client: QueryClient, owner: Owner): boolean {
  const { artifactId, projectId } = owner.version
  const member = client.getQueryState<Membership>(membershipKey(projectId, owner.identity.name))
  const door = client.getQueryState(snapshotKey(projectId, owner.identity.name))?.error
  return (
    stillSignedIn(accountOf(owner.identity)) &&
    !fencedNow({ client, artifactId }) &&
    !accessRefusal(door) &&
    member?.status !== 'error' &&
    member?.data?.actorId === owner.actorId &&
    canInvite(member.data)
  )
}

function accessRefusal(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403)
}

function requestFor(
  version: RevisionVersion,
  scope: RevisionScope | null,
  revision: Revision,
): DesignEditRequest | null {
  if (scope?.kind !== 'designed_html') return null
  const selected = designSelection(revision)
  if (!selected) return null
  const sections = scope.sections.filter((section) => selected.includes(section.id)).map((section) => section.id)
  if (revision.state === 'unknown') return matchesRequest(revision.body, sections) ? revision.body : null
  if (revision.state !== 'draft') return null
  const instruction = revision.instruction.trim()
  if (sections.length !== selected.length || !withinBounds(sections, instruction)) return null
  return { versionId: version.versionId, sections, instruction }
}

function designSelection(revision: Revision): readonly string[] | null {
  if (revision.state === 'unknown') return revision.body.sections
  return revision.state === 'draft' && revision.selection.kind === 'designed_html'
    ? revision.selection.sectionIds
    : null
}

function matchesRequest(body: DesignEditRequest, sections: readonly string[]): boolean {
  return body.sections.length === sections.length && body.sections.every((id, i) => sections[i] === id)
}

function withinBounds(sections: readonly string[], instruction: string): boolean {
  return (
    sections.length > 0 &&
    sections.length <= MOST_SECTIONS &&
    instruction.length > 0 &&
    instruction.length <= MOST_CHARACTERS
  )
}

/** The reply must acknowledge this version and exactly the requested sections. */
function acknowledges(sent: DesignEditRequest, reply: DesignEditReceipt): boolean {
  return (
    reply.versionId === sent.versionId &&
    reply.sections.length === sent.sections.length &&
    sent.sections.every((id) => reply.sections.includes(id)) &&
    !reply.shell &&
    !reply.styles
  )
}

/** A refusal of a replay may describe only the replay, while the first attempt could have reached the service. */
function editFailure(err: unknown, attempt: Attempt, replay: boolean): Revision {
  if (!replay && err instanceof ApiError && err.status >= 400 && err.status < 500 && err.retry === 'never') {
    return {
      state: 'draft',
      selection: { kind: 'designed_html', sectionIds: attempt.body.sections },
      instruction: attempt.body.instruction,
      refusal: err.message,
    }
  }
  return { state: 'unknown', ...attempt }
}

async function sendRevision(owner: Owner, attempt: Attempt, replay: boolean): Promise<Revision> {
  const { body, key } = attempt
  try {
    const receipt = await requestDesignEdit(owner.identity.token, owner.version.projectId, key, body)
    return acknowledges(body, receipt)
      ? { state: 'answered', key, body, taskId: receipt.taskId, outcome: receipt.state }
      : { state: 'unknown', ...attempt }
  } catch (error: unknown) {
    return editFailure(error, attempt, replay)
  }
}

interface RevisionInput {
  owner: Owner
  scope: RevisionScope | null
  blocked: BlockedRevision | null
  visible: boolean
}

function currentVersion(client: QueryClient, owner: Owner): boolean {
  const versions = client.getQueryState<readonly ArtifactVersion[]>(
    reportVersionsKey(owner.version.artifactId, owner.identity.name),
  )
  const current = versions?.data?.[0]
  return versions?.status === 'success' && current?.state === 'stable' && current.id === owner.version.versionId
}

/** A12's same-key retry can start work, so it uses the same authorization and qualification as a fresh request. */
async function submit(client: QueryClient, { owner, scope, blocked, visible }: RevisionInput) {
  if (blocked || !visible || !mayKeep(client, owner) || !currentVersion(client, owner)) return
  const at = tabOf(owner)
  const query = draftKey(at)
  const entry = client.getQueryData<Cache>(query)
  if (entry?.storage !== 'ready') return
  const { revision } = entry
  const body = requestFor(owner.version, scope, revision)
  if (!body) return
  const replay = revision.state === 'unknown'
  const attempt = { key: replay ? revision.key : crypto.randomUUID(), body }
  const sending = { state: 'sending' as const, ...attempt }
  const next = keepAttempt(at, owner, sending, entry)
  client.setQueryData<Cache>(query, next)
  if (next.revision.state !== 'sending') return
  const result = await sendRevision(owner, attempt, replay)
  settle(client, owner, attempt, result)
}

function keepAttempt(at: HeldAt, owner: Owner, sending: Attempt & { state: 'sending' }, entry: Cache): Cache {
  const kept = readRevision(at, owner.version)
  if (kept.revision?.state === 'reference') return { revision: kept.revision, storage: 'ready' }
  if (kept.storage === 'blocked' || !sameSavedIntent(kept.revision, sending, entry.revision.state === 'unknown')) {
    return { ...entry, storage: 'blocked' }
  }
  return saveRevision(at, sending) ? { revision: sending, storage: 'ready' } : { ...entry, storage: 'page' }
}

function sameSavedIntent(
  kept: ReturnType<typeof readRevision>['revision'],
  attempt: Attempt,
  replay: boolean,
): boolean {
  if (!replay) return kept === null || kept.state === 'draft'
  return (
    kept?.state === 'unknown' &&
    kept.key === attempt.key &&
    kept.body.instruction === attempt.body.instruction &&
    matchesRequest(kept.body, attempt.body.sections)
  )
}

function settle(client: QueryClient, owner: Owner, attempt: Attempt, result: Revision) {
  const at = tabOf(owner)
  const query = draftKey(at)
  const entry = client.getQueryData<Cache>(query)
  if (entry?.revision.state !== 'sending' || entry.revision.key !== attempt.key) return
  if (!mayKeep(client, owner)) {
    // An observed refusal has already purged the entry. A transient read failure leaves the durable original intact.
    client.setQueryData<Cache>(query, { ...entry, revision: { state: 'unknown', ...attempt } })
    return
  }
  const stored = result.state === 'unknown' || saveRevision(at, result)
  client.setQueryData<Cache>(query, { revision: result, storage: stored ? 'ready' : 'page' })
}

function keepEdit(client: QueryClient, owner: Owner, change: (was: Draft) => Draft) {
  if (!mayKeep(client, owner)) return
  const at = tabOf(owner)
  const query = draftKey(at)
  const entry = client.getQueryData<Cache>(query)
  if (entry?.revision.state !== 'draft') return
  const revision = change(entry.revision)
  const storage = keepWords(at, entry.storage, revision)
  client.setQueryData<Cache>(query, { revision, storage })
}

function keepWords(at: HeldAt, storage: Cache['storage'], revision: Draft): Cache['storage'] {
  if (storage === 'blocked') return storage
  if (saveRevision(at, revision)) return 'ready'
  // Old unsent words must not reappear after a failed write. A prior attempt is handled in settle, never here.
  saveRevision(at, null)
  return 'page'
}

function discardDraft(client: QueryClient, owner: Owner): boolean {
  if (!mayKeep(client, owner)) return false
  const at = tabOf(owner)
  const query = draftKey(at)
  const entry = client.getQueryData<Cache>(query)
  if (entry?.revision.state !== 'draft') return false
  const discarded = entry.storage === 'blocked' || saveRevision(at, null)
  client.setQueryData<Cache>(query, discarded ? { ...entry, revision: EMPTY } : { ...entry, storage: 'page' })
  return discarded
}

function recover(client: QueryClient, owner: Owner) {
  if (!mayKeep(client, owner)) return
  const at = tabOf(owner)
  const query = draftKey(at)
  const cached = client.getQueryData<Cache>(query)
  if (cached && (cached.storage !== 'ready' || cached.revision.state !== 'unknown')) return
  const kept = readRevision(at, owner.version)
  // Reopening an already loaded unresolved attempt also ages it out. Leave other page-local state in place.
  if (cached && kept.revision?.state !== 'reference') return
  client.setQueryDefaults([REVISION_PART], { gcTime: Infinity })
  client.setQueryData<Cache>(query, { storage: kept.storage, revision: kept.revision ?? EMPTY })
}

function exactTaskState(detail: NativeTaskDetail, owner: Owner, taskId: string): DesignEditReceipt['state'] {
  const { task, design } = detail
  if (task.id !== taskId || task.kind !== 'design' || task.actorId !== owner.actorId || design?.mode !== 'edit') {
    throw new Error('The task does not match this revision.')
  }
  if (design.artifactId !== owner.version.artifactId || design.baseVersionId !== owner.version.versionId) {
    throw new Error('The task does not match this report version.')
  }
  return design.state
}

export interface RevisionTaskStatus {
  outcome: DesignEditReceipt['state']
  readFrom: number
}

/** Only the live sheet can consume its own current task read. The A12 receipt is independently durable. */
async function checkTask(
  client: QueryClient,
  owner: Owner,
  taskId: string,
  sheet: AbortSignal,
): Promise<RevisionTaskStatus> {
  const sheetMayRead = () => !sheet.aborted && mayReadTask(client, owner, taskId)
  if (!sheetMayRead()) throw new Error('The task is unavailable.')
  const task = { client, account: accountOf(owner.identity), projectId: owner.version.projectId, taskId }
  const { value, readFrom } = await stampedTaskRead(task, async () =>
    exactTaskState(await getNativeTask(owner.identity.token, task.projectId, taskId), owner, taskId),
  )
  if (!sheetMayRead() || !currentTaskRead(taskAuthority(task), readFrom)) {
    throw new Error('The task status is no longer available.')
  }
  return { outcome: value, readFrom }
}

function mayReadTask(client: QueryClient, owner: Owner, taskId: string): boolean {
  const revision = client.getQueryData<Cache>(draftKey(tabOf(owner)))?.revision
  return revision?.state === 'answered' && revision.taskId === taskId && mayKeep(client, owner)
}

export type RevisionControls = ReturnType<typeof useRevisionDraft>

export function useRevisionDraft(input: RevisionInput) {
  const { owner, scope, blocked, visible } = input
  const client = useQueryClient()
  const query = draftKey(tabOf(owner))
  const { queryHash } = client.defaultQueryOptions({ queryKey: query })
  // The task panel can register its fence during render. Only writes to this draft change the parent's snapshot.
  const entry = useSyncExternalStore(
    useCallback(
      (changed: () => void) =>
        client.getQueryCache().subscribe((event) => {
          if ((event.type === 'updated' || event.type === 'removed') && event.query.queryHash === queryHash) changed()
        }),
      [client, queryHash],
    ),
    () => client.getQueryData<Cache>(query),
  )
  useLayoutEffect(() => {
    if (visible && scope) recover(client, owner)
  }, [client, owner, scope, visible])
  const revision = entry?.revision ?? EMPTY
  const askable = entry?.storage === 'ready' && blocked === null && requestFor(owner.version, scope, revision) !== null
  return {
    account: accountOf(owner.identity),
    revision,
    restoring: !entry,
    storage: entry?.storage,
    askable,
    edit: (change: (was: Draft) => Draft) => keepEdit(client, owner, change),
    discard: () => discardDraft(client, owner),
    ask: () => submit(client, input),
    checkTask: (taskId: string, sheet: AbortSignal) => checkTask(client, owner, taskId, sheet),
  }
}

const RECEIPT_STATUS: Record<DesignEditReceipt['state'], string> = {
  designing: 'Sophia accepted the revision request.',
  reviewing: 'Sophia accepted the revision request.',
  cancelled: 'The revision was stopped.',
  failed: 'The revision request failed.',
  published: 'The revision was published.',
  superseded: 'The revision was superseded.',
}

export function revisionStatus(revision: Revision): string {
  if (revision.state === 'sending') return 'Waiting for Sophia to confirm the revision request.'
  if (revision.state === 'unknown')
    return 'The request could not be confirmed. Its details are held for reconciliation.'
  if (revision.state === 'reference' || revision.state === 'expired')
    return 'Sophia hasn’t confirmed this request. Sending stays on hold.'
  return revision.state === 'answered' ? RECEIPT_STATUS[revision.outcome] : ''
}
