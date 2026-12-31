// The pilot's Home inside the signed-in Studio (VP-06): the real needs read through today's own client with the
// person's token, the real projects list, the composer on the private send path and the room entrance. SignedIn mounts
// this, lazily, in place of Places' home when the flag and the person's preference are on (app/next.ts). It adapts
// SignedIn's own functions to NextHome; it decides nothing about a press itself.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ProjectSummary, RoomSession } from '@sophia/contracts'
import type { NeedAt } from '../../api/needs.ts'
import { decideLobbyEntry } from '../../api/access.ts'
import { listNeeds, markNeedSeen } from '../../api/needs.ts'
import { listProjects } from '../../api/personal.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { useNight } from '../../app/night.ts'
import { useMyName } from '../../app/useMyProfile.ts'
import { shortName } from '../../features/voice/room-view.ts'
import { NEEDS_SHOWN } from '../../features/personal/useNeeds.ts'
import { lockedBy, type Lock } from '../../features/personal/lock.ts'
import { Mark } from '../../app/Mark.tsx'
import { PlacesNav } from '../../app/PlacesNav.tsx'
import { Lands } from '../../app/passage.ts'
import { useOnline } from '../../features/personal/online.ts'
import { useLatestEpoch } from '../../features/personal/usePersonal.ts'
import { leaveNext } from '../../app/next.ts'
import type { Place, View } from '../../app/route.ts'
import type { Given, HomeBoardProps } from '../../features/home/HomeBoard.tsx'
import type { Mine } from '../../features/map/day.ts'
import { HomeCommands } from './HomeCommands.tsx'
import { HomeBuild } from '../build/HomeBuild.tsx'
import { Composer, ComposerHeld } from './Composer.tsx'
import { HOME_NAME } from './home-view.ts'
import type { Destination } from './handlers.ts'
import {
  BACK_TO_ROOM,
  inCallWords,
  LOCK_NOW,
  PERSONAL_LABEL,
  PLACES_NAME,
  PROJECTS_LABEL,
  readsNeeds,
  todaysHomeChoice,
  hiddenWords,
} from './mount-view.ts'
import { combineReads } from './needs-read.ts'
import type { ProjectsRead } from './needs-read.ts'
import { moveFor } from './navigation.ts'
import { useAfter } from './AfterMeeting.tsx'
import { useAsked } from './Asked.tsx'
import { BeginStep } from './Begin.tsx'
import type { Writes } from './BoardOf.tsx'
import { CancelIt } from './CancelIt.tsx'
import { SaysFor } from './SaysFor.tsx'
import { useBegin } from './use-begin.ts'
import { neverHere } from './last-here.ts'
import { NextHome, Say } from './NextHome.tsx'
import { RoomEntrance } from './RoomEntrance.tsx'
import { entranceFor, leadProjectId } from './room-entrance-view.ts'
import type { Entrance } from './room-entrance-view.ts'
import { asksForNotes, comesFor } from '../../app/came.ts'
import { CARRY_NOTE, carryDraft, showBrief, showChat, wouldCarry } from '../room-entry/carry-draft.ts'
import { cardOf, leave, travel } from './travel.ts'
import { leavesHome } from '../../features/personal/face/from-home.ts'
import { answerDecision, readBoard } from '../../api/work.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { DecisionDeps } from './use-need-board.ts'
import { dispositionOf } from './decision-view.ts'
import { projectBoard } from '../../features/work/planning/project-board.ts'
import { Peek } from './talk/Peek.tsx'
import { useHomeTalk } from './talk/use-home-talk.tsx'
import { useBoard } from './use-board.ts'
import { useNeedsRead } from './use-needs-read.ts'
import './dock.css'

/** Where the build turns the map on, Home and Projects are said as places beside each other. */
const ONE_ROOM = import.meta.env.VITE_SOPHIA_MAP === '1'

/** The call that is still going, wherever the person is: where, and the way back to it. */
interface Call {
  title: string
  onReturn: () => void
}

