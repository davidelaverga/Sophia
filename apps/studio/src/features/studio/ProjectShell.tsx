// ProjectShell (architecture 04 §3): project header, view navigation, the one project feed every view
// shares, and the room connection, which outlives view changes: joining in Studio and reading Goals
// keeps you in the room. Views change the address, never the project. The call also outlives leaving the
// project for home or the personal space: the shell stays mounted out of sight (`background`), takes no keys,
// and reports the call upward (`onCall`) so the places' bar shows it with Leave one tap away.
import { taskPeople } from '../artifacts/task-view.ts'
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import type { Membership, Snapshot } from '@sophia/contracts'
import { Icon, SwapLabel, Tip } from '@sophia/ui'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { projectTitle, useDocumentTitle } from '../../app/document-title.ts'
import {
  allOf,
  exploreResultPath,
  routePath,
  type AllView,
  type ExploreResultAddress,
  type Place,
  type View,
  viewsShown,
} from '../../app/route.ts'
import { inPilot } from '../../app/yours.ts'
import { PlacesNav } from '../../app/PlacesNav.tsx'
import type { PickProps } from './ProjectPick.tsx'
import { CommandsHost } from '../../app/CommandsHost.tsx'
import { NEXT } from '../../app/next.ts'
import { WORK_PLACE } from '../../app/place-names.ts'
import { useCommands, useOffered } from '../../app/useCommands.ts'
import { ATTENTION } from '../../app/attention.ts'
import { useForYou } from '../../app/for-you.ts'
import { CreativeFlowPilot, pilotExplore, useCreativeFlowPilot, usePilot } from '../../app/creative-flow-pilot.ts'
import { CONVERSATIONS, KNOWLEDGE_WORK, VISION } from '../../app/vision.ts'
import { SEARCHABLE } from '../../api/search.ts'
import { hintBefore } from '../conversation/message-before.ts'
import { offerToRoom } from '../conversation/words-offered.ts'
import { ProjectGoProvider, useArrival } from './project-go.tsx'
import { TaskDone } from './DoneHere.tsx'
import { SLOW_NOTE, useSlow } from '../../app/useSlow.ts'
import { LobbyPanel } from '../access/LobbyPanel.tsx'
import { INVITE_TABS } from '../access/access-view.ts'
import { paramIn } from '../../app/address-param.ts'
import { ArchivedLine } from './Archive.tsx'
import { canInvite, useProjectMembership, type SheetContext } from '../access/useAccess.ts'
import { WorkPassageDestination } from '../conversations/WorkPassageDestination.tsx'
import type { SelectedWorkPassage } from '../artifacts/PassageBar.tsx'
import { isOrder, MAP, type Order } from '../../app/map.ts'
import { useFoot } from '../map/foot.ts'
import type { OpensProps } from '../map/Opens.tsx'
import type { SectionStageProps } from '../map/SectionStage.tsx'
import { DocumentViewerProvider } from '../artifacts/DocumentViewer.tsx'
import { InPlaceLinks } from './InPlaceLinks.tsx'
import type { InStudio } from '../../app/in-place.ts'
import { KnowledgeReports } from '../artifacts/KnowledgeReports.tsx'
import { CarriedIn } from '../artifacts/CarriedIn.tsx'
import { sendingOf } from '../voice/CallSwitches.tsx'
import { useFigureParts } from '../voice/figures.tsx'
import { MiniDock, RoomSwitches } from '../voice/MiniDock.tsx'
import { StopLooking } from '../voice/SophiaControls.tsx'
import { grows } from '../../app/panel/worn.ts'
import { FullView } from './FullView.tsx'
import { useSlot } from '../voice/pill-slot.ts'
import { CallPill, CallPillSwitches, type InCall } from '../voice/CallPill.tsx'
import { CallInReach } from '../../app/call-in-reach.tsx'
import { askedJoin, shortName } from '../voice/room-view.ts'
import { withOwnName } from '../voice/own-name.ts'
import { useOnline } from '../personal/online.ts'
import { showsOf } from '../voice/dock-words.ts'
import { lookingText } from '../voice/sophia-view.ts'
import { useHeldCaptions } from '../voice/StageCaptions.tsx'
import { useStageMade } from '../voice/StageMade.tsx'
import { showRenderOf } from '../voice/StagePresent.tsx'
import { ProjectSearch, SearchButton } from '../search/SearchSheet.tsx'
import { VIEW_LABEL } from './ViewNav.tsx'
import { useCatchUp } from '../voice/CatchUp.tsx'
import { CameWhileAway, useUnseenWhileHidden, type Reads } from '../conversation/unread-title.ts'
import { openAcross } from '../work/planning/decision-alert.ts'
import { useDecisionAlert } from '../work/planning/useDecisionAlert.ts'
import { MeetingRecapOnLeave } from '../voice/MeetingRecap.tsx'
import { useProjectRoom, type LeaveHow, type ProjectRoom } from '../voice/useProjectRoom.ts'
import { CALL_END } from '../voice/call-end.ts'
import { browserTabs } from '../voice/call-tabs.ts'
import { useMedia, WIDE } from '../../app/useMedia.ts'
import { createPortal } from 'react-dom'
import { GoalList, type GoalPlan } from '../work/GoalList.tsx'
import { useExploreAuthority } from '../explore/useStudioExplore.tsx'
import { WorkspaceTasks } from '../work/WorkspaceTasks.tsx'
import { WorkPulse } from '../work/WorkPulse.tsx'
import { PendingView, type PendingViewName } from './PendingView.tsx'
import { GOAL, MESSAGE, showInAddress } from '../resources/link.ts'
import { WelcomeBand } from '../access/WelcomeBand.tsx'
import { ADDRESS_NAMED } from '../resources/useAddressed.ts'
import { useKnownNames } from './useKnownNames.ts'
import { ArrivalSince } from '../updates/ArrivalSince.tsx'
import { UpdatesView } from '../updates/UpdatesView.tsx'
import { Connections } from '../connections/Connections.tsx'
import { ConversationsView } from '../conversations/ConversationsView.tsx'
import {
  blockedBy,
  callEndedByRemoval,
  isStale,
  readsServedBoard,
  REMOVED_MID_CALL,
  shownConnection,
  type Blocked,
} from './project-door.ts'
import { useOnBackForward } from '../../app/useOnBackForward.ts'
import { PanelCallSwitches, StudioShell, useRoomPanel, type RoomPanel } from './StudioShell.tsx'
import { lensInAddress } from './viewer-state.ts'
import { useProjectFeed, type Connection } from './useProjectFeed.ts'
import { ViewNav } from './ViewNav.tsx'
import { useServedWork, type ServedWork } from '../work/planning/ServedWork.tsx'
import type { Feed } from '../../projectors/projection.ts'
import { Mark } from '../../app/Mark.tsx'
import { atOnce } from './at-once.tsx'
import { ProjectName } from './ProjectName.tsx'
import { ConnectionPill } from './ConnectionPill.tsx'
import { HandSaidLine } from '../voice/HandSaidLine.tsx'
import { ViewFailed } from './ViewFailed.tsx'

// The Violet pilot's Studio loop (docs/missions/2026-12-16-violet-pilot, VP-08): its own chunk, asked for only where the
// build makes the pilot available, and drawn only where this person has it on. It draws on the room's Build lens.
const NextStudio =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy(() => import('../../next/studio/NextStudioMount.tsx').catch(() => ({ default: () => null })))
    : null

// The project's map (docs/plans/project-map.md): its own chunk, asked for only where the build turns it on.
const ProjectMap =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? atOnce(async () => (await import('../map/ProjectMap.tsx')).ProjectMap)
    : null

// The project's one model behind every other view of it (features/map/world): the map's own flag, and its own chunk. One that
// can't be fetched is none: the view stands on its own ground.
const SectionStage =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? atOnce(() =>
        import('../map/SectionStage.tsx').then(
          (m): ComponentType<SectionStageProps> => m.SectionStage,
          (): ComponentType<SectionStageProps> => () => null,
        ),
      )
    : null

// How a project opens, or that it couldn't (docs/plans/one-sophia.md): the pilot's. Where it can't be fetched, the notice is today's.
const Opens =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? atOnce(() =>
        import('../map/Opens.tsx').then(
          (m): ComponentType<OpensProps> => m.Opens,
          (): ComponentType<OpensProps> =>
            ({ plain }) =>
              plain,
        ),
      )
    : null

// Sophia with the person in a project, and nobody else's (docs/plans/sophia-in-projects.md): the pilot's, and its own chunk.
const InRoom =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy(() =>
        import('../../next/room/InRoom.tsx')
          .then((m) => ({ default: m.InRoom }))
          .catch(() => ({ default: () => null })),
      )
    : null

