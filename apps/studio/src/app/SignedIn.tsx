// The signed-in Studio (docs/plans/signed-in-later.md): Home, the personal space and the projects, with what keeps
// them together. Its own chunk: a sign-in page never downloads it; App loads it once a session is there.
import { EverywhereProvider, useEverywhereFrom } from './everywhere.ts'
import { withoutResources } from '../api/needs.ts'
import { useQueryClient } from '@tanstack/react-query'
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { callEnded, NOTICE } from '../features/personal/notice-view.ts'
import { Places, type AskedSheets, type Opening } from '../features/personal/Places.tsx'
import { WAY } from './way.ts'
import type { InCall } from '../features/personal/PlacesBar.tsx'
import { CallFoot } from '../features/voice/CallPill.tsx'
import { OPEN, shownLock, type Lock } from '../features/personal/lock.ts'
import { browserScreens } from '../features/personal/screen-shared.ts'
import { useLock, useScreenShared, useUnlockOnReturn } from '../features/personal/useLock.ts'
import { useCallSeen } from '../features/personal/useSinceNews.ts'
import type { ProjectCall } from '../features/studio/ProjectShell.tsx'
// oxlint-disable-next-line import/no-unassigned-import -- only its sheets, in their place among the rest
import './project-styles.ts'
import { projectPart } from './project-part.ts'
import { whenQuiet } from './warm.ts'
import { AccountMenu } from './AccountMenu.tsx'
import { PersonalLocked, forgetPersonalReads } from './account-cache.ts'
import { accountOf } from './auth-callback.ts'
import { oneCall } from './one-call.ts'
import { Lands } from './passage.ts'
import { OpeningPrepares } from './opening-prepares.ts'
import type { Identity } from './dev-identity.ts'
import { joinStands, shownView, type Place } from './route.ts'
import { ATTENTION } from './attention.ts'
import { fetchWorld, RoomBehind } from './RoomBehind.tsx'
import { NEXT } from './next.ts'
import { NATIVE_RESOURCES } from './native-resources.ts'
import { CONVERSATIONS, VISION } from './vision.ts'
import { ShortcutScope } from './shortcuts.ts'
import { SIGN_OUT_FAILED } from './sign-out.ts'
import { useGraphicsSaid } from './graphics-said.ts'
import { MAP } from './map.ts'
import { Toast, useToast, type ShowToast } from './Toast.tsx'
import type { useProjectRoute } from './useProjectRoute.ts'
import { useMyProfile } from './useMyProfile.ts'
import { grows } from './panel/worn.ts'
import { ownName } from './person-name.ts'

// The Violet pilot's Home (docs/missions/2026-12-16-violet-pilot, VP-06): its own chunk, asked for only where the build
// makes it available (the build's own constant, so without the flag the bundler drops the import and the chunk).
const NextHomeMount =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy(() => import('../next/home/NextHomeMount.tsx').then((m) => ({ default: m.NextHomeMount })))
    : null
// The pilot's look (VP-07, the Violet field): first worn while a project is on screen, now at every signed-in place
// while the pilot is on, so Home, Places and a project are one ground (HomeOrPilot). A look that cannot be fetched is
// no look: the Studio stays as it is rather than failing to open.
const RoomLook =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy(() => import('../next/room-look/RoomLook.tsx').catch(() => ({ default: () => null })))
    : null
// Her answer in the person's own space is waited for wherever one is, and said to whoever isn't there: only with the space face to face.
const Watch = fetchWorld
  ? lazy(() => import('../features/personal/face/Watch.ts').catch(() => ({ default: () => null })))
  : null

// Home while Personal is locked says only that: nothing of the project one comes from stays on the model behind it.
const Cleared = fetchWorld
  ? lazy(() => import('../features/map/world/Cleared.tsx').catch(() => ({ default: () => null })))
  : null

// A51's catalog, only where the build reads it: it brings the assisted design with it (docs/plans/home-lighter.md).
const ProjectResources = lazy(() =>
  import('../features/resources/ProjectResources.tsx').then((m) => ({ default: m.ProjectResources })),
)