export interface NextHomeMountProps {
  identity: Identity
  /** `useProjectRoute().openAt`: a project at one of its views, at the record a need names. */
  openAt: (projectId: string, view: View, at: NeedAt) => void
  /** SignedIn's opening of a project (`join` asks the room to join as it opens: this mount never asks it). */
  onOpenProject: (projectId: string, join: boolean) => void
  onGo: (place: Place) => void
  /** The same sign-out the project's expired notice offers: signing in again starts from the sign-in. */
  onSignIn: () => void
  /** The call that is still going, wherever the person is. */
  call: Call | null
  /** The personal padlock is shut, or a screen is shared from a call: nothing personal is read while it is. */
  lock: Lock
  /** Today's account menu, as SignedIn draws it over a project: sign out, your data, privacy and the rest. */
  account: ReactNode
  /** Shuts the personal padlock (the places' own «Lock now»). */
  onLock: () => void
}

interface Top {
  onGo: (place: Place) => void
  account: ReactNode
  /** A call is live: going back to today's Home would end it, so it is not offered. */
  inCall: boolean
  onLock: (() => void) | null
}

/** The top row: where to go, the way back to today's Home, and the account menu (sign out, your data, privacy, lock). */
/** Her name beside her mark, as the bar of today's Studio says it. */
const BRAND_WORD = 'Sophia'

/** Without the one room the pilot's Home names them itself. */
function TodaysPlaces({ onGo, home }: Pick<Top, 'onGo'> & { home: ReturnType<typeof todaysHomeChoice> }) {
  return (
    <nav className="vp-places" aria-label={PLACES_NAME}>
      {(['work', 'personal'] as const).map((place) => (
        <button key={place} type="button" className="vp-link" data-place={place} onClick={() => onGo(place)}>
          {place === 'work' ? PROJECTS_LABEL : PERSONAL_LABEL}
        </button>
      ))}
      {home.kind === 'button' ? (
        <button type="button" className="vp-link" onClick={leaveNext}>
          {home.label}
        </button>
      ) : (
        <span className="vp-words">{home.text}</span>
      )}
    </nav>
  )
}

function Places({ onGo, account, inCall, onLock }: Top) {
  const home = todaysHomeChoice(inCall)
  return (
    <div className="vp-top">
      <span className="vp-brand" data-brand>
        <Mark size={24} />
        <span className="vp-brand-word">{BRAND_WORD}</span>
      </span>
      {ONE_ROOM ? <PlacesNav at="home" onGo={onGo} className="vp-places" /> : <TodaysPlaces {...{ onGo, home }} />}
      <div className="vp-account">
        {onLock && (
          <button type="button" className="vp-link" onClick={onLock}>
            {LOCK_NOW}
          </button>
        )}
        {account}
      </div>
    </div>
  )
}

function Locked({ lock, onGo, account, call }: Pick<NextHomeMountProps, 'lock' | 'onGo' | 'account' | 'call'>) {
  const words = hiddenWords(lockedBy(lock))
  // On the ground Home has, by day and in the evening: only what is on it is put away.
  const evening = useNight()
  return (
    <main
      data-next
      className="vh-home"
      data-boards={ONE_ROOM ? '' : undefined}
      data-evening={evening ? '' : undefined}
      aria-label={HOME_NAME}
    >
      <div className="vh-page">
        {/* The places stay where they are on every other screen: at the top, not under the notice. */}
        <div className="vh-top">
          <Places onGo={onGo} account={account} inCall={call !== null} onLock={null} />
        </div>
        {ONE_ROOM && <Say words={null} />}
        <Lands />
        {words && (
          <section className="vh-notice" data-notice="locked" role="status">
            <h1 className="vh-notice-title">{words.title}</h1>
            <p>{words.body}</p>
            {words.press && (
              <button type="button" className="vn-pill vh-button" onClick={() => onGo('personal')}>
                {words.press}
              </button>
            )}
          </section>
        )}
        {call && !ONE_ROOM && (
          <div className="vh-footer">
            <CallRow call={call} />
          </div>
        )}
      </div>
    </main>
  )
}

export function NextHomeMount(props: NextHomeMountProps) {
  const { lock, onGo, account, call } = props
  return lock.locked ? <Locked {...{ lock, onGo, account, call }} /> : <Open {...props} />
}

