// The Studio loop (VP-08): the brief, a named version in its isolated frame, comments pinned to its elements, a new
// version asked for from them, and two versions side by side. The version on screen is always named, with its
// checksum, and so is the approved one.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { CommentForm, CommentsHead, PinList, Regenerate, type Draft } from './Comments.tsx'
import { PinLayer } from './PinLayer.tsx'
import { askedFrom, drawn, numbered, pinsFull } from './pins.ts'
import { readElementMap, readLoop, type Loop, type LoopScope } from './source.ts'
import { useComment } from './use-comment.ts'
import { usePins } from './use-pins.ts'
import { useRegenerate } from './use-regenerate.ts'
import { useShowing, VersionFrame } from './VersionFrame.tsx'
import { approvedOf, byNumber, comparable, comparedOf, heldAfter, labelOf, viewedLine, viewedOf } from './versions.ts'
import { ELEMENTS_UNREAD, NO_ELEMENTS_NOTE, NO_VERSIONS, REGENERATE_UNAVAILABLE, REPLAYED } from './words.ts'
import '../theme/violet.css'
import '../theme/field.css'
import '../surface/ui-bridge.css'
import '../surface/surface.css'
import './studio.css'

export interface NextStudioProps {
  scope: LoopScope
  account: string
}

const loopKey = (scope: LoopScope) => ['next-studio-loop', scope.projectId, scope.sessionId] as const

function VersionBar(props: {
  versions: readonly ExploreVersion[]
  viewed: ExploreVersion
  approved: ExploreVersion | null
  compared: ExploreVersion | null
  onView: (id: string) => void
  onCompare: (id: string | null) => void
}) {
  const { versions, viewed, approved, compared, onView, onCompare } = props
  return (
    <header className="vt-bar">
      <div className="vt-versions" role="group" aria-label="Versions">
        {byNumber(versions).map((v) => (
          <button
            key={v.id}
            type="button"
            className="vt-version"
            aria-pressed={v.id === viewed.id}
            data-approved={v.id === approved?.id}
            onClick={() => onView(v.id)}
          >
            {labelOf(v)}
            {v.id === approved?.id && <span className="vt-approved"> · approved</span>}
          </button>
        ))}
      </div>
      <p className="vt-viewing" data-viewing>
        {viewedLine(viewed, approved)}
      </p>
      <div className="vt-versions" role="group" aria-label={`Compare ${labelOf(viewed)} with`}>
        <span className="vt-compare-word">Compare with</span>
        {comparable(versions, viewed).map((v) => (
          <button
            key={v.id}
            type="button"
            className="vt-version"
            aria-pressed={v.id === compared?.id}
            onClick={() => onCompare(v.id === compared?.id ? null : v.id)}
          >
            {labelOf(v)}
          </button>
        ))}
      </div>
    </header>
  )
}

/** What the last Regenerate came to, in words. */
function resultWords(regen: ReturnType<typeof useRegenerate>, replay: { label: string; from: string } | null) {
  if (regen.unavailable) return REGENERATE_UNAVAILABLE
  if (regen.failed) return 'The request got no clear answer. Nothing changed: you can ask again.'
  return replay ? REPLAYED(replay.label, replay.from) : null
}

function Open({ scope, account, loop }: NextStudioProps & { loop: Loop }) {
  const client = useQueryClient()
  const [held, setHeld] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [replay, setReplay] = useState<{ from: string; id: string } | null>(null)
  const [answer, setAnswer] = useState<{ id: string; from: string } | null>(null)
  const approved = approvedOf(loop.versions, loop.approvals)
  const viewed = viewedOf(loop.versions, held, approved)
  const store = usePins(account, scope.projectId, scope.sessionId)
  const regen = useRegenerate(scope, (versionId, from) => {
    setReplay({ id: versionId, from: labelOf(from) })
    // The version asked for is shown once it is there, by this read alone: held never names a version that is not.
    void client.invalidateQueries({ queryKey: loopKey(scope), exact: true }).then(() => {
      const now = client.getQueryData<Loop>(loopKey(scope))
      if (now?.versions.some((v) => v.id === versionId)) setAnswer({ id: versionId, from: from.id })
    })
  })
  // The answer to this press is on screen from the first look that has it, with what it was asked from beside it.
  if (answer && loop.versions.some((v) => v.id === answer.id)) {
    setAnswer(null)
    setChosen(answer.from)
    setHeld(answer.id)
  }
  if (!viewed) return <p className="vt-empty">{NO_VERSIONS}</p>
  // Held from the first look on, and always a version that is there: one that arrives later never becomes the one on
  // screen by arriving, and one that went leaves the one shown in its place held, not a name waiting to come back.
  const hold = heldAfter(loop.versions, held, viewed)
  if (hold !== held) setHeld(hold)
  const compared = comparedOf(loop.versions, viewed, chosen)
  const view = (id: string) => {
    setHeld(id)
    setDraft(null)
  }
  const replayed = replay && loop.versions.find((v) => v.id === replay.id)
  const said = replayed ? { label: labelOf(replayed), from: replay.from } : null
  return (
    <>
      <VersionBar {...{ versions: loop.versions, viewed, approved, compared }} onView={view} onCompare={setChosen} />
      <Body {...{ scope, loop, viewed, compared, store, draft, setDraft, regen }} result={resultWords(regen, said)} />
    </>
  )
}