// Its own key: without one this boundary would take the place of the pilot Home's, and while the look's chunk loads
// React would keep that Home hidden, alive, and show it again on Back with the words it held before they were carried.
const roomLook = RoomLook && NEXT && (
  <Fragment key="room-look">
    <Suspense fallback={null}>
      <RoomLook inside />
    </Suspense>
    <RoomBehind />
  </Fragment>
)

/** What is on the page once a place is there, where the room behind them all is drawn; without it a place is there as it is. */
const STANDS: Partial<Record<Place | 'project', string>> = fetchWorld
  ? {
      project: ':root[data-world] .shell :is(main.mapped, .room-stage)',
      work: ':root[data-world] .places > .ws',
      personal: '.places[data-face]',
    }
  : {}

/** Whether the pilot's Home is the home on screen: built in, chosen by this person (app/next.ts), and the place is home. */
const onPilot = (place: Place) => NextHomeMount !== null && NEXT && place === 'home'

/**
 * What shows when no project is open: Places (the children), or the pilot's Home in its place where `onPilot`. Nothing
 * while a project is open, as before, but the pilot's look for the room where the pilot is on (it draws nothing itself).
 * The pilot's top row carries today's account menu, as it is over a project (a sheet it asks for opens at home). The sheet is
 * Places' own: over the pilot's Home it is all that is drawn of them, for as long as it is up.
 */
function HomeOrPilot(props: {
  children: ReactNode
  project: string | null
  identity: Identity
  routing: ReturnType<typeof useProjectRoute>
  openProject: (projectId: string, join: boolean) => void
  call: ProjectCall | null
  lock: Lock
  setLock: ReturnType<typeof useLock>[1]
  out: { signOut: () => void }
  actions: Parameters<typeof AccountMenu>[0]['actions']
  sheets: { up: boolean; personal: () => void }
}) {
  const { project, routing, sheets } = props
  // The look is worn at every place while the pilot is on, not only over a project: Places, Personal and every sheet
  // stand on the same ground as the pilot's Home. One fragment in every branch, so the look is never taken off and put
  // on again between two places (that would show the Studio's own appearance for a frame).
  // The way in ends at any of them but the pilot's Home, which takes it from where it stands (passage.ts).
  if (project)
    return (
      <>
        {roomLook}
        <Lands there={STANDS.project} />
        {grows() && sheets.up && props.children}
      </>
    )
  const { call } = props
  const foot = call && WAY && <CallFoot call={inCall(call, () => routing.open(call.projectId))} />
  const pilot = onPilot(routing.route.place)
  return (
    <>
      {roomLook}
      {pilot ? <PilotHome {...props} /> : <Lands there={STANDS[routing.route.place]} />}
      {(!pilot || sheets.up) && props.children}
      {foot}
    </>
  )
}

/** The pilot's Home in Places' place (HomeOrPilot decides when). */
function PilotHome(props: Parameters<typeof HomeOrPilot>[0]) {
  const { identity, routing, openProject, call, lock, setLock, out, actions, sheets } = props
  if (!NextHomeMount) return null
  const onLock = () => setLock({ locked: true, by: 'you' })
  // On its board the padlock is in the menu, and among the commands: Home shows what is personal too.
  const own = lock.locked || !Cleared ? actions : { ...actions, lock: onLock }
  // Their own space is shut: what asks that it's them comes over Home, and it is gone to from there.
  const onGo = (place: Place) => (place === 'personal' && lock.locked ? sheets.personal() : routing.goTo(place))
  return (
    <Suspense key="pilot-home" fallback={null}>
      {lock.locked && Cleared && <Cleared />}
      <NextHomeMount
        identity={identity}
        openAt={routing.openAt}
        onOpenProject={openProject}
        onGo={onGo}
        onSignIn={out.signOut}
        call={call ? { title: call.title, onReturn: () => routing.open(call.projectId) } : null}
        lock={lock}
        account={<AccountMenu identity={identity} where="project" actions={own} />}
        onLock={onLock}
      />
    </Suspense>
  )
}