// The Invite sheet (and its QR encoder) loads the first time someone opens it.
const InviteSheet = lazy(() => import('../access/InviteSheet.tsx').then((m) => ({ default: m.InviteSheet })))

/**
 * A closed door closes the call too. Signed out or no longer a member, the project's screen gives way to a notice
 * with no dock: the call must not stay open behind it with a microphone nobody can mute. Whether a removal ended a
 * call here is read as the door closes, before that leave (callEndedByRemoval), for the notice to say.
 */
function useLeaveBehindClosedDoor(blocked: Blocked | null, room: ProjectRoom, projectId: string): boolean {
  const leave = useRef(room.leave)
  useEffect(() => {
    leave.current = room.leave
  })
  const [door, setDoor] = useState({ blocked, callEnded: false })
  if (door.blocked !== blocked) {
    const call = {
      on: isInCall(room) || room.rejoining,
      takenOut: room.error === CALL_END.removed.note,
      left: browserTabs.left(projectId),
    }
    setDoor({ blocked, callEnded: callEndedByRemoval(blocked, call) })
  }
  const closed = blocked === 'expired' || blocked === 'denied'
  useEffect(() => {
    if (closed) void leave.current()
  }, [closed])
  return door.callEnded
}

/**
 * The tab names the project and counts what waits: who is at its door, the messages written in the room while the tab
 * was hidden (unread-title.md), and what waits on this person (`mine`): the requests in their tools and the decisions on
 * the board (decision-alert.md), so a tab in the background still calls. Shown again, the messages it counted are what
 * came while the person was away, for the room's chat to mark, with what the snapshot read again then brings
 * (messages-while-away.md).
 */
function useTabTitle(snapshot: Snapshot | undefined, me: string | null, mine = 0, reads?: Reads, inCall = false) {
  const { count, whileAway } = useUnseenWhileHidden(snapshot?.discussion, me, reads, inCall)
  const waiting = (snapshot?.lobby.filter((e) => e.status === 'waiting').length ?? 0) + mine + count
  useDocumentTitle(snapshot ? projectTitle(snapshot.title, waiting) : null)
  return whileAway
}

/**
 * A project that is slow to open says so (useSlow.ts), where the lobby would float: under the bar, out of the way.
 * A project that cannot be shown has its notice instead.
 */
function OpeningNote({ loaded, blocked }: { loaded: boolean; blocked: Blocked | null }) {
  // In the pilot it is said where she is (features/map/Opens.tsx).
  if (!useSlow(!loaded && !blocked) || Opens) return null
  return (
    <p className="wait-note arrive" role="status">
      {SLOW_NOTE}
    </p>
  )
}

/**
 * Under the bar: a slow opening said, or, once open, the newcomer's welcome (newcomer-welcome.md); and, its status there
 * from the first frame, what changed since the person last looked (project-arrival-since.md).
 */
interface UnderProps {
  /** The shell's own: its project, viewer and view, and whether it opened to join its call (Join the room, Rejoin). */
  shell: Pick<Props, 'projectId' | 'identity' | 'view' | 'onShow' | 'joinOnOpen' | 'background'>
  loaded: boolean
  blocked: Blocked | null
  /** Its call: a project kept out of sight (`background`) is always in one, so that says nothing here either. */
  room: ProjectRoom
  snapshot: Snapshot | undefined
}

function UnderTheBar({ shell, loaded, blocked, room, snapshot }: UnderProps) {
  const { projectId, identity, view, onShow } = shell
  const open = loaded && !blocked
  return (
    <>
      {/* Others' raised hands, said once for the whole call, on every view (hand-and-sync-announced.md). */}
      <HandSaidLine said={room.handSaid} />
      <ArrivalSince
        projectId={projectId}
        identity={identity}
        drawn={open && !atTheDoor(snapshot)}
        inCall={callOn(room, shell.joinOnOpen ?? false)}
        atUpdates={view === 'updates'}
        onUpdates={() => onShow('updates')}
      />
      {InRoom && NEXT && !blocked && !shell.background && (
        <Suspense fallback={null}>
          <InRoom view={view} inCall={callOn(room, shell.joinOnOpen ?? false)} onShow={onShow} />
        </Suspense>
      )}
      {open ? (
        <WelcomeBand projectId={projectId} identity={identity} snapshot={snapshot} onGoals={() => onShow('goals')} />
      ) : (
        <OpeningNote loaded={loaded} blocked={blocked} />
      )}
    </>
  )
}

const isInCall = (room: ProjectRoom) => room.status === 'live' || room.status === 'reconnecting'

/** Someone waits at the door: the lobby floats in the corner under the bar, where the arrival's card would go. */
const atTheDoor = (snapshot: Snapshot | undefined) => !!snapshot?.lobby.some((e) => e.status === 'waiting')

/** In its call, or on the way in: joining, or asked to join as the project opens, before the room can. */
const callOn = (room: ProjectRoom, asked: boolean) => asked || room.status === 'joining' || isInCall(room)

interface ShareProps {
  invites: boolean
  projectId: string
  onInvite: () => void
}

/** Invite for editors and admins; for viewers, the project's link. */
function Share({ invites, projectId, onInvite }: ShareProps) {
  return invites ? <InviteButton onClick={onInvite} /> : <CopyLinkButton projectId={projectId} />
}

/**
 * A call in this project's room, as the rest of the app sees it: where it is, what this person is sending (each shown
 * with its off switch wherever they are), and the room's own switches. Plain values and stable functions, so reporting
 * it upward re-renders nothing unless something a person can see changed.
 */
export interface ProjectCall {
  projectId: string
  title: string
  sending: { microphone: boolean; camera: boolean; screen: boolean }
  /** Text mode while it holds (Sophia not heard, the microphone off): said wherever the call shows. */
  textMode: boolean
  /** What Sophia is looking at, in words, or null: said wherever the call shows. */
  looking: string | null
  /** What stopped a device in this call, in words, or null. */
  note: string | null
  leave: (how?: LeaveHow) => Promise<void>
  setMicrophone: (on: boolean) => Promise<void>
  setCamera: (on: boolean) => Promise<void>
  setScreenShare: (on: boolean) => Promise<void>
  leaveTextMode: () => Promise<void>
}

interface Props {
  projectId: string
  view: View
  identity: Identity
  /** The account control (AccountMenu), the same in every bar. */
  account: React.ReactNode
  onShow: (view: View) => void
  /** Another project, at where a link in a message names (studio-links-in-place.md); absent, those keep a new tab. */
  onOpenProject?: (at: InStudio) => void
  exploreResult?: ExploreResultAddress | null | undefined
  onOpenExploreResult?: ((address: ExploreResultAddress) => void) | undefined
  /** Home: the two doors. A call goes on (the places' bar shows it). */
  onLeave: () => void
  /** Back to the projects, in Work: where a closed door sends you. */
  onWork: () => void
  /** To any of the places, and to what is seen of all of the projects (docs/plans/navigation.md). */
  places?: { go: (place: Place) => void; all: (all: AllView | null) => void; locked: boolean } | undefined
  onSignOut: () => void
  showRoleNotice?: (message: string) => void
  /** Out of sight while its call goes on: nothing here is on screen or takes a key. */
  background?: boolean
  /** The project the address names (false: a call's project kept out of sight while another is on screen). */
  routed?: boolean
  /**
   * The call started or changed (what is being sent), or ended (null): with why (call-end.ts) when this person didn't
   * leave it, so wherever they are it can be said.
   */
  onCall?: (call: ProjectCall | null, ended?: string | null) => void
  /**
   * This person's call, when its room is another project's: the head shows it in place of this room's own (the places'
   * bar's pill), so it goes on in sight with its switches and Leave (call-stays-across-projects.md).
   */
  elsewhere?: InCall | null
  /** Opened by "Join the room": join as soon as the room can. */
  joinOnOpen?: boolean
  onJoinHandled?: () => void
  /** Opened by Home's first run «With a team» (home-first-run.md): the Invite sheet opens as soon as it can. */
  inviteOnOpen?: boolean
  onInviteHandled?: () => void
  /**
   * The name this person saved (one-truth.md): their own tile, row and hand read it at once, while the others
   * see it from their next join. Absent (the fixtures), the call's own name stands.
   */
  ownName?: string | null
  /**
   * The Resources view's content, once something serves the project's resources (SCM-01/02); until then the view says
   * it is coming. The resource fixture fills it (fixtures/resources.tsx).
   */
  resources?: React.ReactNode
  /**
   * Each goal's plan from the lead, by the goal's id, shown in Tasks inside that goal's row, once something serves
   * plans (SCM-04, LFE-07.1); until then Tasks shows the goals alone. The work fixture fills it (fixtures/work.tsx).
   * Each plan's board needs the open requests (`actions`), or no waiting task says whom it waits on.
   */
  plans?: Readonly<Record<string, GoalPlan>>
  /** Requests waiting on this person in their own tools (ResourcePanel's actions): counted in the tab's title. */
  resourcesWaiting?: number
}