/** How the projects read stands, for Home's one state: a list (even an empty one) is an answer; no list and an error is not. */
const projectsRead = (q: { data: unknown; isError: boolean }): ProjectsRead =>
  q.data !== undefined ? 'answered' : q.isError ? 'failed' : 'pending'

/**
 * What Home reads: the needs through today's own client (where today's Home reads them: `NEEDS_SHOWN`), and the person's
 * projects (whose list carries the space's epoch). Home is ready only once both have answered: a need's project is found in
 * the projects list, so a need read first waits for it instead of being dropped as "who can see it is not known".
 */
function useReads(identity: Identity, locked: boolean) {
  const { token } = identity
  const read = useCallback((signal: AbortSignal) => listNeeds(token, signal), [token])
  const reading = useNeedsRead(read, readsNeeds(NEEDS_SHOWN, locked))
  // The projects list is Work's and Places' own read (one key, one pace): its epoch is the personal space's too.
  const projects = useQuery({
    queryKey: ['projects', identity.name],
    queryFn: ({ signal }) => listProjects(token, signal),
    refetchInterval: 20_000,
    retry: 1,
  })
  const answered = projectsRead(projects)
  const state = combineReads(reading.state, answered)
  const list = useMemo(() => projects.data?.projects ?? [], [projects.data])
  // The leading card's project, by the view Home draws (leadProjectId): the entrance names its room.
  const lead = useMemo(
    () => (state.kind === 'ready' ? leadProjectId(state.needs, list, state.now) : null),
    [state, list],
  )
  const entrance = useMemo(() => entranceFor(list, lead), [list, lead])
  const { retry } = reading
  const { refetch } = projects
  const again = useCallback(() => {
    if (answered === 'failed') void refetch()
    retry()
  }, [answered, refetch, retry])
  useBack(state.kind === 'ready' ? reading.reread : again)
  const found = answered === 'answered' ? list.length : null
  const epoch = useLatestEpoch(identity, projects.data)
  return { reading, state, list, entrance, epoch, answered, found, again }
}

/** As the connection comes back it is read again, with nothing to press. */
function useBack(again: () => void) {
  const online = useOnline()
  const was = useRef(online)
  useEffect(() => {
    if (online && !was.current) again()
    was.current = online
  }, [online, again])
}

function CallRow({ call }: { call: Call }) {
  return (
    <p className="vp-call" role="status">
      <span>{inCallWords(call.title)}</span>
      <button type="button" className="vn-pill vp-back" onClick={call.onReturn}>
        {BACK_TO_ROOM}
      </button>
    </p>
  )
}

interface DockProps {
  identity: Identity
  entrance: Entrance | null
  epoch: number | undefined
  failed: boolean
  again: () => void
  inCall: boolean
  /** What is written so far, and where that is told. */
  typed: string
  onWords: (text: string) => void
  onEnter: (projectId: string) => void
  onOpenPersonal: () => void
}

/**
 * The way to the map where there is one, the Room entrance and the composer, in one row on a desk. Entering takes the composer's unsent words into the room (carry-draft.ts) and
 * sends nothing; while there are words that would go, the entrance says so.
 */
function Dock(props: DockProps) {
  const { identity, entrance, epoch, failed, again, inCall, typed, onWords, onEnter, onOpenPersonal } = props
  const account = accountOf(identity)
  // Said only when it is true of the room the pill names, as things stand now.
  const main = entrance?.main.projectId
  const promised =
    typed.trim() !== '' &&
    main !== undefined &&
    wouldCarry({ account, epoch, projectId: main, inCall }).kind === 'carry'
  const enter = (projectId: string) => {
    const carried = carryDraft({ account, epoch, projectId, inCall }).kind === 'carry'
    onEnter(projectId)
    // The words are in the room's chat: it opens on them (the Studio reads the address as it mounts).
    if (carried) showChat()
  }
  return (
    <div className="vn-dock vc-dock">
      {entrance && <RoomEntrance entrance={entrance} onEnter={enter} note={promised ? CARRY_NOTE : null} />}
      {epoch === undefined ? (
        <ComposerHeld failed={failed} onRetry={again} />
      ) : (
        <Composer
          key={account}
          account={account}
          name={identity.name}
          token={identity.token}
          epoch={epoch}
          onOpenPersonal={onOpenPersonal}
          onWords={onWords}
        />
      )}
    </div>
  )
}