interface SignedInProps {
  identity: Identity
  notice: string | undefined
  routing: ReturnType<typeof useProjectRoute>
  onChooseDev: (identity: Identity | null) => void
  /** This device's sign-out: resolves to whether it went through (sign-out-failed.md). */
  onSignOut: () => Promise<boolean>
  /** Every device the account is on (sign-out-scope.md): Settings' «Sign out of all devices». */
  onSignOutEverywhere: () => Promise<boolean>
}

/** Told when a call ends: the call as it was, and why when this person didn't leave it (call-end.ts). */
type OnEnded = (call: ProjectCall, note: string | null) => void

/**
 * One call at a time, wherever the person is (one-call.ts). A project whose room holds the call stays mounted when the
 * person goes home, to their personal space or to another project (out of sight, taking no keys), so the call goes on;
 * the places' bar or the project's head shows it (call-stays-across-projects.md). A call starting in another project
 * ends the one before, without a word: the person asked for the new one. What a call held was in front of the person,
 * so Home never tells them it as news once it ends (home-since-you-looked.md).
 */
function useCall(ended: RefObject<OnEnded | null>, identity: Identity) {
  const [call, setCall] = useState<ProjectCall | null>(null)
  const [one] = useState(() => oneCall<ProjectCall>())
  useCallSeen(identity, call?.projectId ?? null)
  const report = useCallback(
    (projectId: string, next: ProjectCall | null, note: string | null = null) => {
      const said = one.report(projectId, next)
      if (!said) return
      if (said.leave) void said.leave.leave()
      setCall(next)
      if (said.ended) ended.current?.(said.ended, note)
    },
    [ended, one],
  )
  return [call, report] as const
}

/**
 * The call as the places' bar and another project's head show it: where, what is being sent, text mode, what Sophia is
 * looking at, what stopped a device, back to it, and each off switch.
 */
const inCall = (call: ProjectCall, onReturn: () => void): InCall & { projectId: string } => ({
  projectId: call.projectId,
  title: call.title,
  sending: call.sending,
  textMode: call.textMode,
  looking: call.looking,
  note: call.note,
  onReturn,
  onVoice: () => void call.leaveTextMode(),
  // Quiet: the call's project goes with the call from here, so no recap could show (MeetingRecap; A13's Updates will).
  onLeave: () => void call.leave(),
  onMicrophone: (on) => void call.setMicrophone(on),
  onCamera: (on) => void call.setCamera(on),
  onScreen: (on) => void call.setScreenShare(on),
})

/** A call that ends says so in the toast where its room can't (callEnded). So does a sign-in link that failed. */
function useSayings(input: {
  ended: RefObject<OnEnded | null>
  say: ShowToast
  project: string | null
  notice: string | undefined
}) {
  const { ended, say, project, notice } = input
  useEffect(() => {
    ended.current = (endedCall, note) => {
      const said = callEnded({ title: endedCall.title, note, here: project === endedCall.projectId })
      if (said) say(said)
    }
  })
  useEffect(() => {
    if (notice) say(notice)
  }, [notice, say])
}

/**
 * "Join the room" from Work: the project joins as soon as it can, on that opening only (joinStands). Leaving it before
 * then (home, Back, a closed door) drops the request, so a later visit never joins on its own. It carries the other
 * ask a project opens with: its Invite sheet.
 */
function useJoinRequest(onScreen: string | null) {
  const [joining, setJoining] = useState<string | null>(null)
  const stands = joinStands(joining, onScreen)
  useEffect(() => {
    if (joining !== stands) setJoining(stands)
  }, [joining, stands])
  // A project opened to invite (Home's first run, «With a team»; home-first-run.md): asked once, let go as its shell
  // opens the Invite sheet.
  const [inviting, setInviting] = useState<string | null>(null)
  const invites = joinStands(inviting, onScreen)
  useEffect(() => {
    if (inviting !== invites) setInviting(invites)
  }, [inviting, invites])
  return {
    joining: stands,
    ask: setJoining,
    handled: () => setJoining(null),
    inviting: invites,
    askInvite: setInviting,
    inviteHandled: () => setInviting(null),
  }
}