/**
 * Tells the app whether this project's room holds a call, and what the call's other places must say (what this person
 * sends, text mode, what Sophia is looking at, what stopped a device), whenever that changes.
 */
function useReportCall(
  projectId: string,
  title: string | undefined,
  room: ProjectRoom,
  looking: string | null,
  onCall: Props['onCall'],
) {
  const report = useRef(onCall)
  const latest = useRef(room)
  useEffect(() => {
    report.current = onCall
    latest.current = room
  })
  const [switches] = useState(() => ({
    leave: (how?: LeaveHow) => latest.current.leave(how),
    setMicrophone: (on: boolean) => latest.current.setMicrophone(on),
    setCamera: (on: boolean) => latest.current.setCamera(on),
    setScreenShare: (on: boolean) => latest.current.setScreenShare(on),
    leaveTextMode: () => latest.current.setTextMode(false),
  }))
  const { microphone, camera, screen } = sendingOf(room.participants.find((p) => p.local))
  // A dropped call coming back on its own is still this person's call (call-rejoin.md): its project stays mounted out
  // of sight, and the places' bar keeps it with Leave, which stops the try; a try that fails ends it there.
  const inCall = isInCall(room) || room.rejoining
  const { textMode, mediaError: note } = room
  useEffect(() => {
    const sending = { microphone, camera, screen }
    const call = { projectId, title: title ?? 'the project', sending, textMode, looking, note, ...switches }
    // Out of the call, the room's note says why it ended when this person didn't leave (useProjectRoom).
    report.current?.(inCall ? call : null, inCall ? null : latest.current.error)
  }, [inCall, projectId, title, microphone, camera, screen, textMode, looking, note, switches])
  useEffect(() => () => report.current?.(null), [])
}

/**
 * "Join the room" from Work, or a toast's Rejoin: once the project has loaded and the room can be joined, join it,
 * once. Offline, at once: that join says offline and asks for nothing, and none waits to join on its own once the
 * network is back (askedJoin). A tick after the shell's effects, not during them: a project already read can join on
 * its first effects, and a remount at once (React's strict mode, in development) would end that join as the room
 * unmounts (useRoomConnection), leaving «Joining…» (call-ends-on-open.md). A call already there answers it
 * (askedJoin): the person joined it themselves before pressing Rejoin.
 */
function useJoinOnOpen(room: ProjectRoom, joinOnOpen: boolean, onHandled: (() => void) | undefined) {
  const done = useRef(false)
  const online = useOnline()
  useEffect(() => {
    if (!joinOnOpen || done.current) return undefined
    const asked = askedJoin(room.status, room.ready, online)
    if (asked === 'answered') {
      done.current = true
      onHandled?.()
    }
    if (asked !== 'join') return undefined
    const settled = setTimeout(() => {
      done.current = true
      void room.join()
      onHandled?.()
    }, 0)
    return () => clearTimeout(settled)
  }, [joinOnOpen, room, onHandled, online])
}

/**
 * The decisions on the board waiting on the viewer (decision-alert.md): how many, for the tab's number, and a new one
 * heard while the tab is hidden. None while the board hasn't been read, or the shell is in the background.
 */
function useDecisionsWaiting(shown: Snapshot | undefined, plans: ServedWork['plans'], projectId: string): number {
  const open = shown && openAcross(plans)
  useDecisionAlert(open, projectId, shown?.title ?? '')
  return open?.length ?? 0
}

/**
 * What the shell does for the rest of the app: its tab title while on screen, its call reported, a join on arrival,
 * and no call kept behind a closed door. What came while the tab was hidden goes to the room's chat; what waits on this
 * person, by the view where it is answered, to the views' row (needs-you-in-project.md); whether a removal ended a call
 * here goes to the notice.
 */
function useBeyondTheView(
  props: Props,
  snapshot: Snapshot | undefined,
  room: ProjectRoom,
  blocked: Blocked | null,
  viewer: { me: string | null; plans: ServedWork['plans']; reads: Reads },
) {
  const callEnded = useLeaveBehindClosedDoor(blocked, room, props.projectId)
  const shown = props.background ? undefined : snapshot
  const decisions = useDecisionsWaiting(shown, viewer.plans, props.projectId)
  // As the board of Tasks counts it, where that is what draws the project.
  const work = useForYou(props.projectId) ?? decisions
  const reads = props.background ? undefined : viewer.reads
  const tools = shown ? (props.resourcesWaiting ?? 0) : 0
  const whileAway = useTabTitle(shown, viewer.me, tools + work, reads, isInCall(room))
  const looking = lookingIn(room, snapshot)
  useReportCall(props.projectId, snapshot?.title, room, looking, props.onCall)
  useJoinOnOpen(room, props.joinOnOpen ?? false, props.onJoinHandled)
  return { whileAway, callEnded, waiting: { work, resources: tools } }
}

/** Other words people type for each view (docs/plans/palette-also.md): «what changed» is Updates, «sophia» Conversations. */
const VIEW_ALSO: Readonly<Record<View, readonly string[]>> = {
  studio: ['room', 'call'],
  map: ['overview', 'islands'],
  conversations: ['sophia', 'ask', 'chat'],
  goals: ['outcomes'],
  work: ['board', 'plan'],
  knowledge: ['reports', 'library', 'docs'],
  updates: ['what changed', 'recap', 'news'],
  resources: ['tools', 'agents', 'sessions'],
}

/** The views a person can go to from here, each a command without a key (docs/plans/commands.md). */
const viewCommands = (view: View, onShow: (view: View) => void) =>
  viewsShown(VISION, CONVERSATIONS, ATTENTION)
    .filter((v) => v !== view)
    .map((v) => ({
      id: `view-${v}`,
      // The pilot's rows say «Go» before them.
      words: inPilot(VIEW_LABEL[v], `Go to ${VIEW_LABEL[v]}`),
      group: 'go' as const,
      also: VIEW_ALSO[v],
      run: () => onShow(v),
    }))

/**
 * H goes home and W to the projects, from a project as from every place; I invites, where the viewer may; `/`
 * searches the project (A13 behind the vision flag, A38 behind the search flag); and every other view by its words.
 * All as commands: the keys bound, and the palette and the index told.
 */
function useProjectKeys(
  go: { onLeave: () => void; onWork: () => void; invite: () => void; search: () => void; show: (view: View) => void },
  at: { view: View; inviting: boolean; mayInvite: boolean; shown: boolean; blocked: boolean },
) {
  // `/` taken by a view's own search, where one is mounted: Tasks with plans (TaskSearch), Resources (ResourcePanel).
  const slashTaken = useOffered().some((c) => c.key === '/' && c.id !== 'search')
  useCommands(
    [
      { id: 'home', words: 'Home', group: 'go', key: 'h', run: go.onLeave },
      { id: 'work', words: 'Your projects', group: 'go', key: 'w', run: go.onWork },
      // Behind a shut door there are no views to go to: Home and Your projects stay (Codex on #238).
      ...(at.blocked ? [] : viewCommands(at.view, go.show)),
      {
        id: 'invite',
        words: 'Invite someone',
        group: 'do',
        key: 'i',
        also: ['add', 'people', 'members'],
        run: at.mayInvite ? go.invite : undefined,
      },
      {
        id: 'search',
        words: 'Search this project',
        group: 'do',
        // A view's own search on `/` (Tasks with plans, Resources): there the project's keeps its words, not the key; a
        // Tasks view with no plans has none, and `/` stays the project's (Codex on #238).
        key: slashTaken ? undefined : '/',
        also: ['find'],
        run: SEARCHABLE && at.shown ? go.search : undefined,
      },
    ],
    !at.inviting,
  )
}

/** What the shell reads of the project: its feed, its room and the viewer's membership. */
function useProject({ projectId, identity, ownName = null }: Pick<Props, 'projectId' | 'identity' | 'ownName'>) {
  const { snapshot, feed, connection, checkedAt } = useProjectFeed(projectId, identity.name, identity.token)
  const room = withOwnName(useProjectRoom(projectId, identity.token, snapshot.data), ownName)
  const membership = useProjectMembership(
    projectId,
    identity.name,
    identity.token,
    snapshot.dataUpdatedAt,
    snapshot.data?.audienceRevision,
  ).data
  return { snapshot, feed, connection, checkedAt, room, membership }
}

/** The address names Invite's tab (`?invite=`). */
const inviteAddressed = () => paramIn(window.location.search, 'invite', INVITE_TABS) !== null