/** What answering a decision on Home needs, with the person's token applied (DecisionChoices.tsx). */
function useDecisions(identity: Identity): DecisionDeps {
  const { token, name } = identity
  return useMemo(
    () => ({
      viewerId: tokenSubject(token),
      name,
      readBoard: (projectId, signal) => readBoard(token, projectId, projectBoard(projectId), signal),
      // No reply, or one that broke the contract, is not confirmed (as the Work view takes it).
      answer: (projectId, body) => answerDecision(token, projectId, body).then(dispositionOf, () => 'unknown' as const),
    }),
    [token, name],
  )
}

/** What a card's own press sends, with the person's token applied. */
function useAnswers(token: string) {
  const markSeen = useCallback((id: string) => markNeedSeen(token, id), [token])
  const letIn = useCallback(
    (entryId: string) => decideLobbyEntry(token, entryId, 'admit').then(() => undefined),
    [token],
  )
  return { markSeen, letIn }
}

/** Where a press on Home goes: a place, a project's view at its record. */
function useNavigate(goes: (place: Place) => void, openAt: NextHomeMountProps['openAt']) {
  return useCallback(
    (destination: Destination, from?: string) => {
      const move = moveFor(destination)
      // The card that was pressed grows into the page it opens (travel.ts); with no card, the move is simply made.
      travel(from === undefined ? null : cardOf(from), () => {
        if (move.kind === 'place') goes(move.place)
        else openAt(move.projectId, move.view, move.at)
      })
    },
    [goes, openAt],
  )
}

type BoardProps = Omit<HomeBoardProps, 'given'>

const LISTED = { pending: 'coming', answered: 'here', failed: 'none' } as const

const LOADING = { kind: 'loading' } as const
const toComposer = () => document.querySelector<HTMLElement>('.vh-footer [data-typing-sink]')?.focus()

/** Home as a board, where there is one: its place is kept while it comes. */
const boardOf = (Board: ReturnType<typeof useBoard>, props: BoardProps) =>
  Board && ((given: Given) => (Board === 'coming' ? null : <Board {...props} given={given} />))

/** For whoever is beginning: what there is to do now, and whether this device has had them on their Home before. */
function useFirst(
  identity: Identity,
  projects: readonly ProjectSummary[],
  listed: boolean,
  onMade: (session: RoomSession) => void,
) {
  const [account, own] = [accountOf(identity), useMyName(identity)]
  const { begin, begun, ...on } = useBegin(account, identity.name, projects, listed)
  const [fresh] = useState(() => neverHere(account))
  const start = begin && (
    <BeginStep {...{ begin, onMade, ...on }} token={identity.token} name={shortName(own ?? identity.name)} />
  )
  return { start, begun, fresh }
}

/** What the projects' own records have for the person and the service's needs don't (asked.ts, after.ts). */
function useMore(
  identity: Identity,
  projects: readonly ProjectSummary[],
  listed: boolean,
  openAt: NextHomeMountProps['openAt'],
) {
  const client = useQueryClient()
  const [made, setMade] = useState<RoomSession | null>(null)
  const onBrief = useCallback(
    (id: string) =>
      leave(() => {
        comesFor({ projectId: id, lines: [] })
        openAt(id, 'studio', {})
        showBrief()
      }),
    [openAt],
  )
  const onMade = (session: RoomSession) => {
    setMade(session)
    void client.invalidateQueries({ queryKey: ['projects', identity.name] })
  }
  const { asked, read } = useAsked(identity, projects, onBrief)
  const { after, read: known } = useAfter(identity, projects, listed, { onBrief, onMade })
  const undo = made && {
    id: made.id,
    act: <CancelIt session={made} token={identity.token} viewer={identity.name} onCancelled={() => setMade(null)} />,
  }
  const { fresh, ...first } = useFirst(identity, projects, listed, onMade)
  const writes: Writes = (project, onSaid) => (
    <SaysFor key={project.projectId} token={identity.token} {...{ project, onSaid }} />
  )
  return { given: { asked, after, undo, writes, ...first }, fresh, read: read && known }
}

