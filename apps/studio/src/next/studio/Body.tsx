// The loop under its version bar (VP-08): the stage with the version in its frame, and the column where the person and
// Sophia work on it. While a session with her is live the stage has the design alone, in focus: the column stands
// back, she is at the foot of the stage with the last thing said, and what she does in the background is one small
// element on the frame. The whole of either opens as a card beside the design, where the column was.
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import type { Draft } from './Comments.tsx'
import { ActivityCard, TalkCard } from './coop/Cards.tsx'
import { LiveBar } from './coop/Focus.tsx'
import { EditActions, ProposedLive, type ProposedProps } from './coop/Offer.tsx'
import { Progress } from './coop/Progress.tsx'
import { heldBy } from './coop/proposal.ts'
import { under } from './coop/session.ts'
import { activity, progressNow, voiceOf } from './coop/talk.ts'
import { useCards } from './coop/use-cards.ts'
import { useCoop, type CoopState } from './coop/use-coop.ts'
import { elementName } from './elements.ts'
import type { NextStudioProps } from './NextStudio.tsx'
import { PinLayer } from './PinLayer.tsx'
import { askedFrom, drawn, numbered, pinsFull } from './pins.ts'
import { Side } from './Side.tsx'
import { readElementMap, type Loop, type LoopScope } from './source.ts'
import { useComment } from './use-comment.ts'
import type { usePins } from './use-pins.ts'
import type { useRegenerate } from './use-regenerate.ts'
import { useShowing, VersionFrame } from './VersionFrame.tsx'
import { labelOf, nextLabel } from './versions.ts'
import { ELEMENTS_UNREAD, NO_ELEMENTS_NOTE } from './words.ts'

