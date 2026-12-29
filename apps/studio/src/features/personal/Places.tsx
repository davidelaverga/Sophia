// The three places outside a project (direction C, "Two doors"): home with its two doors, the personal space and the
// work space, under one bar. One place in three states: a door grows into its space and shrinks back into itself, and
// the hairline with the lock is always at the edge you crossed. This component owns what is open over the places (the
// notes, the sheets, the small menus) and wires the keys; the places render; the words come from the view modules. The
// toast is the app's (SignedIn), so a result is said the same way in a project and here.
import { InvitedBand, InvitedProjects, invitedAt } from '../access/InvitedBand.tsx'
import { usePendingInvitations } from '../access/pending-read.ts'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import type { ProjectRelease, ProjectSummary } from '@sophia/contracts'
import { isControlled, type SpaceRead as Space } from '../../api/personal.ts'
import { asksHome } from '../../app/passage.ts'
import { NEXT } from '../../app/next.ts'
import { useNight } from '../../app/night.ts'
import { WORK_PLACE } from '../../app/place-names.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useShownIdentity } from '../../app/useMyProfile.ts'
import { useDocumentTitle } from '../../app/document-title.ts'
import { MAP } from '../../app/map.ts'
import type { AllView, Place, View as ProjectView } from '../../app/route.ts'
import { modalOnScreen } from '../../app/shortcuts.ts'
import { useCommands } from '../../app/useCommands.ts'
import type { ShowToast } from '../../app/Toast.tsx'
import { DataSheet } from './DataSheet.tsx'
import { epochNow } from './epoch.ts'
import {
  conversationLanding,
  focusLater,
  focusNotesToggle,
  focusPersonalSwitch,
  homeRowFor,
  placesAccount,
} from './focus.ts'
import { OPEN, asking, lockedBy, type Lock } from './lock.ts'
import { NOTICE } from './notice-view.ts'
import { PlaceDialogs } from './PlaceDialogs.tsx'
import { PlacesBar, type InCall } from './PlacesBar.tsx'
import { PersonalSpace } from './PersonalSpace.tsx'
import { useFace } from './face/use-face.ts'
import { NEEDS_SHOWN, useNeeds } from './useNeeds.ts'
import { turnShown } from './turn-shown.ts'
import type { NeedAt } from '../../api/needs.ts'
import { usePresses, type Presses } from './presses.ts'
import {
  dateLine,
  firstName,
  greeting,
  homeShown,
  PLACE_TITLE,
  placeAt,
  READ_FAILED,
  readState,
  sophiaSays,
  allProjects,
  youDoor,
  type Said,
} from './places-view.ts'
import { useSaidOnce, useSinceNews } from './useSinceNews.ts'
import type { Read } from './ReadNotes.tsx'
import { useEscape } from './useEscape.ts'
import {
  usePersonalSpace,
  usePersonalWrites,
  useProjects,
  useReadAgainOnErasure,
  useReadBack,
  type PersonalWrites,
  type ReadBack,
} from './usePersonal.ts'
import { usePlaceMotion } from './usePlaceMotion.ts'
import type { Handed } from './handed.ts'
import type { PlaceStageProps } from '../map/PlaceStage.tsx'
import { Welcome } from './Welcome.tsx'
import { useSeenBefore, welcomes } from './home-seen.ts'
import { FirstRun, FirstRunHeld, useFirstRun } from './FirstRun.tsx'
import { WorkSpace } from './WorkSpace.tsx'
import { AllNav } from '../studio/AllNav.tsx'
import { VIEW_LABEL } from '../studio/ViewNav.tsx'
import { useArchivedWork } from '../studio/Archive.tsx'
import { useWaitsInAll } from '../map/use-all.ts'
import type { InStudio } from '../../app/in-place.ts'
import { atOnce } from '../studio/at-once.tsx'
import { takeNotesAsked } from '../../app/came.ts'
import { personalFailure } from './write-words.ts'
import { useNow } from '../../app/use-now.ts'
import './personal.css'

interface Lazily<P> {
  default: ComponentType<P>
}

// The one room behind both spaces (features/map/world): the map's own flag, and its own chunk. One that can't be fetched is
// none, and the spaces stand on their own ground.
const PlaceStage =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? lazy(() =>
        import('../map/PlaceStage.tsx').then(
          (m): Lazily<PlaceStageProps> => ({ default: m.PlaceStage }),
          (): Lazily<PlaceStageProps> => ({ default: () => null }),
        ),
      )
    : null

