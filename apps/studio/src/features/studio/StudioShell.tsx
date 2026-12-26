// renderRoom / v2StudioStage → StudioShell (frontend bindings): the shared room seen through this
// viewer's own lens. The lens and drafts are viewer-local (viewer-state.ts); the room, goals and events
// are shared. The chat and the brief sit in a side panel beside the stage, as meeting apps have them, so the
// stage keeps Sophia's light and the people at its centre; the panel is this viewer's own, like the lens.
import { useEffect, useState, type ComponentProps, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { MESSAGE, TODO } from '../resources/link.ts'
import { ProjectTasks } from '../artifacts/ProjectTasks.tsx'
import { TASKS } from '../../app/tasks.ts'
import { useAddressed } from '../resources/useAddressed.ts'
import { Button } from '@sophia/ui'
import type { Snapshot } from '@sophia/contracts'
import { accountOf } from '../../app/auth-callback.ts'
import type { ExploreResultAddress } from '../../app/route.ts'
import { WAY } from '../../app/way.ts'
import { MAKINGS } from '../../app/makings.ts'
import { VISION } from '../../app/vision.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useCommands } from '../../app/useCommands.ts'
import { useMedia } from '../../app/useMedia.ts'
import { useMembership } from '../access/useAccess.ts'
import { askDraft } from '../artifacts/passage.ts'
import type { Passage } from '../artifacts/PassageBar.tsx'
import type { CaptionTurn } from '../conversation/captions.ts'
import { EMPTY_ROOM_DRAFT, SOPHIA_WITHOUT_EXCHANGE, type RoomDraft } from '../conversation/room-draft.ts'
import { Conversation } from '../conversation/Conversation.tsx'
import { MissionPanel } from '../mission/MissionPanel.tsx'
import { useStudioExplore, type useExploreAuthority } from '../explore/useStudioExplore.tsx'
import { NativePreviewRoom, useNativePreviewRoom } from '../explore/native-preview-room.ts'
import { NativeBriefDesign, NATIVE_STATIC_DESIGN } from '../explore/NativeBriefDesign.tsx'
import { NativeBriefInteractive, NATIVE_INTERACTIVE } from '../explore/NativeBriefInteractive.tsx'
import { useStudioBrief } from '../mission/useStudioBrief.ts'
import { FIRST_LINE, isNew } from './first-step.ts'
import { CallPillSwitches, type InCall } from '../voice/CallPill.tsx'
import { CallSwitches, sendingOf } from '../voice/CallSwitches.tsx'
import { RoomStage } from '../voice/RoomStage.tsx'
import { LookingIndicator } from '../voice/SophiaControls.tsx'
import { useStageCaptions } from '../voice/StageCaptions.tsx'
import { madeOnTheStage, type StageMadeState } from '../voice/StageMade.tsx'
import { showRenderOf, useStagePresent } from '../voice/StagePresent.tsx'
import { latestSpoken } from '../voice/voice-trail.ts'
import type { ProjectRoom } from '../voice/useProjectRoom.ts'
import { LENS_LABEL, LensSwitcher } from './LensSwitcher.tsx'
import { chatSignature, panelNote, panelOnReturn, PANELS, toggled, type Panel } from './side-panel.ts'
import { useKnownNames } from './useKnownNames.ts'
import { PeoplePanel } from './PeoplePanel.tsx'
import { PanelToggles, SidePanel, useBriefUpdates, useChatPeek, useUnread } from './SidePanel.tsx'
import { useAddressMoves, useViewerState } from './useViewerState.ts'
import { paramIn, showParam } from '../../app/address-param.ts'
import { lensesShown, type Lens } from './viewer-state.ts'

/** What each lens will hold, stated plainly instead of showing fake content (the goal is noted for us). */
const COMING: Record<Exclude<Lens, 'converse'>, { title: string; body: string }> = {
  // S1-06, image jobs.
  explore: {
    title: 'An idea taking shape',
    body: 'Directions, generated images and side-by-side comparisons will appear here.',
  },
  // S1-07, runnable prototypes.
  build: {
    title: 'The work taking shape',
    body: 'Runnable prototypes, with their preview, source and changes, will appear here.',
  },
}

/**
 * The side panel's state, kept by the project's body so it outlives a visit to another view: which tab is open,
 * whose toggle opened it, and what is new behind it (a reply that finished while the person read Goals still marks
 * Chat when they come back). `studio`: the room is on screen, so an open tab is in view.
 */
type SetPanel = Dispatch<SetStateAction<Panel | null>>

/** What the address names opens its panel on it, while the room is on screen. */
function useAddressedOpens(studio: boolean, setPanel: SetPanel, setOpener: SetPanel) {
  // A message named in the address (a mention from Home, A37): the chat opens on it.
  const message = useAddressed(MESSAGE)
  useEffect(() => {
    if (!studio || !message.id) return
    setPanel('chat')
    setOpener('chat')
  }, [studio, message.id, message.seq, setPanel, setOpener])
  // A person's task named in the address (A39, #todo-): the brief opens on it, where the project's tasks are.
  const todo = useAddressed(TODO)
  useEffect(() => {
    if (!studio || !todo.id || !TASKS) return
    setPanel('brief')
    setOpener('brief')
  }, [studio, todo.id, todo.seq, setPanel, setOpener])
}

export function useRoomPanel(
  snapshot: Snapshot | undefined,
  room: ProjectRoom,
  studio: boolean,
  me: string | null = null,
) {
  // The open panel is in the address while the room is on screen (`?panel=`, as the lens): a reload or a pasted link
  // opens it again (focus-kept.md). A shell kept out of sight for its call neither reads nor writes it.
  const [panel, setPanel] = useState<Panel | null>(() =>
    studio ? paramIn(window.location.search, 'panel', PANELS) : null,
  )
  const [opener, setOpener] = useState<Panel | null>(panel)
  // Match the fixed overlay in theme.css. The top bar stays visible above it.
  const narrow = useMedia('(max-width: 760px)')
  // The room back on screen (Back to an earlier Studio entry from another view): the panel its address names, read in
  // the render, before this one is written over it (Codex P2 on #545).
  const [wasStudio, setWasStudio] = useState(studio)
  if (wasStudio !== studio) {
    setWasStudio(studio)
    const named = panelOnReturn(wasStudio, studio, window.location.search)
    if (named) {
      setPanel(named)
      setOpener(named)
    }
  }
  const moves = useAddressMoves()
  useEffect(() => {
    if (studio) showParam('panel', panel)
  }, [studio, panel, moves])
  const unread = useUnread(chatSignature(snapshot, room.chat, room.notices), studio && panel === 'chat')
  const peek = useChatPeek(snapshot, room, me, studio && panel === 'chat')
  useAddressedOpens(studio, setPanel, setOpener)
  const brief = useBriefUpdates(studio && panel === 'brief')
  // A passage asked about from the report (PassageBar), until the chat's message takes it.
  const [asked, setAsked] = useState<Passage | null>(null)
  // «Write to Sophia» presses, counted: each one sends the focus to her way in (useAimFocus).
  const [aim, setAim] = useState(0)
  return {
    panel,
    opener,
    aim,
    coversStage: studio && narrow && panel !== null,
    unread,
    /** A new message from someone else, beside the closed chat for a moment (chat-pace.md). */
    peek,
    /** The chat is on screen: its tab open while the room is (a mention is seen only then, A37). */
    chatInView: studio && panel === 'chat',
    brief,
    asked,
    /** A passage asked about: Chat opens, and its message takes the passage (useAskedInto). */
    ask: (passage: Passage) => {
      setAsked(passage)
      setPanel('chat')
      setOpener('chat')
    },
    /** The chat's message took the passage. */
    answered: () => setAsked(null),
    /** «Write to Sophia»: Chat opens, or stays open, and the focus goes to her way in (write-to-sophia-focus.md). */
    write: () => {
      setPanel('chat')
      setOpener('chat')
      setAim((n) => n + 1)
    },
    /** A corner toggle or its key opens, swaps or closes the panel, and is where the focus returns on closing. */
    toggle: (p: Panel) => {
      setPanel((open) => toggled(open, p))
      setOpener(p)
    },
    /** A tab inside the panel, or its Close: the toggle that opened it stays the one the focus returns to. */
    show: setPanel,
  }
}

export type RoomPanel = ReturnType<typeof useRoomPanel>

interface FirstFor {
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  room: ProjectRoom
  panel: RoomPanel
}

/**
 * A new project's first step (docs/plans/first-step.md): while the ledger holds nothing, no goal exists and nobody is
 * in the call, Sophia's line says to tell her what it's for, by voice or in writing. The ledger is the brief's own read.
 */
function useFirstStep({ projectId, identity, snapshot, room, panel }: FirstFor) {
  const { mission, access } = useStudioBrief(projectId, identity, snapshot?.cursor)
  const ledger = access.denied ? undefined : mission.data
  const fresh = isNew({ ledger: ledger?.readState, goals: snapshot?.goals.length ?? 0, inCall: room.status !== 'idle' })
  const roomNotesAvailable = ledger?.roomNotesAvailable === true
  if (!fresh) return { roomNotesAvailable }
  // Both quiet: the dock's Join the room stays the one primary press on the stage.
  const presses = (
    <>
      <Button kind="pill" onClick={() => void room.join()}>
        Talk it through
      </Button>
      <Button kind="pill" onClick={panel.write}>
        Write to Sophia
      </Button>
    </>
  )
  return { line: { ...FIRST_LINE, presses }, roomNotesAvailable }
}

interface Props {
  projectId: string
  identity: Identity
  room: ProjectRoom
  snapshot: Snapshot | undefined
  panel: RoomPanel
  /** What Sophia is looking at, in words, or null (lookingText). */
  looking: string | null
  /** What is being said, held where the room lives (useHeldCaptions): the stage shows it while Chat is closed. */
  captions: readonly CaptionTurn[]
  /** What Sophia made, and putting it away, kept where the room lives (useStageMade). */
  made: StageMadeState
  /** For whoever joined late, the card that offers the meeting so far, kept where the room lives (useCatchUp). */
  catchUp?: ReactNode
  /** The project out of sight, the call still on: what its stage shows is followed by nobody here. */
  background?: boolean
  /**
   * The address is this project's (the route names it). A call's project kept on screen while another opens is
   * visible but not routed: it neither reads nor writes the other's address (Codex on #242).
   */
  routed?: boolean
  /**
   * A call in another project, going on while this one is open: where the panel covers the room on a phone, its row
   * holds that call's switches and Leave instead, as a report's head does (Codex on #632).
   */
  elsewhere?: InCall | null
  exploreResult?: ExploreResultAddress | null | undefined
  onOpenExploreResult?: ((address: ExploreResultAddress) => void) | undefined
  onCloseExploreResult?: (() => void) | undefined
}

/**
 * A passage asked about from the report: the chat's message takes it, before whatever was written there, and the
 * caret goes to the end, where the question goes. Nothing is sent.
 */
function useAskedInto(panel: RoomPanel, draft: RoomDraft, write: (next: RoomDraft, expected?: RoomDraft) => void) {
  const { asked, answered } = panel
  const passageWaiting = !!asked && draft.text.trim() !== '' && draft.target?.recipient !== 'sophia'
  useEffect(() => {
    if (!asked || passageWaiting) return
    write({
      text: askDraft(asked.text, asked.source, draft.text),
      target: draft.target?.recipient === 'sophia' ? draft.target : SOPHIA_WITHOUT_EXCHANGE,
    })
    answered()
    // After the panel's own focus on opening: the message is where the question is typed.
    requestAnimationFrame(() => {
      const field = document.getElementById('converse-draft')
      if (!(field instanceof HTMLTextAreaElement)) return
      field.focus({ preventScroll: true }) // its caret is at the end, after the value it was given
    })
  }, [asked, answered, draft, passageWaiting, write])
  return { draft, onDraft: write, ...(passageWaiting ? { onDismissPassage: answered } : {}) }
}

/** Who came as a guest this visit, so a guest's words stay marked after they leave. */
function useKnownGuests(room: ProjectRoom): ReadonlySet<string> {
  const [known, setKnown] = useState<ReadonlySet<string>>(() => new Set())
  const fresh = room.participants.filter((p) => p.standing === 'guest' && !known.has(p.identity))
  if (fresh.length > 0) setKnown(new Set([...known, ...fresh.map((p) => p.identity)]))
  return known
}

/**
 * The call's switches for the panel's head, while in the call: what Sophia is looking at, then the dock's own switches
 * (CallSwitches: the microphone, text mode while it holds, the camera and the screen while they are on; no Leave,
 * which the dock keeps). The head shows them only where the panel covers the dock (760 px and below), so the icon and
 * its pressed state carry the meaning, as in the dock on a phone. The looking line is for the eye: the dock's own is
 * the one announced. The report pane's head shows them too where it covers the dock or the mini dock (SMC-M03);
 * `keys`: the tips name the room's keys only where they work, in the room.
 */
export function PanelCallSwitches({
  room,
  looking,
  keys = true,
}: {
  room: ProjectRoom
  looking: string | null
  keys?: boolean
}) {
  const me = room.participants.find((p) => p.local)
  if (!me) return null
  return (
    <>
      <LookingIndicator text={looking} quiet />
      <CallSwitches
        sending={sendingOf(me)}
        controls={{
          setMicrophone: (on) => void room.setMicrophone(on),
          setCamera: (on) => void room.setCamera(on),
          setScreenShare: (on) => void room.setScreenShare(on),
        }}
        textMode={{ on: room.textMode, onVoice: () => void room.setTextMode(false) }}
        keys={keys}
      />
    </>
  )
}

interface Extras {
  snapshot: Snapshot | undefined
  room: ProjectRoom
  made: StageMadeState
  panel: RoomPanel
  common: { projectId: string; identity: Identity; me: string; names: ReadonlyMap<string, string> }
  spoken: string | null
  catchUp: ReactNode
  /** The project out of sight, the call still on (ProjectShell's `background`). */
  background: boolean
}

/**
 * Under her line in Converse, what she made (with Show everyone, where it is offered); and what the room shows to
 * everyone: presented on the stage, or the card that says who shows what.
 */
function useUnderTheLine(extras: Extras, chatOpen: boolean) {
  const { snapshot, room, made, panel, common, spoken, catchUp, background } = extras
  const present = useStagePresent(snapshot, room, { ...common, spoken, background })
  const show = showRenderOf(snapshot, room, common)
  const object = madeOnTheStage(made, room, { chatOpen, anyOpen: panel.panel !== null }, { ...common, show })
  // On the stage: what is shown to everyone, and, for whoever joined late, the meeting so far (A13, the flag's).
  const showing =
    present.card || catchUp ? (
      <>
        {present.card}
        {catchUp}
      </>
    ) : undefined
  return { present, under: object, showing }
}

/** Other words people type for the chat and the brief (docs/plans/palette-also.md). */
const PANEL_ALSO = {
  chat: ['sophia', 'ask', 'talk'],
  people: ['participants', 'who', 'mute'],
  brief: ['summary', 'decisions'],
} as const

const PANEL_KEY = { chat: 'c', people: 'p', brief: 'b' } as const

/** The lenses this Studio offers; one is no choice, so then no bar, no palette row and no key (prod-honesty.md). */
const LENSES_SHOWN = lensesShown(VISION)
const CHOOSES = LENSES_SHOWN.length > 1
/** On the pilot the other one is a design that is open here (VP-08): with none it only said so, and there is only the room. Where what she makes is
 * on the board of that (map/make/) it is seen, asked to be otherwise and approved there. */
const choosesHere = (design: ExploreResultAddress | null | undefined): boolean =>
  CHOOSES && (!WAY || VISION || (!!design && !MAKINGS) || new URLSearchParams(window.location.search).has('loop'))

/** The room's own keys, as commands: a lens by its number, Chat and the brief by their letters, said by their state. */
function useShellKeys(setLens: (lens: Lens) => void, panel: RoomPanel, chooses: boolean) {
  const toggle = (which: 'chat' | 'people' | 'brief', words: string) => ({
    id: which,
    words: `${panel.panel === which ? 'Close' : 'Open'} the ${words}`,
    group: 'view' as const,
    key: PANEL_KEY[which],
    also: PANEL_ALSO[which],
    run: () => panel.toggle(which),
  })
  const lenses = chooses ? LENSES_SHOWN : []
  useCommands([
    ...lenses.map((l, i) => ({
      id: `lens-${l}`,
      words: `${LENS_LABEL[l]} lens`,
      group: 'view' as const,
      key: String(i + 1),
      run: () => setLens(l),
    })),
    toggle('chat', 'chat'),
    toggle('people', 'people in the call'),
    toggle('brief', 'brief'),
  ])
}

function RoomPanelToggles({ panel, briefReturn }: { panel: RoomPanel; briefReturn: string | undefined }) {
  return (
    <PanelToggles
      open={panel.panel}
      onToggle={panel.toggle}
      unread={panel.unread}
      updated={panel.brief.updated}
      peek={panel.peek}
      briefReturn={briefReturn}
    />
  )
}

/** The panel's call row and its note: this room's, or another project's call going on while this one is open. */
function panelCallOf(room: ProjectRoom, looking: string | null, open: Panel | null, elsewhere?: InCall | null) {
  const roomNote = room.mediaError ?? room.error
  if (elsewhere) return { call: <CallPillSwitches call={elsewhere} />, note: elsewhere.note, roomNote }
  return {
    call: <PanelCallSwitches room={room} looking={looking} />,
    note: panelNote(open, room.mediaError, room.error),
    roomNote,
  }
}

function roomMessageAccess(
  owns: boolean,
  ready: boolean,
  membership: { role: string } | undefined,
  roomNotesAvailable: boolean,
) {
  const role = membership?.role
  return {
    member: ready && !!membership,
    canSaveRoomNote: owns && ready && roomNotesAvailable && (role === 'admin' || role === 'editor'),
  }
}

/** The lens that is on, and the bar that changes it with its keys, where there is a choice. */
function useLenses(
  kept: Lens,
  setLens: (lens: Lens) => void,
  panel: RoomPanel,
  design: ExploreResultAddress | null | undefined,
) {
  const chooses = choosesHere(design)
  const lens = chooses ? kept : 'converse'
  useShellKeys(setLens, panel, chooses)
  return { lens, bar: chooses ? <LensSwitcher lens={lens} onChange={setLens} /> : null }
}

export function StudioShell(props: Props) {
  const { projectId, identity, room, snapshot, panel, looking, captions: held, made, catchUp = null } = props
  const background = props.background ?? false
  // Out of sight for its call, or not the project the address names, the shell is not the page's: left alone.
  const owns = !background && props.routed !== false
  const { state, setLens, roomDraft, setRoomDraft } = useViewerState(accountOf(identity), projectId, owns)
  const chatDraft = useAskedInto(panel, roomDraft ?? EMPTY_ROOM_DRAFT, setRoomDraft)
  const { data: membership, isSuccess: memberReady } = useMembership(projectId, identity.name, identity.token)
  const me = membership?.actorId ?? ''
  const names = useKnownNames(room)
  const lenses = useLenses(state.lens, setLens, panel, props.exploreResult)
  const { call, note, roomNote } = panelCallOf(room, looking, panel.panel, props.elsewhere)
  const explore = useStudioExplore({ ...props, owns, membership, call })
  const native = useRoomNativePreview({ projectId, identity, me }, owns, membership?.role, panel, explore.authority)
  const common = { projectId, identity, me, names, exploreNote: explore.note, nativeDesign: native.design }
  const captions = useStageCaptions(held, room, panel.panel === 'chat', { me, names, guests: useKnownGuests(room) })
  const stageExtras = { snapshot, room, made, panel, common, spoken: latestSpoken(held), catchUp, background }
  const { present, under, showing } = useUnderTheLine(stageExtras, panel.panel === 'chat')
  const { roomNotesAvailable, ...firstStep } = useFirstStep({ projectId, identity, snapshot, room, panel })
  // Only the foreground room is a landmark. Keeping the same element preserves the open draft and chat position.
  return (
    <div className="studio" data-content role={background ? undefined : 'main'}>
      <RoomStage
        {...{ room, snapshot, projectId, identity }}
        inert={panel.coversStage}
        lensBar={lenses.bar}
        lensBody={<LensBody lens={lenses.lens} made={under} tabs={lenses.bar !== null} />}
        captions={captions}
        presented={present.presented}
        showing={showing}
        {...firstStep}
        corner={<RoomPanelToggles panel={panel} briefReturn={native.label} />}
      />
      {explore.session}
      <SidePanel
        open={panel.panel}
        coversStage={panel.coversStage}
        opener={panel.opener}
        aim={panel.aim}
        onOpen={panel.show}
        onClose={native.closePanel}
        chat={
          <Conversation
            {...common}
            key={`${accountOf(identity)}:${projectId}`}
            snapshot={snapshot}
            room={room}
            {...roomMessageAccess(owns, memberReady, membership, roomNotesAvailable)}
            inView={panel.chatInView}
            {...chatDraft}
            onShowRoom={() => panel.show(null)}
          />
        }
        people={<PeoplePanel room={room} projectId={projectId} identity={identity} />}
        brief={<BriefWithTasks common={common} cursor={snapshot?.cursor} onRevision={panel.brief.onRevision} />}
        call={call}
        note={note}
        roomNote={roomNote}
      />
    </div>
  )
}

type BriefView = Omit<ComponentProps<typeof MissionPanel>, 'cursor' | 'onRevision'>

type BriefOwner = Pick<BriefView, 'projectId' | 'identity' | 'me'>

function nativeBriefScope({ identity, projectId, me }: BriefOwner, owns: boolean, role: string | undefined) {
  if (!NATIVE_STATIC_DESIGN || !owns || (role !== 'admin' && role !== 'editor')) return null
  return JSON.stringify([accountOf(identity), projectId, me])
}

function useRoomNativePreview(
  who: BriefOwner,
  owns: boolean,
  role: string | undefined,
  panel: RoomPanel,
  authority: ReturnType<typeof useExploreAuthority>,
) {
  const { identity, projectId, me } = who
  const key = nativeBriefScope(who, owns, role)
  const previewRoom = useNativePreviewRoom(key, panel.panel === 'brief')
  const closePanel = () => {
    if (panel.panel === 'brief' && previewRoom.leave()) panel.toggle('brief')
    else panel.show(null)
  }
  const staticDesign: BriefView['nativeDesign'] = key
    ? (brief) => (
        <NativePreviewRoom.Provider value={previewRoom.navigation}>
          <NativeBriefDesign
            key={key}
            actorId={me}
            projectId={projectId}
            identity={identity}
            brief={brief}
            visible={panel.panel === 'brief'}
          />
        </NativePreviewRoom.Provider>
      )
    : undefined
  const interactive = interactiveBrief(who, owns && authority, panel.panel === 'brief')
  const design: BriefView['nativeDesign'] = NATIVE_INTERACTIVE
    ? (brief) => (
        <>
          {staticDesign?.(brief)}
          {interactive?.(brief)}
        </>
      )
    : staticDesign
  return { design, label: previewRoom.label, closePanel }
}

function interactiveBrief(
  { identity, projectId, me }: BriefOwner,
  authority: ReturnType<typeof useExploreAuthority> | false,
  visible: boolean,
): BriefView['nativeDesign'] {
  if (!NATIVE_INTERACTIVE || !authority || !authority.allowed) return undefined
  return (brief) => (
    <NativeBriefInteractive
      key={JSON.stringify([accountOf(identity), projectId, me])}
      actorId={me}
      projectId={projectId}
      identity={identity}
      brief={brief}
      visible={visible}
      mayAct={authority.current}
    />
  )
}

/** The brief, and under it the project's tasks (A39, the tasks flag's; nothing without it). */
function BriefWithTasks(props: {
  common: BriefView
  cursor: string | undefined
  onRevision: NonNullable<ComponentProps<typeof MissionPanel>['onRevision']>
}) {
  const { common, cursor, onRevision } = props
  return (
    <>
      <MissionPanel {...common} cursor={cursor} onRevision={onRevision} />
      <ProjectTasks projectId={common.projectId} identity={common.identity} cursor={cursor} />
    </>
  )
}

/**
 * The lens's own body under Sophia's line: what she made, in Converse; what is coming, in the others. `tabs`: a lens
 * bar labels it; with one lens offered nothing does, so it is no tab's panel.
 */
function LensBody({ lens, made, tabs }: { lens: Lens; made: ReactNode; tabs: boolean }) {
  return (
    <div id="lens-stage" className="lens-body" {...(tabs && { role: 'tabpanel', 'aria-labelledby': `lens-${lens}` })}>
      {lens === 'converse' ? made : <ComingLens lens={lens} />}
    </div>
  )
}

function ComingLens({ lens }: { lens: Exclude<Lens, 'converse'> }) {
  const coming = COMING[lens]
  return (
    <div className="coming">
      <span className="eyebrow">{LENS_LABEL[lens]}</span>
      <h2>{coming.title}</h2>
      <p>{coming.body}</p>
    </div>
  )
}