/** What a project is asked to do as it opens: join its room, or open its Invite sheet. */
type OpenAsks = ReturnType<typeof useJoinRequest>

/**
 * Nothing personal stays in memory while the padlock is shut, wherever the person is (Places may not be mounted), and
 * under every address the account had here (account-cache.ts).
 */
function useForgetWhileLocked(locked: boolean) {
  const client = useQueryClient()
  useEffect(() => {
    if (locked) forgetPersonalReads(client)
  }, [locked, client])
}

/**
 * Back from the provider the padlock sent the person to: a check that passed opens the space, and goes there only if
 * no project is on screen.
 */
function useProviderReturn(input: {
  project: string | null
  place: Place
  setLock: (lock: typeof OPEN) => void
  goTo: (place: 'personal') => void
  say: ShowToast
}) {
  const { project, place, setLock, goTo, say } = input
  const landed = useRef(place) // where the return put them, before its check is answered
  useUnlockOnReturn({
    passed: () => {
      setLock(OPEN)
      // Only while they are still where the return put them: a check that passes late never moves someone who went on.
      if (!project && place === landed.current) goTo('personal')
    },
    unchecked: () => say(NOTICE.unchecked),
  })
}

/**
 * The person's padlock (useLock), and what the places and projects show: a screen shared from a call hides the space as
 * the padlock does, only while it lasts (hide-while-sharing.md).
 */
function useShownLock(identity: Identity, call: ProjectCall | null) {
  const [padlock, setLock, padlockNow] = useLock(accountOf(identity))
  const lock = shownLock(padlock, useScreenShared(call?.sending.screen ?? false))
  // A late write (a copy) checks again as it lands: a share begun since, in this tab or another, hides the space too
  // (Codex P2 on #631).
  const lockedNow = useCallback(() => padlockNow() || browserScreens.shared(), [padlockNow])
  return [lock, setLock, lockedNow] as const
}

/** From a project, your data and how privacy works open at home, where the personal space's sheets are; in a panel, where one is. */
function useSheetsAtHome(leave: () => void): AskedSheets & { up: boolean } & Record<Opening, () => void> {
  const [opening, setOpening] = useState<Opening | null>(null)
  /** What was asked for has opened, and nothing that came of it is closed yet. */
  const [open, setOpen] = useState(false)
  const atHome = (sheet: Opening) => () => {
    setOpening(sheet)
    // A panel is over wherever one is, and one goes back from it to there: only a sheet needs its own place under it.
    if (sheet === 'personal' || !grows()) leave()
  }
  const opened = useCallback(() => {
    setOpening(null)
    setOpen(true)
  }, [])
  const closed = useCallback(() => setOpen(false), [])
  const ways = { data: atHome('data'), privacy: atHome('privacy'), personal: atHome('personal') }
  return { opening, opened, closed, up: opening !== null || open, ...ways }
}

interface ShellsProps {
  /** The project on screen, and the one out of sight whose room holds the call. */
  ids: readonly string[]
  /** The project on screen: the one asked for. */
  onScreen: string | null
  /** The call, when its room is another project's: the one on screen shows it in its head. */
  elsewhere: (InCall & { projectId: string }) | null
  identity: Identity
  account: React.ReactNode
  routing: ReturnType<typeof useProjectRoute>
  asks: OpenAsks
  onCall: (projectId: string, next: ProjectCall | null, note?: string | null) => void
  onSignOut: () => void
  showRoleNotice: ShowToast
  /** To one of the places, from a project's bar. */
  onPlace: (place: Place) => void
  locked: boolean
}