/** The two sheets the shell opens itself: inviting (at once when the project was opened to invite), and search. */
function useShellSheets(props: Pick<Props, 'inviteOnOpen' | 'onInviteHandled' | 'routed' | 'background'>) {
  const { inviteOnOpen = false, onInviteHandled } = props
  // An address that names Invite's tab (`?invite=`, focus-kept.md) opens the sheet, unless this shell isn't the
  // address's (kept for its call while another shows). Back or Forward to an entry that names it opens it again; one that
  // doesn't leaves the sheet as it is (addressed-follows-back.md).
  const ours = props.routed !== false && !props.background
  const [inviting, setInviting] = useState(() => inviteOnOpen || (ours && inviteAddressed()))
  useOnBackForward(() => {
    if (ours && inviteAddressed()) setInviting(true)
  })
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    if (!inviteOnOpen) return
    setInviting(true)
    onInviteHandled?.()
  }, [inviteOnOpen, onInviteHandled])
  return {
    inviting,
    setInviting,
    searching,
    setSearching,
    invite: () => setInviting(true),
    search: () => setSearching(true),
  }
}

/** While a call is live in view, a sheet that covers the room's own switches shows them (SheetCall). */
function CallKeptInReach({
  room,
  background,
  elsewhere,
  children,
}: {
  room: ProjectRoom
  background: boolean
  /** The call in another project's room, shown here: a sheet keeps its switches in reach too. */
  elsewhere: InCall | null | undefined
  children: React.ReactNode
}) {
  const own = isInCall(room) && !background ? <RoomSwitches room={room} side="bottom" /> : null
  const call = elsewhere && !background ? <CallPillSwitches call={elsewhere} /> : own
  return <CallInReach.Provider value={call}>{children}</CallInReach.Provider>
}

/** Gives the focus to what a selector names once it is on the page (a view mounting): a few frames at most. */
function focusWhenThere(selector: string, frames = 10) {
  const el = document.querySelector<HTMLElement>(selector)
  if (el) el.focus({ preventScroll: true })
  else if (frames > 0) requestAnimationFrame(() => focusWhenThere(selector, frames - 1))
}

/** Tasks' plans: the page's own (a fixture), else the work board Sophia serves for the project, and its pilot entry (WBC-02). */
function useTasksWork(
  props: Props,
  feed: Feed | null,
  membership: Membership | undefined,
  blocked: Blocked | null,
  searching: boolean,
): ServedWork {
  const { projectId, identity } = props
  const served = useServedWork({
    projectId,
    identity,
    feed,
    actorId: membership?.actorId,
    canAct: canInvite(membership),
    enabled: readsServedBoard(props.view, blocked, !!props.plans, searching),
  })
  // A page's own plans are read already; else the board's first read may still bring tasks (search-honest.md).
  const own = !!props.plans
  return {
    plans: props.plans ?? served.plans,
    board: own ? undefined : served.board,
    taskBoard: own ? undefined : served.taskBoard,
    entry: served.entry,
    boardReading: !own && served.boardReading,
    boardFailed: !own && served.boardFailed,
    retryBoard: served.retryBoard,
  }
}

/** What the door lets through: whether a snapshot ever loaded, why the project is closed, and what may be acted on. */
function doorOf(snapshot: ReturnType<typeof useProjectFeed>['snapshot']) {
  const loaded = snapshot.data !== undefined
  const blocked = blockedBy(snapshot.error, loaded)
  // Behind a closed door the project's last snapshot may still be in the cache: nothing acts on it (Invite, I).
  return { loaded, blocked, shown: blocked ? undefined : snapshot.data }
}

/** The room from this view, for the header's end cluster (docs/plans/dock-header.md): Sophia's «looking» stays visible from every view. */
function headerDock(
  room: ProjectRoom,
  snapshot: Snapshot | undefined,
  onOpen: () => void,
  at?: { who: readonly string[] | null; now: React.ReactNode; stop: React.ReactNode },
) {
  const looking = lookingIn(room, snapshot)
  return <MiniDock {...{ room, looking, onOpen, ...at }} />
}

/** What names a dock control across its move: its key (the words of a pill change with the room's state), else its label. */
const dockKey = (el: Element) =>
  el.getAttribute('data-dock-key') ?? el.getAttribute('aria-label') ?? el.textContent.trim()

/** The views that have the room's dock: not the Studio (the room is the view), not behind a shut door. */
/** In the pilot she says it while it opens (features/map/Opens.tsx): the bar has nothing of its own to say of it, nor comes and goes at each try. */
const opening = (loaded: boolean) => Opens !== null && !loaded
const dockShown = (view: View, blocked: Blocked | null, loaded: boolean) =>
  view !== 'studio' && !blocked && !opening(loaded)

/**
 * The dock moving across the breakpoint is mounted anew under another parent: a control of it that had the focus would
 * lose it to the page. Its name is kept as the focus moves, and the control of the same name takes it back (Codex on
 * #254).
 */
function useDockFocus(wide: boolean) {
  const named = useRef<string | null>(null)
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      // The report pane's call row too: crossing into the wide header it is hidden as the dock's same controls come up
      // there (Codex on #254).
      named.current = el?.closest('.mini-dock, .report-pane-call') ? dockKey(el) : null
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [])
  useLayoutEffect(() => {
    const name = named.current
    const at = document.activeElement
    // Lost to the page, or left on a control no longer drawn (the pane's row, hidden by the move).
    const lost = at === document.body || (at instanceof HTMLElement && at.getClientRects().length === 0)
    if (!name || !lost) return
    // A report open on a narrow screen covers the floating dock: its own call row is the one seen, so it is looked in
    // first (Codex P2 on #254).
    // The report's row first, then the dock: in document order the floating dock comes first and is still drawn under
    // the report (Codex on #281).
    const shown = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].find(
        (b) => dockKey(b) === name && b.getClientRects().length > 0,
      )
    const again = shown('.report-pane-call button') ?? shown('.mini-dock button')
    again?.focus({ preventScroll: true })
  }, [wide])
}

/**
 * The room's dock where the width puts it: in the header on a wide screen, floating (outside the header) on a narrow
 * one; nowhere on the Studio view (the room is the view) or behind a shut door (a closed door shows no project action).
 * A call in another project's room takes its place on every view, behind a shut door too: it goes on, in sight. On a
 * narrow screen it floats as `afloat`, which the shell mounts itself, outside the body that the Studio view and a shut
 * door replace (Codex P1 on #632).
 */
function useDockPlace(
  { projectId, identity, view, onShow, elsewhere }: Props,
  room: ProjectRoom,
  snapshot: Snapshot | undefined,
  shown: boolean,
) {
  const wide = useMedia(WIDE)
  const [foot, parts] = [useFoot(), useFigureParts()]
  useDockFocus(wide && !foot)
  if (elsewhere) {
    const pill = <CallPill call={elsewhere} />
    return wide
      ? { inHeader: pill, floating: null, afloat: null }
      : { inHeader: null, floating: null, afloat: <div className="call-afloat">{pill}</div> }
  }
  const open = () => onShow('studio')
  // At the section's own foot what goes on in the call is told, as the room's has it.
  const goes = { room: open, yours: view === 'work' ? null : () => onShow('work') }
  const now = parts && <parts.CallNow {...{ room, snapshot, projectId, goes }} account={accountOf(identity)} />
  const stop = snapshot && <StopLooking {...{ snapshot, projectId, identity }} />
  const dock = shown ? headerDock(room, snapshot, open, foot ? { who: foot.who, now, stop } : undefined) : null
  // The section has its own place for it, where the Studio has its dock.
  if (foot && dock) return { inHeader: null, floating: createPortal(dock, foot.el), afloat: null }
  return wide ? { inHeader: dock, floating: null, afloat: null } : { inHeader: null, floating: dock, afloat: null }
}

/** Kept out of sight for its call, what goes on in it is told where the call shows then: in its pill. */
function NowInPill({
  on,
  ...is
}: {
  on: boolean
  room: ProjectRoom
  snapshot: Snapshot | undefined
  projectId: string
}) {
  const [slot, parts] = [useSlot(), useFigureParts()]
  if (!on || !isInCall(is.room)) return null
  return slot && parts && createPortal(<parts.CallNow {...is} goes={{ room: slot.open, yours: null }} />, slot.el)
}

/** The header's title: the project's name once read, and for an admin the press that opens its menu. */
function ShellTitle(p: {
  snapshot: ReturnType<typeof useProjectFeed>['snapshot']
  membership: Membership | undefined
  projectId: string
  identity: Identity
  room: ProjectRoom
  onWork: () => void
  pick?: PickProps | undefined
}) {
  const read = p.snapshot.data
  const title = read?.title ?? (Opens ? 'Your project' : doorOf(p.snapshot).blocked ? 'Unavailable' : 'Loading…')
  const role = read ? (p.membership?.role ?? null) : null
  // Left (project-leave.md): the call in this project's room ends, as the person is no longer in it, then Work.
  const onLeft = async () => {
    await p.room.leave()
    p.onWork()
  }
  return <ProjectName {...{ title, role, onLeft }} projectId={p.projectId} identity={p.identity} pick={p.pick} />
}