/** What there is of all of their projects, in that same room. */
const AllMap =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? atOnce(async () => (await import('../map/AllMap.tsx')).AllMap)
    : null

/** Those one is invited to. */
const Invited = MAP ? InvitedProjects : InvitedBand

/** A sheet asked for from outside the places (a project's account menu, or the pilot's Home): it opens once the person is home. `personal`: the way
 * into their own space, which asks that it's them first while that is shut. */
export type Opening = 'data' | 'privacy' | 'personal'
export interface AskedSheets {
  opening: Opening | null
  opened: () => void
  /** What was opened is closed, with whatever came of it (confirming it's you, for your data). */
  closed: () => void
}

export interface PlacesProps {
  place: Place
  identity: Identity
  /** The padlock, or a screen shared from a call while it lasts (shownLock). */
  lock: Lock
  /** The person's padlock: shut by them, or opened once they confirmed it's them. */
  setLock: (lock: Lock) => void
  /** The padlock as stored this moment (useLock), for what arrives later: a copy's export. */
  lockedNow: () => boolean
  /** The room this person is in, if any: the bar shows it. */
  call: (InCall & { projectId: string }) | null
  toast: ShowToast
  sheets: AskedSheets
  /** Another Home is on the page (the pilot's): of the places only the sheet that was asked for is drawn, over it. */
  sheetsOnly: boolean
  /** Of all of their projects, what is seen together (docs/plans/navigation.md); none for the list of them. */
  all: AllView | null
  onAll: (all: AllView | null) => void
  /** `replace`: take this history entry's place (a place that can't be shown, which Back must not land on again). */
  onGo: (place: Place, replace?: boolean) => void
  /** `invite`: with its Invite sheet open over it (Home's first run, «With a team»; home-first-run.md). */
  onOpenProject: (projectId: string, join: boolean, invite?: boolean) => void
  /** A project at one of its views: where a need lives (docs/plans/needs-api.md). */
  onOpenView: (projectId: string, view: ProjectView, at: NeedAt) => void
  /** And at a piece of it, as a link to that names it. */
  onOpenLink: (at: InStudio) => void
  onChooseDev: (identity: Identity | null) => void
  onSignOut: () => void
  onSignOutEverywhere: () => void
}

const ANNOUNCE: Record<Place, string> = {
  home: 'Home',
  personal: 'Personal space. Only you can see it.',
  work: `${WORK_PLACE}. Shared with your team.`,
}

/** Per-device convenience keyed by account (the token's subject, stable across email changes). */
const flagKey = (account: string, flag: string) => `sophia.personal.${flag}.v1.${account}`
function readFlag(account: string, flag: string): string | null {
  try {
    return localStorage.getItem(flagKey(account, flag))
  } catch {
    return null
  }
}
function writeFlag(account: string, flag: string, value: string): void {
  try {
    localStorage.setItem(flagKey(account, flag), value)
  } catch {
    // storage unavailable: the page forgets it on reload
  }
}

/** A clock that moves every 20 s: "starts in 12 min" counts down, and a session about to start becomes the verb. */
function useNowDate(): Date {
  const now = useNow(20_000)
  return useMemo(() => new Date(now), [now])
}

interface Unlock {
  /** Where to go once the person confirmed it's them: they arrive where they asked, and aren't asked again. */
  after: (() => void) | null
}

/** What is open over the places. The small menus close themselves (usePopover); navigating closes them too. */
function useLayers() {
  const [chip, setChip] = useState(false)
  const [earlier, setEarlier] = useState(false)
  const [notes, setNotes] = useState(takeNotesAsked)
  const [data, setData] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [unlock, setUnlock] = useState<Unlock | null>(null)
  const [newProject, setNewProject] = useState(false)
  const closeMenus = useCallback(() => {
    setChip(false)
    setEarlier(false)
  }, [])
  return {
    chip,
    setChip,
    earlier,
    setEarlier,
    notes,
    setNotes,
    data,
    setData,
    privacy,
    setPrivacy,
    unlock,
    setUnlock,
    newProject,
    setNewProject,
    closeMenus,
  }
}

type Layers = ReturnType<typeof useLayers>

