// Feedback stays with the verified static version and section the person chose. Reviewed B1 feedback uses its exact version and section.
import { useQuery } from '@tanstack/react-query'
import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ArtifactRendition, ArtifactVersion, MissionFrame, NativeStaticDesignReceipt } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { draftsKey, keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { ownedText } from '../artifacts/download.ts'
import { useDocumentViewer } from '../artifacts/viewer-context.ts'
import { HtmlView, reviewTag } from '../artifacts/HtmlView.tsx'
import { pageSections, type PageSection } from '../artifacts/page-sections.ts'
import { useReportFence } from '../artifacts/report-read.ts'
import { NativePreviewRoom, useCheckedPreviewRoom } from './native-preview-room.ts'
import { uuid } from './native-design-tab.ts'
import type { FeedbackDraftWords, HeldFeedback } from './native-design-followup-tab.ts'
import { acknowledgeDraft, observeDraftAcknowledgment } from './native-design-draft-acks.ts'
import { NativeDesignFollowUp } from './NativeDesignFollowUp.tsx'
import { NativeDesignSourceCredit, type AdmittedBriefSource } from './NativeDesignSourceCredit.tsx'

interface FollowUpContext {
  base: NativeStaticDesignReceipt
  currentBrief: MissionFrame | null
  actorId: string
}

interface Props {
  initial: ArtifactVersion
  versions: readonly ArtifactVersion[]
  identity: Identity
  at: HeldAt
  requestId: string
  brief: AdmittedBriefSource
  followUp: FollowUpContext
  visible: boolean
  open: boolean
  show: (open: boolean) => void
  askAbout?: ((versionId: string | null) => ReactNode) | undefined
}

function versionName(version: ArtifactVersion): string {
  return version.versionNumber ? `Version ${String(version.versionNumber)}` : `Version ${version.id.slice(0, 8)}`
}

function versionChoice(at: HeldAt, initial: ArtifactVersion): string {
  const held = readTabDrafts(at)
  return typeof held === 'string' ? held : initial.id
}

export function NativeDesignPreview({
  initial,
  versions,
  identity,
  at,
  requestId,
  brief,
  followUp,
  visible,
  open,
  show,
  askAbout,
}: Props) {
  const selectionAt = { ...at, project: JSON.stringify([at.project, requestId, initial.artifactId, 'version']) }
  const returning = useContext(NativePreviewRoom)?.returning
  const [selected, select] = useState(() =>
    returning?.requestId === requestId && returning.artifactId === initial.artifactId
      ? returning.versionId
      : versionChoice(selectionAt, initial),
  )
  const version = versions.find((item) => item.id === selected)
  const { ref, remember } = useReadingScroll(open)
  const bodyId = useId()
  const choose = (next: string) => {
    select(next)
    keepTabDrafts(selectionAt, next)
  }
  const toggle = () => {
    if (!open) remember()
    show(!open)
  }
  return (
    <section
      ref={ref}
      className="native-design-preview"
      aria-label="Static design result"
      data-reading={open || undefined}
    >
      <PreviewHeader {...{ open, versions, version, selected, bodyId, choose, toggle }}>
        {open && version && <NativeDesignSourceCredit {...{ version, identity, at, visible, brief }} />}
      </PreviewHeader>
      {open && (
        <div className="native-design-page" id={bodyId}>
          {version ? (
            <CheckedDesign
              key={version.id}
              {...{ version, identity, visible, askAbout, requestId }}
              at={selectionAt}
              followUp={version.id === initial.id ? followUp : null}
            />
          ) : (
            <p role="status">This static preview is unavailable.</p>
          )}
        </div>
      )}
    </section>
  )
}

interface HeaderProps {
  open: boolean
  versions: readonly ArtifactVersion[]
  version: ArtifactVersion | undefined
  selected: string
  bodyId: string
  choose: (versionId: string) => void
  toggle: () => void
  children: ReactNode
}

function PreviewHeader({ open, versions, version, selected, bodyId, choose, toggle, children }: HeaderProps) {
  const viewer = useDocumentViewer()
  const compare = () => {
    if (!viewer || !version) return
    viewer.open({ artifactId: version.artifactId, versionId: version.id, tab: 'history', format: 'markdown' })
  }
  return (
    <header className="native-design-preview-head">
      <h3>{version?.title ?? 'Static directions'}</h3>
      <div className="native-design-preview-controls">
        <button
          type="button"
          className={open ? 'text-button' : 'pill'}
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          disabled={!open && !version}
          onClick={toggle}
        >
          {open ? 'Back to Brief' : 'Read static preview'}
        </button>
        <label className="native-design-select">
          <span className={open ? 'sr-only' : undefined}>Displayed version</span>
          <select value={selected} onChange={(event) => choose(event.target.value)}>
            {!version && <option value={selected}>Selected version is unavailable</option>}
            {versions.map((item) => (
              <option key={item.id} value={item.id}>
                {versionName(item)}
              </option>
            ))}
          </select>
        </label>
        {children}
        {viewer && version && (
          <button type="button" className="text-button" aria-label="Version history and comparison" onClick={compare}>
            History
          </button>
        )}
      </div>
    </header>
  )
}

/** Opening and closing the reader replace the part of Brief that scrolls. Its window and Room stay where they were. */
function useReadingScroll(open: boolean) {
  const ref = useRef<HTMLElement>(null)
  const saved = useRef<number | null>(null)
  const remember = () => {
    saved.current = ref.current?.closest('.side-panel-body')?.scrollTop ?? 0
  }
  useLayoutEffect(() => {
    const panel = ref.current?.closest('.side-panel-body')
    if (!panel) return
    if (open) panel.scrollTop = 0
    else if (saved.current !== null) {
      panel.scrollTop = saved.current
      saved.current = null
    }
  }, [open])
  return { ref, remember }
}

type CheckedProps = Pick<Props, 'identity' | 'at' | 'visible' | 'askAbout' | 'requestId'> & {
  version: ArtifactVersion
  followUp: FollowUpContext | null
}

function useStaticHtml({ version, identity, at, visible }: CheckedProps) {
  const { artifactId } = version
  const rendition = version.renditions?.find((item) => item.format === 'html')
  const refused = useReportFence(artifactId)
  const read = useQuery({
    queryKey: ['native-static-html', at.account, artifactId, version.id, rendition?.sha256],
    queryFn: ownedText(identity.token, rendition?.sourceId ?? '', rendition?.sha256 ?? '', artifactId),
    enabled: visible && !!rendition,
    retry: false,
  })
  return { rendition, read, refused }
}

function CheckedDesign(props: CheckedProps) {
  const { version, at, askAbout, followUp, requestId, visible, identity } = props
  const { rendition, read, refused } = useStaticHtml(props)
  useCheckedPreviewRoom(version, requestId, visible && read.isSuccess && !refused)
  const viewer = useDocumentViewer()
  if (refused || read.isError) return <p role="status">This static preview is unavailable.</p>
  if (!rendition || !read.data) return <p role="status">Checking the saved HTML…</p>
  const draftScope = { ...at, project: JSON.stringify([at.project, version.id, rendition.sha256, 'feedback']) }
  const sections = pageSections(read.data.text)
  const actions =
    followUp && rendition.reviewState === 'reviewed'
      ? feedbackActions({ followUp, version, rendition, at, identity, visible, sections })
      : undefined
  return (
    <>
      <div className="native-design-review-actions">
        <span className="native-design-source-status">HTML · {reviewTag(rendition.reviewState)}</span>
        <DesignFeedback
          key={draftScope.project}
          at={draftScope}
          sections={sections}
          version={version}
          actions={actions}
        />
        {askAbout?.(version.id)}
      </div>
      <HtmlView
        html={read.data.text}
        title={`${version.title ?? 'Static directions'} · ${versionName(version)}`}
        rendition={rendition}
        full={false}
        hasPdf={false}
        onReadAs={(format) => viewer?.open({ artifactId: version.artifactId, versionId: version.id, format })}
      />
    </>
  )
}

type FeedbackActions = (draft: FeedbackDraft, clearDraft: (submitted: HeldFeedback) => void) => ReactNode

function feedbackActions({
  followUp,
  version,
  rendition,
  at,
  identity,
  visible,
  sections,
}: Pick<CheckedProps, 'version' | 'at' | 'identity' | 'visible'> & {
  followUp: FollowUpContext
  rendition: ArtifactRendition
  sections: readonly PageSection[]
}): FeedbackActions {
  const { base, actorId, currentBrief } = followUp
  const scope = { projectId: version.projectId, requestId: base.id, token: identity.token }
  const target = {
    artifactId: version.artifactId,
    versionId: version.id,
    sourceDigest: base.sourceDigest,
    sourceSha256: version.sourceHash,
    renditionSourceId: rendition.sourceId,
    renditionSha256: rendition.sha256,
  }
  const brief = currentBrief && currentBrief.revision > base.brief.revision ? currentBrief : null
  const viewedVersion = versionName(version).toLowerCase()
  return (draft, clearDraft) => (
    <NativeDesignFollowUp
      {...{ at, identity, scope, target, visible, actorId, brief, sections, draft, clearDraft, viewedVersion }}
    />
  )
}

interface FeedbackDraft extends FeedbackDraftWords {
  sectionId: string
}
const empty: FeedbackDraft = { sectionId: '', words: '' }

function feedbackAt(at: HeldAt, sections: readonly PageSection[]): FeedbackDraft {
  const saved = readTabDrafts(at)
  if (typeof saved !== 'object' || saved === null) return empty
  const sectionId: unknown = Reflect.get(saved, 'sectionId')
  const words: unknown = Reflect.get(saved, 'words')
  const editId: unknown = Reflect.get(saved, 'editId')
  return typeof words === 'string' &&
    words.length <= 2000 &&
    typeof sectionId === 'string' &&
    sections.some((section) => section.id === sectionId)
    ? { sectionId, words, ...(uuid(editId) ? { editId } : {}) }
    : empty
}

function isSubmittedDraft(draft: FeedbackDraft, submitted: HeldFeedback): boolean {
  const snapshot = submitted.draft
  return (
    !!snapshot &&
    draft.editId === snapshot.editId &&
    draft.words === snapshot.words &&
    draft.sectionId === submitted.body.target.sectionId
  )
}

interface DesignFeedbackProps {
  at: HeldAt
  sections: readonly PageSection[]
  version: ArtifactVersion
  actions: FeedbackActions | undefined
}

function useFeedbackDraft(
  { account, part, project }: HeldAt,
  sections: readonly PageSection[],
  version: ArtifactVersion,
) {
  const at = { account, part, project }
  const [draft, setDraft] = useState(() => feedbackAt(at, sections))
  const initial = useRef(draft)
  const key = draftsKey(at)
  useLayoutEffect(() => {
    const stop = observeDraftAcknowledgment(key, (submitted) =>
      setDraft((current) => (isSubmittedDraft(current, submitted) ? empty : current)),
    )
    // A reply between the first render and this subscription may already have cleared the stored draft.
    if (readTabDrafts({ account, part, project }) === null)
      setDraft((current) => (current === initial.current ? empty : current))
    return stop
  }, [account, part, project, key])
  const keep = (next: FeedbackDraft) => {
    const changed = { ...next, editId: crypto.randomUUID() }
    setDraft(changed)
    keepTabDrafts(at, changed)
  }
  const clearSavedDraft = (submitted: HeldFeedback) => {
    const target = submitted.body.target
    if (target.artifactId !== version.artifactId || target.versionId !== version.id) return
    if (isSubmittedDraft(feedbackAt(at, sections), submitted)) keepTabDrafts(at, null)
    acknowledgeDraft(key, submitted)
  }
  return { draft, keep, clearSavedDraft }
}

function DesignFeedback({ at, sections, version, actions }: DesignFeedbackProps) {
  const { draft, keep, clearSavedDraft } = useFeedbackDraft(at, sections, version)
  if (sections.length === 0) return null
  return (
    <details className="native-design-feedback">
      <summary>Draft feedback for {versionName(version).toLowerCase()}</summary>
      <label className="native-design-select">
        Section
        <select value={draft.sectionId} onChange={(event) => keep({ ...draft, sectionId: event.target.value })}>
          <option value="">Choose a section</option>
          {sections.map((section) => (
            <option key={section.id} value={section.id}>
              {section.label}
            </option>
          ))}
        </select>
      </label>
      <label className="native-design-select">
        Change to make
        <textarea
          value={draft.words}
          disabled={!draft.sectionId}
          rows={3}
          maxLength={2000}
          onChange={(event) => keep({ ...draft, words: event.target.value })}
        />
      </label>
      {actions ? (
        actions(draft, clearSavedDraft)
      ) : (
        <p className="muted">Unsent draft. Native revision sending is unavailable.</p>
      )}
      {(draft.sectionId || draft.words) && (
        <button type="button" className="text-button" onClick={() => keep(empty)}>
          Discard draft
        </button>
      )}
    </details>
  )
}