/**
 * Where the shell stands, for its keys and its sheets. Invite shows only to whoever may invite, behind an open door: a
 * pasted `?invite=` opens nothing for anyone else (focus-kept.md).
 */
function shellAt(s: {
  view: View
  inviting: boolean
  shown: boolean
  blocked: boolean
  membership: Membership | undefined
}) {
  const mayInvite = s.shown && canInvite(s.membership)
  return { view: s.view, inviting: s.inviting && mayInvite, mayInvite, shown: s.shown, blocked: s.blocked }
}

export function ProjectShell(props: Props) {
  const project = useProject(props)
  const door = doorOf(project.snapshot)
  const active = !props.background && props.routed !== false
  const pilot = useCreativeFlowPilot(props.identity, props.projectId, active && !door.blocked)
  return (
    <CreativeFlowPilot.Provider value={pilot}>
      <ProjectShellBody {...props} {...{ project, door }} />
    </CreativeFlowPilot.Provider>
  )
}

interface ProjectShellBodyProps extends Props {
  project: ReturnType<typeof useProject>
  door: ReturnType<typeof doorOf>
}

function ProjectShellBody(props: ProjectShellBodyProps) {
  const { projectId, view, identity, account, onShow, onLeave, onWork, onSignOut } = props
  const { snapshot, feed, connection, checkedAt, room, membership } = props.project
  const { loaded, blocked, shown } = props.door
  const { inviting, setInviting, searching, setSearching, invite, search } = useShellSheets(props)
  const dockAt = useDockPlace(props, room, snapshot.data, dockShown(view, blocked, loaded))
  const work = useTasksWork(props, feed, membership, blocked, searching)
  const viewer = { me: membership?.actorId ?? null, plans: work.plans, reads: snapshot }
  const { whileAway, callEnded, waiting } = useBeyondTheView(props, snapshot.data, room, blocked, viewer)
  const at = shellAt({ view, inviting, shown: !!shown, blocked: !!blocked, membership })
  const inviteFrom = shown && { projectId, identity, membership, shown, room, showRoleNotice: props.showRoleNotice }
  useProjectKeys({ onLeave, onWork, invite, search, show: onShow }, at)
  const notices = { leave: onWork, retry: () => void snapshot.refetch(), signin: onSignOut }
  return (
    <CallKeptInReach room={room} background={!!props.background} elsewhere={props.elsewhere}>
      <div className="shell" data-view={view}>
        <ShellHead
          title={<ShellTitle {...{ snapshot, membership, projectId, identity, room, onWork }} pick={pickOf(props)} />}
          state={shownConnection(connection, blocked, isStale(snapshot.error, loaded))}
          nav={<ViewNav {...{ projectId, view, onShow, waiting }} />}
          dock={dockAt.inHeader}
          share={shown && <HeadActions may={canInvite(membership)} projectId={projectId} go={{ invite, search }} />}
          {...{ loaded, blocked, checkedAt, account, onLeave, onWork }}
          places={props.places}
        />
        <UnderTheBar shell={props} {...{ loaded, blocked, room, snapshot: snapshot.data }} />
        <CommandsHost onSearch={SEARCHABLE && shown ? search : undefined} />
        {at.inviting && inviteFrom && <LazyInvite from={inviteFrom} onClose={() => setInviting(false)} />}
        <NotYet
          {...{ loaded, blocked, callEnded }}
          background={!!props.background}
          who={identity.name}
          acts={notices}
        />
        {!blocked && (
          <CameWhileAway.Provider value={whileAway}>
            <ProjectBody
              {...{ view, projectId, identity, room, membership, onShow, onWork, onLeave }}
              elsewhere={props.elsewhere ?? null}
              snapshot={snapshot.data}
              pulse={<WorkPulse feed={feed} connection={connection} />}
              onOpenProject={props.onOpenProject}
              exploreResult={props.exploreResult}
              onOpenExploreResult={props.onOpenExploreResult}
              onInvite={invite}
              background={!!props.background}
              routed={props.routed !== false}
              resources={props.resources}
              floating={dockAt.floating}
              {...work}
              search={{ open: searching, onClose: () => setSearching(false) }}
            />
          </CameWhileAway.Provider>
        )}
        {dockAt.afloat}
        <NowInPill {...{ room, projectId }} on={!!props.background} snapshot={snapshot.data} />
      </div>
    </CallKeptInReach>
  )
}

type ShellHeadProps = Omit<HeaderProps, 'connection'> & {
  state: Connection | null
  checkedAt: () => number | null
  loaded: boolean
  blocked: Blocked | null
}
/** The bar of a project that is open, that opens, or that can't. */
function ShellHead({ state, checkedAt, loaded, blocked, nav, ...head }: ShellHeadProps) {
  const views = !blocked || (Opens !== null && blocked === 'unreachable')
  return (
    <ProjectHeader {...head} connection={{ state: opening(loaded) ? null : state, checkedAt }} nav={views && nav} />
  )
}

/** The way to every other project from here, at this same section; and to all of them. */
const pickOf = ({ projectId, identity, view, places, onOpenProject }: Props): PickProps | undefined =>
  MAP && places
    ? {
        identity,
        on: projectId,
        onProject: (id) => id !== projectId && onOpenProject?.({ projectId: id, view, report: null, hash: '' }),
        onAll: () => places.all(allOf(view)),
        onGo: places.go,
      }
    : undefined

interface HeaderProps {
  /** The project's title: words, or for an admin a press that opens the project's menu (ProjectName). */
  title: React.ReactNode
  /**
   * The feed's state, null while the project can't be shown, where the notice below says why; and when the feed last
   * heard from the project, for the pill's help (useProjectFeed).
   */
  connection: { state: Connection | null; checkedAt: () => number | null }
  nav: React.ReactNode
  /** The room from this view (MiniDock), first in the end cluster: off the page, never over it (docs/plans/dock-header.md). */
  dock: React.ReactNode
  /** Invite (editors and admins) or copy the link (viewers). */
  share: React.ReactNode
  account: React.ReactNode
  onLeave: () => void
  onWork: () => void
  places?: Props['places']
}

/** The head's actions: Search (A13, the vision flag's; A38, the search flag's), then Invite or the link to copy. */
function HeadActions(props: { may: boolean; projectId: string; go: { invite: () => void; search: () => void } }) {
  return (
    <>
      {SEARCHABLE && <SearchButton onClick={props.go.search} />}
      <Share invites={props.may} projectId={props.projectId} onInvite={props.go.invite} />
    </>
  )
}

interface InviteFrom extends Pick<SheetContext, 'projectId' | 'identity' | 'membership' | 'showRoleNotice'> {
  shown: Snapshot
  room: ProjectRoom
}

/** The invitation's sheet, loaded as it opens; in the room's call, on the call's guests (invite-members.md). */
function LazyInvite({ from, onClose }: { from: InviteFrom; onClose: () => void }) {
  const { shown, room, ...who } = from
  const context = { ...who, sessions: shown.sessions, lobby: shown.lobby, inCall: isInCall(room) }
  return (
    <Suspense fallback={null}>
      <InviteSheet context={context} onClose={onClose} />
    </Suspense>
  )
}

/**
 * The path to the project, as the places name it: the mark goes home, Work to the projects. Both keep a call going:
 * the places' bar shows the room, with Leave one tap away.
 */
/** At its left which project it is and what there is in it; at its right where one can go, as in every bar of the pilot (docs/plans/navigation.md). */
function PilotHeader({ title, connection: feed, nav, dock, share, account, onLeave, places }: HeaderProps) {
  const connection = feed.state
  return (
    <header className="topbar bar">
      <button type="button" className="mark" onClick={onLeave} aria-label="Sophia, to Home">
        <Mark live={connection === 'live'} />
        <span className="mark-word">Sophia</span>
      </button>
      <h1 className="project-name">{title}</h1>
      {nav}
      <div className="topbar-end">
        {dock}
        {connection && <ConnectionPill connection={connection} checkedAt={feed.checkedAt} />}
        {share}
        {places && <PlacesNav at="work" inside locked={places.locked} onGo={places.go} />}
        {account}
      </div>
    </header>
  )
}