/** Notes carried since Work was last open (the edge and the phone's Work switch count them), marked new once there. */
function useCarried(place: Place) {
  const [unseen, setUnseen] = useState(0)
  const [pulse, setPulse] = useState(0)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    if (place === 'work') setUnseen(0)
    else setFresh(new Set())
  }, [place])
  return {
    unseen,
    pulse,
    fresh,
    add: (releaseId: string | null) => {
      setUnseen((n) => n + 1)
      setPulse((n) => n + 1)
      if (releaseId) setFresh((s) => new Set([...s, releaseId]))
    },
  }
}

type Carried = ReturnType<typeof useCarried>

/** Where to land after arriving: Home's row for the side left, the conversation, or Work's heading. */
function arrivalLanding(place: Place, left: Place): HTMLElement | null {
  if (place === 'personal') return conversationLanding()
  const door = place === 'home' ? homeRowFor(left) : null
  return door ?? document.getElementById(place === 'work' ? 'c-w-h' : 'c-p-h')
}

function useArrival(place: Place) {
  const last = useRef<Place | null>(null)
  useEffect(() => {
    const left = last.current
    last.current = place
    if (left === null || left === place) return undefined
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const land = focusLater()
    const timer = setTimeout(() => land(arrivalLanding(place, left)), reduced ? 0 : 420)
    return () => clearTimeout(timer)
  }, [place])
}

/**
 * Moving between the places, and the padlock. Personal behind a shut padlock asks the person to confirm it's them;
 * hidden by a shared screen, it says so, and shows again when the share stops (hide-while-sharing.md).
 */
function usePlaceNavigation(props: PlacesProps, layers: Layers) {
  const { place, lock, setLock, onGo, identity, toast, all, onAll } = props
  const account = accountOf(identity)
  const arrive = useCallback(
    (target: Place, then?: () => void) => {
      layers.closeMenus()
      if (target !== 'home') writeFlag(account, 'last', target)
      if (target === 'home') asksHome()
      // From what is seen of all of the projects one goes back to them too.
      if (target !== place) onGo(target)
      else if (all) onAll(null)
      then?.()
    },
    [layers, place, onGo, account, all, onAll],
  )
  const hiddenBy = lockedBy(lock)
  /** Open the space, then `after`: the check where the padlock is shut; nothing to open while a screen is shared. */
  const unlockThen = useCallback(
    (after: (() => void) | null) => {
      if (hiddenBy === 'screen') toast(NOTICE.hidden)
      else layers.setUnlock({ after })
    },
    [hiddenBy, layers, toast],
  )
  // Once the person confirmed it's them, they arrive where they asked to go: the check is not asked again.
  const enter = useCallback(
    (target: Place, then?: () => void) => {
      if (target === 'personal' && hiddenBy) unlockThen(() => arrive('personal', then))
      else arrive(target, then)
    },
    [hiddenBy, unlockThen, arrive],
  )
  const lockNow = () => {
    setLock({ locked: true, by: 'you' })
    if (place === 'personal') {
      onGo('home', true)
      focusPersonalSwitch()
    }
    toast(NOTICE.locked)
  }
  return {
    enter,
    lockNow,
    unlockThen,
    // Over a shared screen L locks: the padlock then stays after the share.
    toggleLock: () => (hiddenBy === 'you' ? unlockThen(null) : lockNow()),
    unlocked: () => {
      const after = layers.unlock?.after
      setLock(OPEN)
      layers.setUnlock(null)
      after?.()
    },
  }
}

type Nav = ReturnType<typeof usePlaceNavigation>

/**
 * Taking a carried note back from Work, with Undo that carries it to the same project again. Its press waits while
 * it is taken back (presses.ts): a second takes nothing back, and says nothing over the first.
 */
function takeBack(writes: PersonalWrites, toast: ShowToast, presses: Presses) {
  return (release: ProjectRelease, project: ProjectSummary) => {
    const again = (noteId: string) => () =>
      void writes.carry(noteId, project.projectId).catch((err: unknown) => toast(personalFailure(err)))
    const land = focusLater() // its button goes with the note: Work's heading, unless they moved on meanwhile
    presses.press(release.id, () =>
      writes.takeBack(release.id).then(
        (receipt) => {
          land(document.getElementById('c-w-h'))
          toast(NOTICE.takenBack, receipt.noteId ? again(receipt.noteId) : undefined)
        },
        (err: unknown) => toast(personalFailure(err)),
      ),
    )
  }
}