interface BodyProps {
  scope: LoopScope
  loop: Loop
  viewed: ExploreVersion
  compared: ExploreVersion | null
  store: ReturnType<typeof usePins>
  draft: Draft | null
  setDraft: (draft: Draft | null) => void
  regen: ReturnType<typeof useRegenerate>
  result: string | null
}

function Body({ scope, loop, viewed, compared, store, draft, setDraft, regen, result }: BodyProps) {
  const at = { versionId: viewed.id, outputChecksum: viewed.entrySha256 }
  const showing = useShowing(scope, viewed)
  const elements = useQuery({
    queryKey: ['next-studio-elements', scope.projectId, scope.sessionId, viewed.id, viewed.entrySha256],
    queryFn: ({ signal }) => readElementMap(scope, viewed, signal),
    retry: false,
  })
  const boxes = elements.data ?? []
  // Why nothing can be pinned, where nothing can: no map is served, or it could not be read. Nothing while it is read.
  const noMap = elements.isError ? ELEMENTS_UNREAD : elements.data?.length === 0 ? NO_ELEMENTS_NOTE : null
  const all = numbered(store.pins, at)
  const comment = useComment(scope, { add: store.add, full: pinsFull(store.pins) })
  const pin = async () => {
    if (!draft?.elementId) return
    const said = { words: draft.words, elementId: draft.elementId, version: viewed }
    if (await comment.pin({ ...said, viewId: showing.data?.viewId ?? null })) setDraft(null)
  }
  const picking = draft && { chosen: draft.elementId, onPick: (id: string) => setDraft({ ...draft, elementId: id }) }
  const label = labelOf(viewed)
  const labelFor = (id: string) => {
    const version = loop.versions.find((v) => v.id === id)
    return version ? labelOf(version) : null
  }
  const mine = askedFrom(store.pins, at)
  return (
    <div className="vt-main" data-compare={compared !== null}>
      <div className="vt-stage">
        {compared && <VersionFrame scope={scope} version={compared} role="Compared" />}
        <VersionFrame scope={scope} version={viewed} role="Viewing">
          <PinLayer boxes={boxes} pins={drawn(all)} picking={picking} />
        </VersionFrame>
      </div>
      <aside className="vt-side" aria-label="Brief and comments">
        <section className="vt-card">
          <h2 className="vt-head">Brief</h2>
          <p className="vt-brief">{loop.brief}</p>
        </section>
        <section className="vt-card">
          <CommentsHead kept={store.kept} />
          <PinList pins={all} boxes={boxes} labelFor={labelFor} />
          <CommentForm {...{ boxes, draft, label, noMap }} onDraft={setDraft} onPin={() => void pin()} {...comment} />
          <Regenerate
            {...{ label, result }}
            count={mine.length}
            asking={regen.asking}
            onAsk={() => void regen.ask({ version: viewed, pins: mine })}
          />
        </section>
      </aside>
    </div>
  )
}

export function NextStudio({ scope, account }: NextStudioProps) {
  const loop = useQuery({
    queryKey: loopKey(scope),
    queryFn: ({ signal }) => readLoop(scope, signal),
    retry: false,
  })
  if (loop.isPending) return <p className="vt-empty">Opening the design…</p>
  if (loop.isError) {
    return (
      <p className="vt-empty" role="status">
        The design could not be read. Nothing was changed.{' '}
        <button type="button" className="vn-pill" onClick={() => void loop.refetch()}>
          Try again
        </button>
      </p>
    )
  }
  return <Open scope={scope} account={account} loop={loop.data} />
}