/** A task by its own address: a plan's, or one that people gave each other. */
const addressOf = ({ id, given }: Mine): NeedAt => (given ? { todoId: id } : { taskId: id })

/** The ways out of Home: each piece goes with what was pressed (moves.ts), and says what for (app/came.ts). */
function useWays({ openAt, onOpenProject, onGo: goes }: NextHomeMountProps) {
  const onGo = useCallback(
    (place: Place) => {
      // To their own space it is one take: what the two have in common goes on, and the rest makes way.
      if (place !== 'personal') return leave(() => goes(place))
      leavesHome()
      goes(place)
    },
    [goes],
  )
  const onPersonal = useCallback(() => onGo('personal'), [onGo])
  const onNotes = useCallback(() => {
    asksForNotes()
    onGo('personal')
  }, [onGo])
  // The room comes as its own picture: the page changes under that.
  const onEnter = useCallback((id: string, joins = false) => onOpenProject(id, joins), [onOpenProject])
  const onTask = useCallback((task: Mine) => leave(() => openAt(task.of, 'work', addressOf(task))), [openAt])
  return { onGo, onPersonal, onNotes, onEnter, onTask }
}

interface FootProps extends DockProps {
  board: boolean
  /** The talk with Sophia that is on. */
  talk: ReactNode
}
/** What is at the foot of the page: what is being built. On the board nothing waits there to be written in: that comes with her (talk/). */
const Foot = ({ board, talk, ...dock }: FootProps) => (
  <>
    <HomeBuild identity={dock.identity} inCall={dock.inCall} />
    {board ? (
      <>
        {talk}
        <Peek onOpen={dock.onOpenPersonal} />
      </>
    ) : (
      <Dock {...dock} />
    )}
  </>
)

function Open(props: NextHomeMountProps) {
  const { identity, openAt, onSignIn, call, account, onLock, onGo: goes } = props
  const { onGo, ...ways } = useWays(props)
  const { reading, state, list, entrance, epoch, answered, found, again } = useReads(identity, props.lock.locked)
  const navigate = useNavigate(goes, openAt)
  const { markSeen, letIn } = useAnswers(identity.token)
  const decisions = useDecisions(identity)
  const [typed, onWords] = useState('')
  const listed = LISTED[answered]
  const more = useMore(identity, list, listed === 'here', openAt)
  // That nothing waits is said only once all there may be was asked for.
  const opens = state.kind === 'ready' && state.needs.length === 0 && !more.read ? LOADING : state
  const Board = useBoard()
  const { onPersonal } = ways
  const onOpen = (id: string) => leave(() => ways.onEnter(id))
  const failed = answered === 'failed'
  const writes = { identity, epoch, failed, again, typed, onWords }
  const talk = useHomeTalk({ ...writes, onPersonal, on: Board !== null })
  const board = boardOf(Board, { identity, projects: list, listed, fresh: more.fresh, typed, ...talk.onBoard, ...ways })
  const onAsk = Board ? talk.onBoard.her.press : toComposer
  const inCall = call !== null
  return (
    <NextHome
      {...{ decisions, navigate, markSeen, letIn, onSignIn }}
      state={opens}
      account={accountOf(identity)}
      refreshFailed={reading.refreshFailed}
      rereading={reading.rereading}
      onReread={reading.reread}
      teaches={NEEDS_SHOWN}
      found={found}
      {...more.given}
      onAsk={onAsk}
      projects={list}
      source="live"
      onRetry={again}
      onStopWaiting={reading.stop}
      top={
        <>
          <Places {...{ onGo, account, inCall }} onLock={ONE_ROOM ? null : onLock} />
          <HomeCommands {...{ onGo, onLock, onOpen }} projects={list} locked={props.lock.locked} />
          {!board && <Lands />}
          {/* In the one room the call has its own foot, wherever one goes (voice/CallPill.tsx). */}
          {call && !ONE_ROOM && <CallRow call={call} />}
        </>
      }
      footer={
        <Foot
          {...{ ...writes, inCall, entrance }}
          board={board !== null}
          talk={talk.foot}
          onEnter={onOpen}
          onOpenPersonal={onPersonal}
        />
      }
      {...(board && { board })}
    />
  )
}