/** What a key does at home: Enter from nowhere goes in; an arrow outside a field, a menu or the switch picks a door. */
function homeKey(e: KeyboardEvent): 'enter' | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return null
  return e.key === 'Enter' && document.activeElement === document.body ? 'enter' : null
}

/** Enter at home goes to the side used last ("/" reaches Sophia's line, ↑/↓ the index: Welcome.tsx). */
function useHomeKeys(place: Place, active: boolean, account: string, nav: Nav) {
  useEffect(() => {
    if (place !== 'home' || !active) return undefined
    const onKey = (e: KeyboardEvent) => {
      const key = modalOnScreen() ? null : homeKey(e) // a sheet on screen owns the keys
      if (key === 'enter') nav.enter(readFlag(account, 'last') === 'work' ? 'work' : 'personal')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [place, active, account, nav])
}

/**
 * H, P, W go to the three places; D opens your data; L the padlock; T the notes: as commands (docs/plans/commands.md),
 * so the palette and the index know them. Esc closes what opened last.
 */
function usePlaceKeys(props: PlacesProps, layers: Layers, nav: Nav) {
  const { place } = props
  const free = !layers.unlock && !layers.privacy && !layers.data
  useCommands(
    [
      { id: 'home', words: 'Home', group: 'go', key: 'h', run: () => nav.enter('home') },
      {
        id: 'personal',
        words: 'Personal',
        group: 'go',
        key: 'p',
        also: ['sophia', 'companion'],
        run: () => nav.enter('personal'),
      },
      { id: 'work', words: 'Your projects', group: 'go', key: 'w', run: () => nav.enter('work') },
      {
        id: 'data',
        words: 'Your data',
        group: 'do',
        key: 'd',
        also: ['privacy', 'export'],
        run: () => layers.setData(true),
      },
      {
        id: 'lock',
        words: lockedBy(props.lock) === 'you' ? 'Unlock your space' : 'Lock your space',
        group: 'do',
        key: 'l',
        run: nav.toggleLock,
      },
      {
        id: 'notes',
        words: 'Your notes',
        group: 'do',
        key: 't',
        run: () => nav.enter('personal', () => layers.setNotes(place === 'personal' ? !layers.notes : true)),
      },
    ],
    free,
  )
  useHomeKeys(place, free, accountOf(props.identity), nav)
  // With nothing open, Escape takes the place home; each open layer closes first, the latest first. The menus and the
  // sheets close themselves (usePopover, useDialog).
  useEscape(place !== 'home', () => nav.enter('home'))
  // Only where the notes are on screen: elsewhere they stay open for the way back, and Esc goes home.
  useEscape(layers.notes && place === 'personal', () => {
    layers.setNotes(false)
    focusNotesToggle()
  })
}

/** A sheet asked for from a project opens here, once; and once none is left open, that is told. */
function useOpening(props: PlacesProps, layers: Layers, nav: Nav) {
  const { opening, opened, closed } = props.sheets
  const { setData, setPrivacy } = layers
  const open = layers.data || layers.privacy || layers.unlock !== null
  const enter = useRef(nav.enter)
  enter.current = nav.enter
  useEffect(() => (open ? closed : undefined), [open, closed])
  useEffect(() => {
    if (!opening) return
    if (opening === 'data') setData(true)
    else if (opening === 'privacy') setPrivacy(true)
    else enter.current('personal')
    opened()
  }, [opening, opened, setData, setPrivacy])
}

interface View {
  props: PlacesProps
  now: Date
  layers: Layers
  space: ReturnType<typeof usePersonalSpace>['space']
  /** How a reply that is waited for goes. */
  waits: ReturnType<typeof usePersonalSpace>['waits']
  /** What the places may show of the space: nothing while it is locked, not even what was read before it shut. */
  personal: Space | undefined
  /** A long conversation read back, before what the space lists. */
  readBack: ReadBack
  projects: ReturnType<typeof useProjects>
  /** The signed-in person as the places name them: the name they saved first (one-truth.md). */
  you: Identity
  writes: PersonalWrites
  shown: readonly Place[]
  nav: Nav
  carried: Carried
  /** Words said to Sophia from Home, on their way to Personal's composer (useHanded), and how to hand some. */
  handed: Handed | null
  hand: (words: string) => void
  taken: () => void
  /** The projects Work's list shows, in its order; null until it has said so. */
  listed: readonly string[] | null
  list: (projectIds: readonly string[]) => void
}

/** Words said to Sophia from Home wait here for Personal's composer to take them; each handing is its own. */
function useHand() {
  const [handed, setHanded] = useState<Handed | null>(null)
  const next = useRef(0)
  return {
    handed,
    hand: (words: string) => setHanded({ words, id: (next.current += 1) }),
    taken: () => setHanded(null),
  }
}

const personalRead = (v: View): Read => ({
  state: readState(v.space),
  failed: READ_FAILED.personal,
  retry: () => void v.space.refetch(),
})

/**
 * A controlled space shown while its latest read failed (the read before stays, react-query's): said as of then, with
 * Try again. The old way's reads say nothing here, as before.
 */
function staleOf(v: View): { asOf: string; retry: () => void } | null {
  const data = v.personal
  if (!data || !isControlled(data) || !v.space.isError) return null
  return { asOf: data.asOf, retry: () => void v.space.refetch() }
}

const projectsRead = (v: View): Read => ({
  state: readState(v.projects),
  failed: READ_FAILED.projects,
  retry: () => void v.projects.refetch(),
})

/**
 * Sophia's sentence on Home, with what changed since you last looked in the projects it shows, as the visit began
 * (useSinceNews), kept as said once she says it.
 */
function useHomeSays(v: View, answers: boolean | undefined): Said[] {
  const { props, now } = v
  const projects = v.projects.data?.projects
  const call = props.call ?? null
  const visit = useSinceNews(props.identity, projects && homeShown(projects, now), {
    here: placeAt(v.shown) === 'home',
    inCall: call !== null,
    covered: sophiaSays(projects, now, call, answers === true).length > 0,
    theirs: projects?.map((p) => p.projectId),
  })
  const says = sophiaSays(projects, now, call, answers === true, visit.news)
  useSaidOnce(props.identity, visit, says)
  return says
}

/**
 * Home's guided first run (home-first-run.md): its place held while it can't tell yet, then the run while it shows.
 * Made, the project opens, with its Invite sheet when the person works with a team; made after it ended, the projects
 * are read again and nobody is taken into it. While it may yet come (its projects unread), `pending`: Home holds an
 * unseen `data-guide` mark that the keys' tip waits for (KeysTip.tsx, demo-findings-1.md P2-1).
 */
function useHomeFirstRun(v: View): { node: ReactNode; pending: boolean } {
  const { identity, onOpenProject } = v.props
  const first = useFirstRun(identity, v.projects.data?.projects)
  const { pending } = first
  if (first.holds) return { node: <FirstRunHeld />, pending }
  if (!first.shows) return { node: undefined, pending }
  const node = (
    <FirstRun
      identity={identity}
      profile={first.profile}
      onEnd={first.end}
      onCreated={(id, team) => {
        first.end()
        onOpenProject(id, false, team)
      }}
      onAdded={() => void v.projects.refetch()}
    />
  )
  return { node, pending }
}

/** «Welcome» on an empty space's first visit only, the hour's greeting after (home-welcome-once.md). */
function useHomeFresh(v: View): boolean {
  const data = v.personal
  const seenBefore = useSeenBefore(accountOf(v.props.identity), !!data && v.shown.includes('home'))
  return welcomes({ fresh: !!data && data.turns.length === 0 && data.notes.length === 0, seenBefore })
}

function Home({ v }: { v: View }) {
  const { props, now, nav } = v
  const data = v.personal
  // What needs the person (A15, the vision flag): undefined without the flag or the read, and Home is as it was.
  const { seen: needs, read: needsRead } = useNeeds(
    props.identity.token,
    {
      project: props.onOpenView,
      personal: (turnId) => {
        nav.enter('personal')
        if (!turnId) return Promise.resolve(true)
        // The reply may have come from another device: the space is read again and the turn waited for against that
        // read, not the cached one (Codex on #245).
        return turnShown(turnId, { read: v.space.refetch() })
      },
    },
    { locked: props.lock.locked },
  )
  const projects = v.projects.data?.projects
  const fresh = useHomeFresh(v)
  // Whether Sophia answers here, as the API says; unknown until the space is read (home-no-companion.md).
  const answers = data ? data.companion !== 'unavailable' : undefined
  const says = useHomeSays(v, answers)
  const first = useHomeFirstRun(v)
  return (
    <main className="c-home" data-place-view="home" data-content hidden={!v.shown.includes('home')}>
      {first.pending && <span hidden data-guide="held" />}
      <Welcome
        hello={greeting(now.getHours(), null, fresh)}
        name={firstName(v.you)}
        date={dateLine(now)}
        says={says}
        you={youDoor({ locked: lockedBy(props.lock), turns: data?.turns, notes: data?.notes.length ?? 0, now })}
        reads={needsRead ? [personalRead(v), projectsRead(v), needsRead] : [personalRead(v), projectsRead(v)]}
        needs={needs}
        invited={<InvitedBand identity={props.identity} onOpen={(id) => props.onOpenProject(id, false)} />}
        firstRun={first.node}
        projects={projects}
        loadingProjects={readState(v.projects) === 'loading'}
        now={now}
        inCallProject={props.call?.projectId ?? null}
        all={allProjects(projects)}
        {...{ locked: props.lock.locked, needsLocked: NEEDS_SHOWN ? lockedBy(props.lock) : null }}
        answers={answers}
        hidden={!v.shown.includes('home')}
        here={placeAt(v.shown) === 'home'}
        actions={{
          personal: () => nav.enter('personal'),
          notes: () => nav.enter('personal', () => v.layers.setNotes(true)),
          work: () => nav.enter('work'),
          newProject: () => nav.enter('work', () => v.layers.setNewProject(true)),
          unlock: nav.toggleLock,
          // Your own call's row takes you back to it; leaving stays with the bar's room pill.
          room: (id, action) =>
            action === 'back' ? props.call?.onReturn() : props.onOpenProject(id, action === 'join'),
          // Your words go to Personal at once, and its composer sends them as its own (useHanded).
          say: (text) => {
            v.hand(text)
            nav.enter('personal')
          },
          updates: (projectId) => props.onOpenView(projectId, 'updates', {}),
        }}
      />
    </main>
  )
}

function Personal({ v }: { v: View }) {
  const { props, layers, nav, carried } = v
  return (
    <PersonalSpace
      hidden={!v.shown.includes('personal') || props.lock.locked}
      handed={v.handed}
      onHanded={v.taken}
      locked={props.lock.locked}
      now={v.now}
      account={accountOf(props.identity)}
      name={firstName(v.you)}
      space={v.personal}
      epoch={v.personal?.epoch ?? v.projects.data?.personalEpoch}
      readBack={v.readBack}
      read={personalRead(v)}
      waits={v.waits}
      spaceCurrent={v.space.isSuccess && !v.space.isFetching}
      spaceChecking={v.space.isFetching}
      stale={staleOf(v)}
      projects={v.projects.data?.projects}
      projectsRead={projectsRead(v)}
      writes={v.writes}
      notes={{ open: layers.notes, set: layers.setNotes }}
      earlier={{ open: layers.earlier, set: layers.setEarlier }}
      edge={{ badge: carried.unseen, pulse: carried.pulse }}
      toast={props.toast}
      onCarried={carried.add}
      onCross={() => nav.enter('work')}
      onStartProject={() => nav.enter('work', () => layers.setNewProject(true))}
    />
  )
}

function Work({ v }: { v: View }) {
  const { props, layers, nav } = v
  const presses = usePresses()
  const archived = useArchivedWork(props.identity)
  return (
    <WorkSpace
      hidden={!v.shown.includes('work') || props.all !== null}
      token={props.identity.token}
      projects={v.projects.data?.projects}
      invited={<Invited identity={props.identity} onOpen={(id) => props.onOpenProject(id, false)} />}
      archived={archived}
      onList={v.list}
      read={projectsRead(v)}
      fresh={v.carried.fresh}
      inCallProject={props.call?.projectId ?? null}
      personalLock={lockedBy(props.lock)}
      newProject={{ open: layers.newProject, set: layers.setNewProject }}
      actions={{
        open: (id) => props.onOpenProject(id, false),
        join: (id) => props.onOpenProject(id, true),
        leaveRoom: () => props.call?.onLeave(),
        takeBack: takeBack(v.writes, props.toast, presses),
        takingBack: presses.waits,
        cross: () => nav.enter('personal'),
      }}
    />
  )
}

/** What stands behind the two spaces: the room, and on its table the project a person points at in the list. */
function Behind({ v }: { v: View }) {
  const { place, identity, onOpenView } = v.props
  const projects = v.projects.data?.projects
  const { listed } = v
  const shown = useMemo(
    () => (listed ? listed.flatMap((id) => projects?.find((p) => p.projectId === id) ?? []) : (projects ?? [])),
    [projects, listed],
  )
  const invitations = usePendingInvitations(identity).data?.invitations
  const invited = useMemo(
    () => (invitations ?? []).map(({ id, projectTitle: title }) => ({ id: invitedAt(id), title })),
    [invitations],
  )
  // A person's own space is a page of its own, as Home is.
  if (!PlaceStage || place !== 'work' || v.props.all) return null
  const onMap = (projectId: string, hash: string) => {
    onOpenView(projectId, 'map', {})
    // The map reads its place from the address as it mounts (use-where.ts): it opens where the press was.
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + hash)
  }
  return (
    <Suspense fallback={null}>
      <PlaceStage
        {...{ place, identity, onMap, invited }}
        onHome={() => v.nav.enter('home')}
        projects={shown}
        calls={v.props.call?.projectId ?? null}
      />
    </Suspense>
  )
}

/** What there is of all of their projects together, in the same room (docs/plans/navigation.md). */
function All({ v }: { v: View }) {
  const { all, identity, onOpenLink, onAll } = v.props
  const projects = v.projects.data?.projects
  if (!AllMap || !all || !projects) return null
  return (
    <AllMap.Part
      {...{ all, identity, projects }}
      onPiece={(projectId, view, hash) => onOpenLink({ projectId, view, hash, report: null })}
      onProjects={() => onAll(null)}
    />
  )
}

/** What there is of all of their projects, by the bar's left (docs/plans/navigation.md). */
function AllIn({ v }: { v: View }) {
  const { identity, all, onAll, onOpenView } = v.props
  const waits = useWaitsInAll(identity, v.projects.data?.projects)
  const none = v.projects.data?.projects.length === 0
  return (
    <AllNav
      {...{ identity, all, onAll, waits, none }}
      onGo={v.nav.enter}
      onView={(id, view) => onOpenView(id, view, {})}
    />
  )
}

function Bar({ v }: { v: View }) {
  const { props, layers, nav } = v
  return (
    <PlacesBar
      place={props.place}
      here={MAP && props.place === 'work' && <AllIn v={v} />}
      inside={props.all !== null}
      locked={props.lock.locked}
      newInWork={v.carried.unseen}
      identity={props.identity}
      call={props.call}
      chip={{ open: layers.chip, set: layers.setChip }}
      actions={{
        go: nav.enter,
        lockNow: () => {
          layers.setChip(false)
          nav.lockNow()
        },
        privacy: () => {
          layers.closeMenus()
          layers.setPrivacy(true)
        },
        data: () => layers.setData(true),
        chooseDev: props.onChooseDev,
        signOut: props.onSignOut,
        signOutEverywhere: props.onSignOutEverywhere,
      }}
    />
  )
}

/** One sheet at a time: "Unlock to copy or delete" closes your data, and unlocking opens it again. */
function Sheets({ v }: { v: View }) {
  const { props, layers, nav } = v
  const { identity } = props
  return (
    <>
      <PlaceDialogs
        layers={layers}
        me={tokenSubject(identity.token)}
        identity={identity}
        inCall={!!props.call}
        lockedBy={lockedBy(props.lock)}
        onUnlocked={nav.unlocked}
      />
      {layers.data && (
        <DataSheet
          name={identity.name}
          token={identity.token}
          who={v.you.displayName ?? firstName(v.you) ?? identity.name}
          space={v.personal}
          read={personalRead(v)}
          epoch={epochNow(v.personal, v.projects.data)}
          locked={props.lock.locked}
          lockedNow={props.lockedNow}
          toast={props.toast}
          onClose={() => layers.setData(false)}
          returnTo={placesAccount}
          onUnlock={() => {
            if (lockedBy(props.lock) === 'you') layers.setData(false)
            nav.unlockThen(() => layers.setData(true))
          }}
          onErase={v.writes.erase}
        />
      )}
    </>
  )
}

/**
 * What a shut space does, whoever shut it (the person's L, a call, another tab). It is never on screen: arriving at it
 * (a reload, Back, a room joined) lands at home instead, in its history entry's place, so Back goes on past it, and the
 * focus waits on the bar's Personal switch, never on the page. Its notes close. (What was read of it is dropped above
 * the places, wherever the person is: SignedIn.)
 */
function useShutSpace({ place, lock, onGo }: PlacesProps, setNotes: (open: boolean) => void) {
  // Shut only while the tabs are asked whether one shares (a tab just opened): the space stays, unread, until they say.
  const shut = lock.locked && !asking(lock)
  useEffect(() => {
    if (place !== 'personal' || !shut) return
    onGo('home', true)
    focusPersonalSwitch()
  }, [place, shut, onGo])
  useEffect(() => {
    if (shut) setNotes(false)
  }, [shut, setNotes])
}

/**
 * Another tab's unlock closes this tab's unlock sheet and does nothing else: only the tab whose check passed goes where
 * it was asked (a tab sharing its screen in a call never moves into the space on its own). The sheet gives the focus
 * back to what opened it (useDialog), or to the place.
 */
function useUnlockedElsewhere(locked: boolean, layers: Layers) {
  const { unlock, setUnlock } = layers
  useEffect(() => {
    if (!locked && unlock) setUnlock(null)
  }, [locked, unlock, setUnlock])
}

/**
 * Each project as a command, «Open <title>», with no key (find-projects.md): offered once what is typed names it, so
 * the blank palette stays as it was however many projects there are.
 */
function useProjectCommands(
  projects: readonly { projectId: string; title: string }[] | undefined,
  open: PlacesProps['onOpenProject'],
) {
  useCommands(
    (projects ?? []).map((p) => ({
      id: `project:${p.projectId}`,
      words: `Open ${p.title}`,
      group: 'go' as const,
      typed: true,
      run: () => open(p.projectId, false),
    })),
  )
}

/** The person's own space is a page of its own there, with its own ground, by day and in the evening. */
function useFacing(place: Place) {
  const face = useFace(place === 'personal') !== null
  const night = useNight()
  return {
    'data-face': (face && place === 'personal') || undefined,
    'data-evening': (face && night) || undefined,
  }
}

export function Places(props: PlacesProps) {
  const { place, identity, lock, sheetsOnly } = props
  const root = useRef<HTMLDivElement>(null)
  const layers = useLayers()
  const nav = usePlaceNavigation(props, layers)
  const { space, waits } = usePersonalSpace(identity, !lock.locked)
  const projects = useProjects(identity)
  useReadAgainOnErasure(identity, lock.locked ? undefined : space.data, projects.data)
  const hand = useHand()
  const [listed, list] = useState<readonly string[] | null>(null)
  const v: View = {
    props,
    now: useNowDate(),
    layers,
    space,
    waits,
    personal: lock.locked ? undefined : space.data,
    readBack: useReadBack(identity, lock.locked ? undefined : space.data),
    projects,
    you: useShownIdentity(identity),
    writes: usePersonalWrites(identity, lock.locked),
    shown: usePlaceMotion(place, root),
    nav,
    carried: useCarried(place),
    ...hand,
    listed,
    list,
  }
  useArrival(place)
  usePlaceKeys(props, layers, nav)
  useProjectCommands(projects.data?.projects, props.onOpenProject)
  useOpening(props, layers, nav)
  const seen = props.all && `${VIEW_LABEL[props.all]} in all projects`
  useDocumentTitle(sheetsOnly ? null : seen ? `${seen} · Sophia` : PLACE_TITLE[place])
  useShutSpace(props, layers.setNotes)
  useUnlockedElsewhere(lock.locked, layers)
  const facing = useFacing(place)
  if (sheetsOnly)
    return (
      <div className="places" data-only="sheets">
        <Sheets v={v} />
      </div>
    )
  return (
    <div ref={root} className={`places${props.call ? ' in-room' : ''}`} data-place={place} {...facing}>
      <Bar v={v} />
      <Behind v={v} />
      <Home v={v} />
      <p className="sr-only" aria-live="polite">
        {seen ?? ANNOUNCE[place]}
      </p>
      <Personal v={v} />
      <Work v={v} />
      <All v={v} />
      <Sheets v={v} />
    </div>
  )
}