export interface BodyProps extends NextStudioProps {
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

/** The names her words use: the version on screen, the next one, and the one she made once it is there. */
const namesOf = (loop: Loop, viewed: ExploreVersion, edit: CoopState['edit']) => ({
  label: labelOf(viewed),
  next: nextLabel(loop.versions),
  made: edit.kind === 'ready' ? labelIn(loop, edit.versionId) : null,
})

/** The comments on the render on screen, the session with Sophia, and what she proposes as the pin it would be. */
function useWork(props: BodyProps) {
  const { scope, loop, viewed, store, draft, setDraft } = props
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
  const held =
    offered &&
    heldBy(
      offered,
      viewed,
      boxes.map((b) => b.id),
    )
  const confirm = async () => {
    if (offered && !held && (await comment.pin(said(offered.words, offered.elementId)))) coop.dismiss()
  }
  const labelFor = (id: string) => labelIn(loop, id)
  const hers: ProposedProps | null = offered && {
    proposal: offered,
    index: all.length + 1,
    element: elementName(boxes, offered.elementId),
    label: labelFor(offered.versionId) ?? 'a version no longer here',
    held,
    sending: comment.sending,
    onConfirm: () => void confirm(),
    onDismiss: coop.dismiss,
  }
  const names = namesOf(loop, viewed, coop.edit)
  return { boxes, noMap, all, mine, comment, coop, hers, names, labelFor, onPin: () => void pin() }
}

type Work = ReturnType<typeof useWork>

/** What can be done with what she made. Taking it is the person's press: it shows or compares it, and the offer goes. */
function Taking({ w, props }: { w: Work; props: BodyProps }) {
  const { edit, settleEdit } = w.coop
  const take = (go: (id: string) => void) => () => {
    if (edit.kind === 'ready') go(edit.versionId)
    settleEdit()
  }
  return (
    <EditActions
      edit={edit}
      made={w.names.made}
      onView={take(props.onView)}
      onCompare={take(props.onCompare)}
      onSettle={settleEdit}
    />
  )
}

interface StageProps {
  props: BodyProps
  w: Work
  /** Her small element over the frames, or nothing. */
  children: ReactNode
}

function Stage({ props, w, children }: StageProps) {
  const { scope, viewed, compared, draft, setDraft } = props
  // While a session is live the stage is hers and the design's: a comment being placed waits, kept as it was, and
  // is there again with its element and its words once the session ends.
  const placing = under(w.coop.session) ? null : draft
  const picking = placing && {
    chosen: placing.elementId,
    onPick: (id: string) => setDraft({ ...placing, elementId: id }),
  }
  // Drawn only where it could be pinned: on the render she proposed it about, at an element that render has.
  const pending = w.hers && !w.hers.held ? { elementId: w.hers.proposal.elementId, index: w.hers.index } : null
  return (
    <div className="vt-stage">
      {children}
      {compared && <VersionFrame scope={scope} version={compared} role="Compared" />}
      <VersionFrame scope={scope} version={viewed} role="Viewing">
        <PinLayer boxes={w.boxes} pins={drawn(w.all)} picking={picking} pending={pending} />
      </VersionFrame>
    </div>
  )
}

type Cards = ReturnType<typeof useCards>

interface OpenProps {
  w: Work
  cards: Cards
  /** What can be done with what she made, and what she proposes: each stands in its card while that card is open. */
  taking: ReactNode
  proposing: ReactNode
}

/** The cards that are open, the conversation above her activity. */
function Open({ w, cards, taking, proposing }: OpenProps) {
  const { coop, names } = w
  const editing = coop.edit.kind === 'editing'
  return (
    <>
      {cards.talk && (
        <TalkCard turns={coop.turns} onClose={() => cards.close('talk')} back={cards.back('talk')}>
          {proposing}
        </TalkCard>
      )}
      {cards.activity && (
        <ActivityCard
          rows={activity(coop.edit, coop.steps, names)}
          busy={editing}
          onClose={() => cards.close('activity')}
          back={cards.back('activity')}
        >
          {editing ? null : taking}
        </ActivityCard>
      )}
    </>
  )
}

interface FootProps {
  w: Work
  cards: Cards
  /** The open cards, or nothing. */
  open: ReactNode
  proposing: ReactNode
}

/** Sophia at the foot of the stage while a session is live, with the open cards beside the design. */
function Foot({ w, cards, open, proposing }: FootProps) {
  const { coop } = w
  const terms = coop.coop?.terms
  if (!under(coop.session) || !terms) return null
  return (
    <div className="vl-foot">
      {open && (
        <aside className="vl-side" aria-label="Conversation and activity">
          {open}
        </aside>
      )}
      <LiveBar
        {...{ coop, terms, talkOpen: cards.talk }}
        voice={voiceOf(coop.session, coop.edit.kind === 'editing', coop.turn)}
        onTalk={() => cards.toggle('talk')}
      >
        {proposing}
      </LiveBar>
    </div>
  )
}

interface ColumnProps {
  props: BodyProps
  w: Work
  live: boolean
  /** What is open of her activity, where no session is live. */
  top: ReactNode
}

function Column({ props, w, live, top }: ColumnProps) {
  const { scope, loop, viewed, regen } = props
  return (
    <Side
      {...{ loop, boxes: w.boxes, all: w.all, labelFor: w.labelFor, draft: props.draft, noMap: w.noMap }}
      {...{ comment: w.comment, coop: w.coop, names: w.names, hers: w.hers, regen, live, top }}
      {...{ account: props.account, scope, viewed, projectId: scope.projectId, inCall: props.inCall }}
      result={props.result}
      kept={props.store.kept}
      count={w.mine.length}
      onDraft={props.setDraft}
      onPin={w.onPin}
      onAsk={() => void regen.ask({ version: viewed, pins: w.mine })}
    />
  )
}

/** Whether her element rides on the frame's top edge: live, one version on screen, and a single line to show. */
const floats = (w: Work, live: boolean, compared: boolean): boolean =>
  live && !compared && (w.coop.edit.kind === 'editing' || w.names.made !== null)

export function Body(props: BodyProps) {
  const w = useWork(props)
  const { coop, names } = w
  const live = under(coop.session)
  const compared = props.compared !== null
  const now = progressNow(coop.edit, coop.steps, names)
  const cards = useCards(live, now !== null)
  const taking = <Taking w={w} props={props} />
  const proposing = w.hers && <ProposedLive {...w.hers} />
  const open = cards.any ? <Open {...{ w, cards, taking, proposing }} /> : null
  return (
    <div className="vt-main" ref={cards.root} data-compare={compared} data-live={live} data-cards={cards.any}>
      <Stage props={props} w={w}>
        {now !== null && !cards.activity && (
          <Progress
            edit={coop.edit}
            now={now}
            float={floats(w, live, compared)}
            onExpand={() => cards.toggle('activity')}
          >
            {taking}
          </Progress>
        )}
      </Stage>
      <Foot {...{ w, cards, open, proposing }} />
      <Column {...{ props, w, live }} top={live ? null : open} />
    </div>
  )
}