function ProjectShells(props: ShellsProps) {
  const { ids, onScreen, identity, account, routing, asks, onCall, onSignOut } = props
  const { route, show, leave, goTo, goAll } = routing
  // This person's saved name (the account menu's read): their own tile in the call says it at once.
  const own = ownName(useMyProfile(identity).profile?.displayName, identity)
  return (
    <>
      {ids.map((id) => (
        <div key={id} hidden={id !== onScreen}>
          <ShortcutScope.Provider value={id === onScreen}>
            <projectPart.Part
              key={`${accountOf(identity)}:${id}`}
              projectId={id}
              view={id === route.projectId ? shownView(route.view, VISION, CONVERSATIONS, ATTENTION) : 'studio'}
              identity={identity}
              ownName={own}
              account={account}
              onShow={show}
              onOpenProject={routing.openLink}
              onLeave={leave}
              onWork={() => goTo('work')}
              places={{ go: props.onPlace, all: goAll, locked: props.locked }}
              onSignOut={onSignOut}
              showRoleNotice={props.showRoleNotice}
              background={id !== onScreen}
              routed={id === route.projectId}
              exploreResult={id === route.projectId ? route.exploreResult : undefined}
              onOpenExploreResult={routing.openExploreResult}
              onCall={(next, note) => onCall(id, next, note)}
              elsewhere={id === onScreen ? props.elsewhere : null}
              joinOnOpen={asks.joining === id}
              onJoinHandled={asks.handled}
              inviteOnOpen={asks.inviting === id}
              onInviteHandled={asks.inviteHandled}
              // A51's catalog of native resources, read only, where the build reads it (NATIVE_RESOURCES, off by
              // default): keyed by account and project, so another's rows never show here (INC01-DES-002).
              resources={
                NATIVE_RESOURCES ? (
                  <Suspense fallback={null}>
                    <ProjectResources
                      key={`${accountOf(identity)}:${id}`}
                      projectId={id}
                      identity={identity}
                      // A final 401's Sign in again: the same sign-out the project's expired notice offers (UX04).
                      onSignIn={onSignOut}
                    />
                  </Suspense>
                ) : undefined
              }
            />
          </ShortcutScope.Provider>
        </div>
      ))}
    </>
  )
}

/**
 * Everything a signed-in person reaches: the three places (home, their personal space, their work space) and an open
 * project. The personal padlock lives here, above both, so a screen shared from a call hides the space wherever the
 * person is; so does the toast,
 * so a result is said the same way in a project and in the places, and a call that ends out of sight says why.
 */
/** A project opened from the places: the call joined with it when asked (the join request), then the project. */
const opening =
  (
    ask: (projectId: string | null) => void,
    open: (projectId: string) => void,
    askInvite: (projectId: string | null) => void = () => undefined,
  ) =>
  (projectId: string, joins: boolean, invites = false) => {
    ask(joins ? projectId : null)
    askInvite(invites ? projectId : null)
    open(projectId)
  }

/**
 * A sign-out that fails keeps the person in: the toast says so, with Try again, which tries the same once more
 * (sign-out-failed.md, Codex P2 on #410).
 */
const sayingIfFailed = (say: ShowToast) => {
  const tried = (end: () => Promise<boolean>) => (): void => {
    void end().then((out) => {
      if (!out) say(SIGN_OUT_FAILED, tried(end), 'Try again')
    })
  }
  return tried
}

/** This device's sign-out and every device's, each said when it fails (sayingIfFailed). */
const signOuts = (say: ShowToast, props: Pick<SignedInProps, 'onSignOut' | 'onSignOutEverywhere'>) => {
  const tried = sayingIfFailed(say)
  return { signOut: tried(props.onSignOut), signOutEverywhere: tried(props.onSignOutEverywhere) }
}

/** The account menu's actions, wherever it shows: here over a project, in the places their own (Places). */
const accountActions = (
  sheets: { data: () => void; privacy: () => void },
  chooseDev: SignedInProps['onChooseDev'],
  out: { signOut: () => void; signOutEverywhere: () => void },
) => ({ data: sheets.data, privacy: sheets.privacy, chooseDev, ...out })

/**
 * The padlock reaches every project shown or kept for its call: none reads the person's Needs while it is shut. Always
 * mounted with SignedIn, it forgets what is personal while the padlock is shut, wherever the person is.
 */
function ShellsUnderLock({ locked, ...props }: ShellsProps) {
  useForgetWhileLocked(locked)
  return (
    <PersonalLocked.Provider value={locked}>
      <ProjectShells {...props} locked={locked} />
    </PersonalLocked.Provider>
  )
}