function ProjectHeader(props: HeaderProps) {
  if (MAP) return <PilotHeader {...props} />
  const { title, connection: feed, nav, dock, share, account, onLeave, onWork } = props
  const home = 'Home'
  const connection = feed.state
  return (
    <header className="topbar">
      <button type="button" className="mark has-tip" onClick={onLeave} aria-label={home}>
        <Mark live={connection === 'live'} />
        <span className="mark-word">Sophia</span>
        <Tip label={home} keys="H" side="bottom" />
      </button>
      <span className="crumb-sep" aria-hidden>
        /
      </span>
      <button type="button" className="crumb has-tip" data-place="work" onClick={onWork}>
        {WORK_PLACE}
        <Tip label="Your projects" keys="W" side="bottom" />
      </button>
      <span className="crumb-sep" aria-hidden>
        /
      </span>
      <h1 className="project-name">{title}</h1>
      {nav}
      <div className="topbar-end">
        {dock}
        {connection && <ConnectionPill connection={connection} checkedAt={feed.checkedAt} />}
        {share}
        {account}
      </div>
    </header>
  )
}

function InviteButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="ghost invite-button has-tip" aria-label="Invite" onClick={onClick}>
      <Icon name="invite" />
      <span className="invite-label">Invite</span>
      <Tip label="Invite people" keys="I" side="bottom" align="end" />
    </button>
  )
}

interface BodyProps {
  view: View
  projectId: string
  identity: Identity
  room: ProjectRoom
  membership: Membership | undefined
  snapshot: Snapshot | undefined
  pulse: React.ReactNode
  onShow: (view: View) => void
  /** Out of the project, to where all of them are; and to the person's Home. */
  onWork: () => void
  onLeave: () => void
  onOpenProject?: ((at: InStudio) => void) | undefined
  exploreResult?: ExploreResultAddress | null | undefined
  onOpenExploreResult?: ((address: ExploreResultAddress) => void) | undefined
  onInvite: () => void
  /** Kept out of sight for its call (the person is in the places): nothing in it is in view. */
  background: boolean
  /** The project the address names: only then does the Studio read and write its lens there. */
  routed: boolean
  resources: React.ReactNode
  plans: Readonly<Record<string, GoalPlan>> | undefined
  /** The source-review pilot's entry under each goal in Tasks (WBC-02), where Sophia offers it. */
  entry?: ServedWork['entry']
  taskBoard?: ServedWork['taskBoard']
  /** The board as read, for the Map. */
  board?: ServedWork['board']
  /** The served board's first read is under way (search-honest.md). */
  boardReading?: boolean
  /** The served board's reads failed with none read, and how to read it again (silent-views.md). */
  boardFailed?: boolean
  retryBoard?: () => void
  /** The project's search (A13): open from the head's Search, or `/`. */
  search: { open: boolean; onClose: () => void }
  /** The room's dock when the header has no room for it (a narrow screen): floating, mounted outside the header. */
  floating: React.ReactNode
  /** The call in another project's room, or null: the report's head carries its switches where it covers its pill. */
  elsewhere: InCall | null
}

/** The door, and an archived project's line over it (archive-project.md): on every view, as the lobby is. */
function ProjectDoor({
  projectId,
  identity,
  membership,
  snapshot,
}: Pick<BodyProps, 'projectId' | 'identity' | 'membership' | 'snapshot'>) {
  return (
    <>
      <ArchivedLine projectId={projectId} identity={identity} membership={membership} />
      <LobbyPanel
        projectId={projectId}
        identity={identity}
        lobby={snapshot?.lobby}
        canDecide={canInvite(membership)}
        projectTitle={snapshot?.title}
      />
      <TaskDone projectId={projectId} />
    </>
  )
}

/** A served Resources page reserves a row for the existing dock when it cannot use the header. */
function pageDock(floating: React.ReactNode, resources: React.ReactNode) {
  return floating && resources ? <div className="resource-room-row">{floating}</div> : floating
}

/** The side panel, its tab in view while the room is on screen and this shell is the routed one. */
const useBodyPanel = (p: BodyProps) =>
  useRoomPanel(p.snapshot, p.room, p.view === 'studio' && !p.background && p.routed, p.membership?.actorId ?? null)

/** The pilot's Studio loop beside the room on screen: only where this person has the pilot on, and never out of sight. */
function PilotLoop({ projectId, identity, membership, background, routed, exploreResult, room, elsewhere }: BodyProps) {
  if (!NextStudio || !NEXT || background || !routed) return null
  return (
    <Suspense fallback={null}>
      <NextStudio
        {...{ projectId, identity }}
        actorId={membership?.actorId}
        sessionId={exploreResult?.sessionId}
        inCall={callOn(room, false) || room.rejoining || !!elsewhere}
      />
    </Suspense>
  )
}

/** Where a view is drawn: on the project's one canvas, as an order of it, or on its own page; in the pilot's look that is a sheet over it. */
interface Canvas {
  /** The order of the canvas on screen; null where the view has its page. */
  order: Order | null
  /** Turns to its page; Tasks to its own, for a task gone to from anywhere; from its page, back to the canvas. */
  toPage: () => void
  tasksAsPage: () => void
  toCanvas: (() => void) | null
  /** Its page is over the canvas, which is there behind it. */
  covered: boolean
  onFlat: () => void
}

const NO_PAGES: ReadonlySet<View> = new Set()

/** The sections of the project's canvas (docs/plans/project-map.md), each as this person last had it: drawn, or as its page. */
function useCanvas(view: View): Canvas {
  const [pages, setPages] = useState(NO_PAGES)
  const [flat, setFlat] = useState(false)
  const onFlat = useCallback(() => setFlat(true), [])
  const order = ProjectMap && isOrder(view) ? view : null
  const paged = order !== null && (pages.has(view) || (flat && order !== 'map'))
  const covered = paged && !flat && grows()
  return {
    order: paged && !covered ? null : order,
    covered,
    toPage: () => setPages(new Set([...pages, view])),
    tasksAsPage: () => setPages(new Set([...pages, 'work'])),
    toCanvas: paged && !flat ? () => setPages(new Set([...pages].filter((v) => v !== view))) : null,
    onFlat,
  }
}

/** From a section's page back to the canvas, from where the canvas turns to it. */
const AsMap = ({ turn }: { turn: (() => void) | null }) =>
  turn && (
    <button type="button" className="ws-as pill" onClick={turn}>
      As a map
    </button>
  )

function useResearchProject(projectId: string, membership: Membership | undefined) {
  const pilot = usePilot()
  return pilotExplore(pilot?.grant) && canInvite(membership) ? projectId : undefined
}

/**
 * Studio is the room itself; every other view is a page, with the room one click away in the mini dock.
 * The lobby shows on every view: someone waiting at the door should never depend on which page you read.
 * A report opens in the same viewer on every view (DocumentViewer), never beside the side panel.
 */
function ProjectBody(props: BodyProps) {
  const { view, projectId, identity, room, membership, snapshot, pulse, onShow, background } = props
  // The side panel's state lives here, past a visit to another view (useRoomPanel). Out of sight for its call, its open
  // tab isn't in view: what arrives there meanwhile is new when the person comes back.
  const researchProjectId = useResearchProject(projectId, membership)
  const panel = useBodyPanel(props)
  // So is the stage captions' hold: back from another view, what was said meanwhile has gone, as in the room.
  const captions = useHeldCaptions(room.captions)
  // And what Sophia made, once put away: it stays away past a visit to another view.
  const made = useStageMade(room.notices)
  const looking = lookingIn(room, snapshot)
  // For whoever joined late, the meeting so far (A13): its card goes on the stage, its sheet on the page.
  const catchUp = useCatchUp(room, { projectId, identity, me: membership?.actorId ?? '', names: useKnownNames(room) })
  // Around the viewer too: a report's source goes to the conversation or meeting it came from (project-go.tsx).
  const withViewer = (body: React.ReactNode) => (
    <ProjectGoProvider {...{ onShow, researchProjectId }} onHome={props.onLeave}>
      <WithViewer {...props} panel={panel} looking={looking}>
        {body}
        <ProjectSheets {...props} panel={panel} catchUp={catchUp.sheet} />
      </WithViewer>
    </ProjectGoProvider>
  )
  const canvas = useCanvas(view)
  const lobby = <Around {...props} drawn={canvas.order !== null} />
  if (view === 'studio') {
    return withViewer(
      <>
        {lobby}
        <StudioShell
          projectId={projectId}
          identity={identity}
          room={room}
          snapshot={snapshot}
          panel={panel}
          looking={looking}
          captions={captions}
          made={made}
          catchUp={catchUp.card}
          background={background}
          routed={props.routed}
          elsewhere={props.elsewhere ?? null}
          exploreResult={props.exploreResult}
          onOpenExploreResult={props.onOpenExploreResult}
          onCloseExploreResult={() => onShow('studio')}
        />
        <PilotLoop {...props} />
      </>,
    )
  }
  const work = view === 'work'
  const legacyWork = work && !props.taskBoard
  // A served Resources view takes the page's whole width: its tiles fill it. So does Tasks with a plan, its pulse under.
  const resources = view === 'resources' ? props.resources : undefined
  return withViewer(
    <>
      {lobby}
      <main className={pageClass(view, legacyWork, props.plans, canvas)} data-content>
        {/* A view that fails to draw says so in its place, its pulse too; the shell and the call stay (view-boundary.md). */}
        <ViewFailed view={view}>
          {resources ?? <PageBody {...{ ...props, canvas, panel }} />}
          {legacyWork && !canvas.order && pulse}
        </ViewFailed>
      </main>
      {pageDock(props.floating, resources)}
    </>,
  )
}

