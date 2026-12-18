// The Studio loop (VP-08): the brief, a named version in its isolated frame, comments pinned to its elements, a new
// version asked for from them, and two versions side by side. The version on screen is always named, with its
// checksum, and so is the approved one.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import type { Draft } from './Comments.tsx'
import { EditStrip } from './coop/Offer.tsx'
import { confirmable } from './coop/proposal.ts'
import { useCoop, type CoopState } from './coop/use-coop.ts'
import { PinLayer } from './PinLayer.tsx'
import { askedFrom, drawn, numbered, pinsFull } from './pins.ts'
import { Side } from './Side.tsx'
import { loopKey, readElementMap, readLoop, type Loop, type LoopScope } from './source.ts'
import { useComment } from './use-comment.ts'
import { usePins } from './use-pins.ts'
import { useRegenerate } from './use-regenerate.ts'
import { useShowing, VersionFrame } from './VersionFrame.tsx'
import {
  approvedOf,
  byNumber,
  comparable,
  comparedOf,
  heldAfter,
  labelOf,
  nextLabel,
  viewedLine,
  viewedOf,
} from './versions.ts'
import { ELEMENTS_UNREAD, NO_ELEMENTS_NOTE, NO_VERSIONS, REGENERATE_UNAVAILABLE, REPLAYED } from './words.ts'
import '../theme/violet.css'
import '../theme/field.css'
import '../surface/ui-bridge.css'
import '../surface/surface.css'
import './studio.css'

export interface NextStudioProps {
  scope: LoopScope
  account: string
  /** The person is in the room's call now. */
  inCall: boolean
}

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

function Open({ scope, account, inCall, loop }: NextStudioProps & { loop: Loop }) {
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
      <Body
        {...{ scope, account, inCall, loop, viewed, compared, store, draft, setDraft, regen }}
        result={resultWords(regen, said)}
        onView={view}
        onCompare={setChosen}
      />
    </>
  )
}

interface BodyProps extends NextStudioProps {
  loop: Loop
  viewed: ExploreVersion
  compared: ExploreVersion | null
  store: ReturnType<typeof usePins>
  draft: Draft | null
  setDraft: (draft: Draft | null) => void
  regen: ReturnType<typeof useRegenerate>
  result: string | null
  onView: (id: string) => void
  onCompare: (id: string | null) => void
}

/** The element map of the render on screen, and why nothing can be pinned where nothing can. */
function useBoxes(scope: LoopScope, viewed: ExploreVersion) {
  const elements = useQuery({
    queryKey: ['next-studio-elements', scope.projectId, scope.sessionId, viewed.id, viewed.entrySha256],
    queryFn: ({ signal }) => readElementMap(scope, viewed, signal),
    retry: false,
  })
  // No map is served, or it could not be read. Nothing while it is read.
  const noMap = elements.isError ? ELEMENTS_UNREAD : elements.data?.length === 0 ? NO_ELEMENTS_NOTE : null
  return { boxes: elements.data ?? [], noMap }
}

/** «B2» for a version here, or null. */
const labelIn = (loop: Loop, id: string): string | null => {
  const version = loop.versions.find((v) => v.id === id)
  return version ? labelOf(version) : null
}

/** The names her line and her strip use: the version on screen, the next one, and the one she made once it is there. */
const namesOf = (loop: Loop, viewed: ExploreVersion, edit: CoopState['edit']) => ({
  label: labelOf(viewed),
  next: nextLabel(loop.versions),
  made: edit.kind === 'ready' ? labelIn(loop, edit.versionId) : null,
})

interface OfferedProps {
  coop: CoopState
  names: ReturnType<typeof namesOf>
  onView: (id: string) => void
  onCompare: (id: string | null) => void
}

/** What she offers the stage. Taking it is the person's press: it shows or compares her version, and the offer goes. */
function Offered({ coop, names, onView, onCompare }: OfferedProps) {
  const { edit } = coop
  const take = (go: (id: string) => void) => () => {
    if (edit.kind === 'ready') go(edit.versionId)
    coop.settleEdit()
  }
  return (
    <EditStrip edit={edit} {...names} onView={take(onView)} onCompare={take(onCompare)} onSettle={coop.settleEdit} />
  )
}

function Body(props: BodyProps) {
  const { scope, loop, viewed, compared, store, draft, setDraft, regen } = props
  const at = { versionId: viewed.id, outputChecksum: viewed.entrySha256 }
  const showing = useShowing(scope, viewed)
  const { boxes, noMap } = useBoxes(scope, viewed)
  const all = numbered(store.pins, at)
  const comment = useComment(scope, { add: store.add, full: pinsFull(store.pins) })
  const mine = askedFrom(store.pins, at)
  const coop = useCoop(scope, { viewed, pins: mine })
  const said = (words: string, elementId: string) => ({
    words,
    elementId,
    version: viewed,
    viewId: showing.data?.viewId ?? null,
  })
  const pin = async () => {
    if (draft?.elementId && (await comment.pin(said(draft.words, draft.elementId)))) setDraft(null)
  }
  // Her proposal becomes a pin only by this press, and only on the render she made it about.
  const offered = coop.proposal
  const can =
    offered !== null &&
    confirmable(
      offered,
      viewed,
      boxes.map((b) => b.id),
    )
  const confirm = async () => {
    if (offered && can && (await comment.pin(said(offered.words, offered.elementId)))) coop.dismiss()
  }
  const picking = draft && { chosen: draft.elementId, onPick: (id: string) => setDraft({ ...draft, elementId: id }) }
  const labelFor = (id: string) => labelIn(loop, id)
  const names = namesOf(loop, viewed, coop.edit)
  return (
    <div className="vt-main" data-compare={compared !== null}>
      <div className="vt-stage">
        <Offered coop={coop} names={names} onView={props.onView} onCompare={props.onCompare} />
        {compared && <VersionFrame scope={scope} version={compared} role="Compared" />}
        <VersionFrame scope={scope} version={viewed} role="Viewing">
          <PinLayer boxes={boxes} pins={drawn(all)} picking={picking} />
        </VersionFrame>
      </div>
      <Side
        {...{ loop, boxes, all, labelFor, draft, noMap, comment, coop, names, can, regen }}
        {...{ account: props.account, projectId: scope.projectId, inCall: props.inCall, result: props.result }}
        kept={store.kept}
        count={mine.length}
        onDraft={setDraft}
        onPin={() => void pin()}
        onConfirm={() => void confirm()}
        onAsk={() => void regen.ask({ version: viewed, pins: mine })}
      />
    </div>
  )
}

export function NextStudio({ scope, account, inCall }: NextStudioProps) {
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
  return <Open scope={scope} account={account} inCall={inCall} loop={loop.data} />
}