interface BeyondProps {
  identity: Identity
  locked: boolean
  here: boolean
  goTo: (place: Place) => void
  toast: ReturnType<typeof useToast>
}
/** What is said of anywhere, wherever one is. */
const Beyond = ({ goTo, toast, ...rest }: BeyondProps) => (
  <>
    {Watch && (
      <Suspense fallback={null}>
        <Watch {...rest} onGo={() => goTo('personal')} />
      </Suspense>
    )}
    <Toast notice={toast.notice} onHide={toast.hide} />
  </>
)

/** Once Home has nothing else to do, what a press on a project needs is had (warm.ts); not on a connection that asks to save data. */
function useWarmProject() {
  useEffect(() => whenQuiet(projectPart.fetch), [])
}

function SignedIn(props: SignedInProps) {
  const { identity, notice, routing, onChooseDev } = props
  const { route, open, openAt, openLink, leave, goTo, goAll } = routing
  const toast = useToast()
  const ended = useRef<OnEnded | null>(null)
  const [call, reportCall] = useCall(ended, identity)
  const join = useJoinRequest(route.projectId)
  const [lock, setLock, lockedNow] = useShownLock(identity, call)
  const project = route.projectId
  const openProject = opening(join.ask, open, join.askInvite)
  useProviderReturn({ project, place: route.place, setLock, goTo, say: toast.show })
  useSayings({ ended, say: toast.show, project, notice })
  useGraphicsSaid(MAP, toast.show)
  useWarmProject()
  const sheets = useSheetsAtHome(leave)
  const out = signOuts(toast.show, props)
  const actions = accountActions(sheets, onChooseDev, out)
  // Their own space is shut: what asks that it's them comes over where one is, and it is gone to from there.
  const onPlace = (place: Place) => (place === 'personal' && lock.locked ? sheets.personal() : goTo(place))
  // A call in another project than the one on screen goes on, in sight.
  const away = call && call.projectId !== project ? call : null
  const elsewhere = away && project ? inCall(away, () => open(away.projectId)) : null
  const ids = [project, away?.projectId ?? null].filter((id): id is string => id !== null)
  const everywhere = useEverywhereFrom({ identity, on: project, go: onPlace, all: goAll, open: openLink })
  return (
    <EverywhereProvider value={everywhere}>
      <ShellsUnderLock
        {...{ ids, elsewhere, identity, routing, onPlace }}
        locked={lock.locked}
        onScreen={project}
        account={<AccountMenu identity={identity} where="project" actions={actions} />}
        asks={join}
        onCall={reportCall}
        onSignOut={out.signOut}
        showRoleNotice={toast.show}
      />
      <HomeOrPilot {...{ project, identity, routing, openProject, call, lock, setLock, out, actions, sheets }}>
        <Places
          sheetsOnly={project !== null || onPilot(route.place)}
          place={route.place}
          {...{ identity, lock, setLock, lockedNow, sheets, onChooseDev }}
          call={call ? inCall(call, () => open(call.projectId)) : null}
          toast={toast.show}
          onGo={goTo}
          all={route.all ?? null}
          onAll={goAll}
          onOpenProject={openProject}
          onOpenLink={openLink}
          onOpenView={(projectId, view, at) => {
            // No served Resources yet in the signed-in app: a permission opens its task (withoutResources).
            const where = withoutResources(view, at)
            openAt(projectId, where.view, where.at)
          }}
          onSignOut={out.signOut}
          onSignOutEverywhere={out.signOutEverywhere}
        />
      </HomeOrPilot>
      <Beyond {...{ identity, goTo, toast }} locked={lock.locked} here={!project && route.place === 'personal'} />
    </EverywhereProvider>
  )
}

/**
 * The signed-in Studio as App draws it once its chunk is here: the opening's last step (Home's reads, then the warming)
 * and the Studio itself, afresh for each account.
 */
export function Studio(props: SignedInProps) {
  return (
    <>
      <OpeningPrepares identity={props.identity} />
      <SignedIn key={accountOf(props.identity)} {...props} />
    </>
  )
}