/**
 * The project's sheets that belong to no view (A12, A13, behind the vision flag): what the meeting left, on leaving it
 * from any view; the meeting so far; the search (also behind the search flag, A38). After the page, so they open on top of any sheet the page has open,
 * and in the same place in every view, so switching views keeps them.
 */
function ProjectSheets(props: BodyProps & { panel: RoomPanel; catchUp: React.ReactNode }) {
  const { projectId, identity, room, snapshot, membership, panel, onShow } = props
  // From Updates, a line that lives in the brief: the Studio view with the brief open (project-go.tsx).
  useArrival('studio', () => {
    if (panel.panel !== 'brief') panel.toggle('brief')
    // Already open, it opens nothing: the focus is given to its tab as the view mounts (Codex on #239).
    else focusWhenThere('#side-tab-brief')
  })
  if (!SEARCHABLE) return null
  return (
    <>
      {VISION && <MeetingRecapOnLeave {...{ projectId, identity, room, snapshot, membership }} />}
      {VISION && props.catchUp}
      <ProjectSearch
        {...{ projectId, identity, snapshot, membership, room }}
        {...props.search}
        plans={props.plans}
        boardReading={props.boardReading ?? false}
        onThere={(view, id, address) => {
          // A goal's sheet in Goals, a task's in Tasks, named in the address (search-goals.md).
          onShow(view)
          showInAddress(id, address)
          window.dispatchEvent(new Event(ADDRESS_NAMED))
        }}
        onBrief={() => {
          onShow('studio')
          // Opened as its toggle opens it, so closing it gives the focus back there.
          if (panel.panel !== 'brief') panel.toggle('brief')
        }}
        onMessage={(hit) => {
          // A message (A38): the room's chat opens on it, as on a mention's address; the message after it lets the
          // chat read the one page that ends at it (message-before.ts).
          hintBefore(hit.id, hit.before ?? null)
          onShow('studio')
          showInAddress(hit.id, MESSAGE)
          window.dispatchEvent(new Event(ADDRESS_NAMED))
        }}
      />
    </>
  )
}

interface ViewerProps extends BodyProps {
  panel: RoomPanel
  /** What Sophia is looking at, in words, or null (lookingText). */
  looking: string | null
  children: React.ReactNode
}

/**
 * The report viewer around a view: opening a report closes the side panel, and opening the panel closes the report. In
 * the room the pane covers the panel's toggles, so its head offers the chat. Where it covers the dock or the mini dock
 * (a phone, the full page), its head carries the call's switches and note, as the side panel's does (LFE-02.1). Inside
 * it, a link to this project in a message is followed here, a report's in the viewer (studio-links-in-place.md).
 */
function WithViewer({
  projectId,
  identity,
  view,
  room,
  panel,
  looking,
  snapshot,
  onShow,
  onOpenProject,
  membership,
  elsewhere,
  children,
}: ViewerProps) {
  const studio = view === 'studio'
  const { askInWork, destination } = useWorkPassageEntry({ projectId, identity, view, membership })
  // A call in another project's room: its switches and Leave, as its pill's, which the pane covers on a phone (Codex P1
  // on #632). This room has no call of this person's then: one call at a time.
  const call = elsewhere ? <CallPillSwitches call={elsewhere} /> : <PanelCallSwitches room={room} looking={looking} />
  const note = elsewhere ? elsewhere.note : (room.mediaError ?? room.error)
  return (
    <DocumentViewerProvider
      projectId={projectId}
      identity={identity}
      // The side panel is the room's: a chat left open there is not open on another page.
      panelOpen={studio && panel.panel !== null}
      closePanel={() => panel.show(null)}
      openChat={studio ? () => panel.toggle('chat') : undefined}
      askAbout={studio ? panel.ask : undefined}
      askInWork={askInWork}
      people={studio && isInCall(room) ? taskPeople(room.participants) : undefined}
      cursor={snapshot?.cursor}
      show={studio ? showRenderOf(snapshot, room, { projectId, identity }) : undefined}
      chatUnread={panel.unread}
      // The keys work wherever the pane covers a dock: the Studio's in the room, the mini dock's in every other view,
      // whose commands stay registered under the pane; the tips say them (Codex P2 on #326).
      call={call}
      note={note}
    >
      <InPlaceLinks projectId={projectId} view={view} onShow={onShow} onOpenProject={onOpenProject}>
        {children}
      </InPlaceLinks>
      {destination}
    </DocumentViewerProvider>
  )
}

function useWorkPassageEntry({
  projectId,
  identity,
  view,
  membership,
}: Pick<ViewerProps, 'projectId' | 'identity' | 'view' | 'membership'>) {
  const [passage, setPassage] = useState<SelectedWorkPassage | null>(null)
  const enabled = KNOWLEDGE_WORK && view === 'knowledge' && canInvite(membership)
  return {
    askInWork: enabled ? setPassage : undefined,
    destination:
      enabled && passage ? (
        <WorkPassageDestination {...{ projectId, identity, passage }} onClose={() => setPassage(null)} />
      ) : null,
  }
}

/** Tasks beside its pulse; with a plan, Tasks takes the page's width and its pulse goes under. */
function pageClass(view: View, work: boolean, plans: BodyProps['plans'], { order }: Canvas): string {
  // Conversations fill the window under the bar, in panes that scroll on their own (docs/plans/conversations-panes.md).
  if (view === 'conversations' && CONVERSATIONS) return 'page panes'
  // The canvas fills it whole, the bar over it (docs/plans/project-map.md).
  if (order) return 'page mapped'
  if (!work) return 'page'
  return Object.keys(plans ?? {}).length > 0 ? 'page planned' : 'page split'
}

/**
 * A page other than the room: Goals and Work list the goals (Tasks with each goal's plan), Knowledge its reports; the
 * views still to come say so.
 */
function PageBody({ canvas, panel, ...props }: BodyProps & { canvas: Canvas; panel: RoomPanel }) {
  // One canvas from section to section: it stays, and its pieces take each one's order.
  if (canvas.order)
    return (
      <>
        <OnCanvas {...{ ...props, ...canvas, panel }} order={canvas.order} />
        {canvas.covered && canvas.toCanvas && (
          <FullView name={VIEW_LABEL[props.view]} onClose={canvas.toCanvas}>
            <PageOf {...props} />
          </FullView>
        )}
      </>
    )
  return (
    <>
      <PageOf {...props} />
      <AsMap turn={canvas.toCanvas} />
    </>
  )
}

function PageOf(props: BodyProps) {
  const { view, projectId, identity, membership, snapshot, onShow } = props
  if (view === 'knowledge') return <Knowledge {...{ projectId, identity, membership, snapshot }} />
  if (view === 'goals' || view === 'work') return <Goals {...props} />
  // Its own flag's page, and never without its canvas.
  if (view === 'map') return null
  if (view === 'conversations' && CONVERSATIONS) {
    return <ConversationsView {...{ projectId, identity, membership }} cursor={snapshot?.cursor} />
  }
  // Updates is served (A34), so the attention flag shows it too; its meetings and recaps (A12) stay the vision flag's.
  if (view === 'updates' && (VISION || ATTENTION)) {
    const inCall = props.room.status === 'live' || props.room.status === 'reconnecting'
    return <UpdatesView {...{ projectId, identity, snapshot, membership, inCall }} meetings={VISION} />
  }
  return <Pending view={view} onShow={onShow} />
}

/** The room is drawn elsewhere (StudioShell); any other view says what it will be. */
const Pending = ({ view, onShow }: { view: PendingViewName | 'studio'; onShow: BodyProps['onShow'] }) =>
  view === 'studio' ? null : <PendingView view={view} onShow={onShow} />

/** What is there on every view: the door, for whoever waits at it, and the room behind the view while it is in sight. */
const Around = (props: BodyProps & { drawn: boolean }) => (
  <>
    <ProjectDoor {...props} />
    {!props.background && <Behind {...props} />}
  </>
)

/** What stands behind every other view: the same model, from that view's side of it. A press on it opens the map there. */
function Behind({ drawn, view, projectId, identity, room, snapshot, board, onShow }: BodyProps & { drawn: boolean }) {
  // Whoever is on one view goes to the others: they are here by then, and nothing of the call's foot waits for them.
  useEffect(() => ProjectMap?.fetch(), [])
  if (!SectionStage) return null
  const onMap = (hash: string) => {
    onShow('map')
    // The view is in the address by now; the place on it goes there too, before the map reads it.
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + hash)
  }
  return (
    <SectionStage.Part {...{ drawn, view, projectId, identity, snapshot, board, onMap }} inCall={callOn(room, false)} />
  )
}

/** The project's canvas (docs/plans/project-map.md), in this section's order: a prototype behind its flag, and its own chunk. */
function OnCanvas(props: BodyProps & Canvas & { order: Order; panel: RoomPanel }) {
  if (!ProjectMap) return null
  const { order, toPage, toCanvas, covered, tasksAsPage, onFlat, projectId, identity, snapshot, membership, board } =
    props
  return (
    <ProjectMap.Part
      {...{ order, projectId, identity, snapshot, onFlat }}
      key={projectId}
      onList={order === 'map' ? undefined : toPage}
      onUncover={covered && toCanvas ? toCanvas : undefined}
      onTask={tasksAsPage}
      onProjects={props.onWork}
      room={props.room}
      onRoom={() => props.onShow('studio')}
      onAskInRoom={(question) => {
        offerToRoom(question, 'sophia')
        props.onShow('studio')
        props.panel.write()
      }}
      board={board}
      boardReading={props.boardReading === true}
      boardFailed={props.boardFailed === true}
      retryBoard={props.retryBoard}
      canAct={canInvite(membership)}
      admin={membership?.role === 'admin'}
    />
  )
}

function useTaskResultLinks({ projectId, identity, membership, routed, background, onOpenExploreResult }: BodyProps) {
  const authority = useExploreAuthority(projectId, identity.name, membership?.actorId)
  const current = (own: string) => routed && !background && own === projectId && authority.current()
  return {
    nativeResultHref: (own: string, sessionId: string, versionId: string) =>
      authority.allowed && current(own) ? exploreResultPath({ projectId, sessionId, versionId }) : undefined,
    onOpenNativeResult: onOpenExploreResult
      ? (own: string, sessionId: string, versionId: string) => {
          if (current(own)) onOpenExploreResult({ projectId, sessionId, versionId })
        }
      : undefined,
  }
}

/** Goals and Work list the goals; Work, with each goal's plan and the source-review pilot's entry (WBC-02). */
function Goals(props: BodyProps) {
  const { view, projectId, identity, membership, snapshot, onShow, onInvite, plans, entry } = props
  const work = view === 'work'
  const names = useKnownNames(props.room)
  const resultLinks = useTaskResultLinks(props)
  if (work && props.taskBoard) {
    return (
      <WorkspaceTasks
        key={JSON.stringify([projectId, identity.name, membership?.actorId])}
        {...{ projectId, identity, membership, snapshot, entry }}
        {...resultLinks}
        board={props.taskBoard}
        boardReading={props.boardReading === true}
        boardFailed={props.boardFailed === true}
        retryBoard={props.retryBoard}
        onOpenStudio={() => onShow('studio')}
      />
    )
  }
  return (
    <GoalList
      snapshot={snapshot}
      projectId={projectId}
      identity={identity}
      controls={work}
      canAct={canInvite(membership)}
      admin={membership?.role === 'admin'}
      plans={plans}
      summary={!work}
      me={membership?.actorId}
      names={names}
      onOpenGoal={(id, address = GOAL) => {
        // Tasks, with the goal, or a task or decision of it, named in the address (goals-overview.md).
        onShow('work')
        showInAddress(id, address)
        window.dispatchEvent(new Event(ADDRESS_NAMED))
      }}
      entry={work ? entry : undefined}
      boardFailed={work && props.boardFailed === true}
      onRetryBoard={props.retryBoard}
      onOpenStudio={() => onShow('studio')}
      onInvite={onInvite}
    />
  )
}

/**
 * Knowledge: the project's reports; under the vision flag, what members carried in from Personal, and the connections
 * shown before anything connects (Davide's chapter 7).
 */
function Knowledge(props: Pick<BodyProps, 'projectId' | 'identity' | 'membership' | 'snapshot'>) {
  const { projectId, identity, membership, snapshot } = props
  return (
    <>
      <KnowledgeReports
        projectId={projectId}
        identity={identity}
        canEdit={canInvite(membership)}
        // Served (the project list's releases), so shown without the vision flag (carried-in-served.md).
        carriedIn={<CarriedIn projectId={projectId} identity={identity} cursor={snapshot?.cursor} />}
      />
      {VISION && (
        <Connections
          projectId={projectId}
          identity={identity}
          title={snapshot?.title ?? 'This project'}
          cursor={snapshot?.cursor}
        />
      )}
    </>
  )
}

/** What Sophia is looking at in it, in words, or null. */
const lookingIn = (room: ProjectRoom, snapshot: Snapshot | undefined) =>
  lookingText(snapshot?.room.sophia, (id) => nameIn(room, id), showsOf(room.participants))

/** A person's short name in the room ('you' for yourself), for the observation indicator. */
function nameIn(room: ProjectRoom, identity: string): string {
  const p = room.participants.find((q) => q.identity === identity)
  if (!p) return 'someone'
  return p.local ? 'you' : shortName(p.name)
}

/**
 * Copies the Studio link, not the current view: the other person opens the shared room, in the lens shown when the
 * Studio view names one in the address (Codex on #242).
 */
function CopyLinkButton({ projectId }: { projectId: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      const lens = lensInAddress(window.location.search)
      const link = `${window.location.origin}${routePath({ projectId, view: 'studio' })}${lens ? `?lens=${lens}` : ''}`
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable: the address bar still has the link.
    }
  }
  // A viewer's link opens the project only for its members: the tip says so, so nobody mistakes it for an invitation.
  return (
    <button
      type="button"
      className="ghost copy-link has-tip"
      data-copied={copied || undefined}
      aria-label={copied ? 'Link copied' : 'Copy project link'}
      onClick={() => void copy()}
    >
      <Icon name="link" />
      <SwapLabel value={copied ? 'copied' : 'copy'} labels={{ copy: 'Copy project link', copied: 'Link copied' }} />
      <Tip label="For project members. To bring someone new, ask an editor to invite them." side="bottom" align="end" />
    </button>
  )
}

type NoticeAction = 'leave' | 'retry' | 'signin'

const NOTICE: Record<Blocked, { title: string; body: (name: string) => string; action: NoticeAction }> = {
  expired: { title: 'You’ve been signed out', body: () => 'Sign in again to continue.', action: 'signin' },
  denied: {
    title: 'No access to this project',
    body: (name) => `${name} isn’t a member. Ask a project admin to add you, or open another project.`,
    action: 'leave',
  },
  unreachable: {
    title: 'Sophia is unreachable',
    body: () => 'The project couldn’t be loaded. Nothing was changed.',
    action: 'retry',
  },
}

const ACTION_LABEL: Record<NoticeAction, string> = {
  leave: 'Back to projects',
  retry: 'Try again',
  signin: 'Sign in again',
}

interface NoticeProps {
  blocked: Blocked
  identityName: string
  /** A call here ended with the removal: said under the body, politely and never focused (removed-and-stopped-said.md). */
  callEnded: boolean
  actions: Record<NoticeAction, () => void>
}

function AccessNotice({ blocked, identityName, callEnded, actions }: NoticeProps) {
  const notice = NOTICE[blocked]
  return (
    <main className="page notice" data-content>
      <h2>{notice.title}</h2>
      <p>{notice.body(identityName)}</p>
      {callEnded && <p role="status">{REMOVED_MID_CALL}</p>}
      <button type="button" className="pill" onClick={actions[notice.action]}>
        {ACTION_LABEL[notice.action]}
      </button>
    </main>
  )
}

interface NotYetProps {
  loaded: boolean
  blocked: Blocked | null
  callEnded: boolean
  background: boolean
  who: string
  acts: NoticeProps['actions']
}
/** While the project opens, and where it can't: in the pilot she says it (features/map/Opens.tsx); else, or without that, the notice does. */
function NotYet({ loaded, blocked, callEnded, background, who, acts }: NotYetProps) {
  const notice = blocked && <AccessNotice {...{ blocked, callEnded }} identityName={who} actions={acts} />
  if (!Opens) return notice
  if ((loaded && !blocked) || background) return null
  return <Opens.Part {...{ who, acts }} shut={blocked} also={callEnded ? REMOVED_MID_CALL : null} plain={notice} />
}
