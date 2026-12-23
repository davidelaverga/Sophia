// The project's model on Home, under the cards (docs/plans/project-map.md): the one the map draws, seen from low as it
// stands at the back of a table. Each card is a piece of it held up: a lit plate is left in its place, the card comes up
// from there and goes back there (`origin`). The one a person looks at is joined to its place by a thread; opened, the
// goal it is about comes close under it. The model leans with the pointer, says what is under it, and a press opens the
// map there. For a screen reader and the keyboard there is one press, the way to the map: every card says its own
// sentence, and the map every name on it. Where it can't be drawn (no WebGL), Home stands without it.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import type { ProjectSummary, Snapshot } from '@sophia/contracts'
import { Icon } from '@sophia/ui'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { BoardView } from '../work/planning/board-view.ts'
import type { Camera, View } from './camera.ts'
import { changesOf, changesWords, recall } from './map-changes.ts'
import { BARE, LONGER, type Chart, type Land, type Spot } from './map-layout.ts'
import { lookBefore, ModelView, type Sight } from './scene/ModelView.tsx'
import { topOf, type Now } from './scene/solids.ts'
import {
  lyingOf,
  PHONE,
  pieceOf,
  stemOf,
  tableAim,
  tableView,
  underPoint,
  type Asking,
  type Lying,
  type Under,
} from './table.ts'
import { Goals, Name, useHover, type Over } from './table-name.tsx'
import { useGaze, type Look } from './use-camera.ts'
import { Day } from './Day.tsx'
import { Furnish } from './set/Furnish.tsx'
import { OWN } from './set/office.ts'
import { useHomeRoom, useStudy } from './use-home-room.ts'
import { useTurns } from './use-turns.ts'
import { chartFrom, useProjectReads } from './use-project.ts'
import { useIn } from './set/now-in.ts'
import { hashOf } from './use-where.ts'
import { useLampOf } from './world/lamp.ts'
import { POSES, TALL } from './world/poses.ts'
import { useWire, type Seat } from './use-wire.ts'
import './map-tokens.css'
import './home-table.css'

interface Looked {
  front: readonly Asking[]
  looked: string | null
  pointed: boolean
  /** Its larger view is open. */
  open: boolean
  /** It stands in words over the model, and the others are tags on their pieces (next/home/use-stand.ts). */
  stands: boolean
  /** The card under the pointer. */
  over: string | null
}

export interface HomeTableProps {
  identity: Identity
  projectId: string
  /** The cards in front, and the one that is looked at. */
  looked: Looked
  /** Given where each card's piece is on the screen, once the model is drawn. */
  origin: RefObject<((card: string) => Lying | null) | null>
  /** Called with every look of the camera: what is fixed to the model goes with it. */
  moved: RefObject<(() => void) | null>
  /** The piece of a card was pressed. */
  onPick: (card: string) => void
  /** Where the way to the map stands, in the dock. */
  door: HTMLElement | null
  /** Opens the map, at a place of it when one is named. */
  onOpen: (hash: string) => void
  /** To where all the projects are, this one among them. */
  onProjects: () => void
  /** The person's projects, for their day; and into the room of one. */
  projects: readonly ProjectSummary[]
  onEnter: (projectId: string) => void
}

const SEE_MAP = 'See the whole map'
/** Where Home keeps her light: beside what she says of the day. */
const HER_PLACE = '.vh-say .vn-light'
/** The project as its own screen reads it; what a card is about is read again when one came or left. */
function useProject(projectId: string, identity: Identity, asked: string) {
  const { again, ...read } = useProjectReads(projectId, identity)
  const seen = useRef(asked)
  useEffect(() => {
    if (seen.current === asked) return
    seen.current = asked
    void again()
  }, [asked, again])
  return read
}

export function HomeTable(props: HomeTableProps) {
  useIn(props.projectId)
  const { snapshot, board, boardAt } = useProject(
    props.projectId,
    props.identity,
    props.looked.front.map((card) => card.id).join(' '),
  )
  // The room is kept while it is read: what stands over it doesn't move when the model comes.
  if (!snapshot || !board) return <BareTable onProjects={props.onProjects} />
  return <Table {...props} {...{ snapshot, board, boardAt }} />
}

type TableProps = HomeTableProps & { snapshot: Snapshot; board: BoardView; boardAt: number }

/** The window, and the room the page leaves for the table in it: read again whenever either may have moved. */
function useRoom(
  stage: RefObject<HTMLElement | null>,
  room: RefObject<HTMLElement | null>,
  open: boolean,
  moved: () => void,
) {
  const [view, setView] = useState<View | null>(null)
  useLayoutEffect(() => {
    const [el, own] = [stage.current, room.current]
    if (!el || !own) return undefined
    const dock = own.closest('.vh-page')?.querySelector('.vh-footer')
    const read = () => {
      const [all, is] = [el.getBoundingClientRect(), own.getBoundingClientRect()]
      // Where the page goes on under the dock, the table ends where the dock begins.
      const bottom = Math.min(is.bottom, dock?.getBoundingClientRect().top ?? is.bottom)
      // A card that is open stands lower than the others did: the table begins under it.
      const card = open ? own.closest('.vh-page')?.querySelector<HTMLElement>('[data-focus]') : null
      const top = card ? Math.max(is.top - all.top, card.offsetTop + card.offsetHeight) : is.top - all.top
      const next = tableView(all.width, all.height, { top, bottom: bottom - all.top })
      setView((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
      moved()
    }
    read()
    const sizes = new ResizeObserver(read)
    for (const it of [el, own, own.parentElement]) if (it) sizes.observe(it)
    window.addEventListener('scroll', read, { passive: true })
    return () => {
      sizes.disconnect()
      window.removeEventListener('scroll', read)
    }
  }, [stage, room, open, moved])
  return view
}

/** How long the model takes to come up to its place as Home opens. */
const OPENS = 950
/** How long after another card is looked at the table may still be given another room by it. */
const FLIES = 1200

/** Looks at the table as it stands; on a phone, or under an open card, at the goal that card is about. */
function useTableLook(
  stage: RefObject<HTMLElement | null>,
  chart: Chart,
  view: View | null,
  { spot, open, others }: { spot: Spot | null; open: boolean; others: readonly Land[] | null },
  { seen, onProjects, room }: { seen: See; onProjects: () => void; room: Look | null },
) {
  const page = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    page.current = stage.current?.closest<HTMLElement>('[data-next]') ?? null
  }, [stage])
  const before = useCallback(() => lookBefore(stage.current), [stage])
  const gaze = useGaze(stage, page, { view: view ?? NO_VIEW, seen, before })
  const land = (spot && chart.lands.find((l) => l.spots.includes(spot))) ?? null
  const near = land !== null && (open || others !== null || (view?.w ?? 0) <= PHONE)
  const words = useMemo(() => (spot && others ? { at: spot, others } : null), [spot, others])
  // With nothing on it there is only the room to look at.
  const some = chart.lands.length > 0
  const aim = useMemo(
    () => room?.c ?? (view && some ? tableAim(chart, view, near ? land : null, { open, words }) : null),
    [room, some, chart, view, near, land, open, words],
  )
  // Home is the farthest one sees it from: from here one only comes nearer. What is open is not left by a turn.
  const ways = useMemo(
    () => (open ? null : { way: (farther: boolean) => (farther ? null : { to: 'work' as const, go: onProjects }) }),
    [open, onProjects],
  )
  useTurns(ways, gaze, aim)
  const last = useRef<{ on: string; since: number } | null>(null)
  useEffect(() => {
    if (!view || !aim) return
    const was = last.current
    const on = room ? `${spot?.piece.key ?? ''}:${String(open)}` : near ? `${land.island.id}:${String(open)}` : ''
    const now = performance.now()
    last.current = { on, since: was?.on === on ? was.since : now }
    if (!was) {
      gaze.open(aim, OPENS)
      return
    }
    // The page moved: the table goes with it, at once. Another card: it is flown to.
    gaze.to(aim, now - last.current.since < FLIES ? undefined : 0)
  }, [gaze, view, aim, land, near, open, room, spot])
  return gaze
}

type See = (c: Camera, view: View) => void
const NO_VIEW: View = { w: 1, h: 1, clear: { left: 0, top: 0, right: 0, bottom: 0 }, pose: POSES.home }

const NONE: ReadonlySet<string> = new Set()
/** Nothing crosses the model and her light is beside her words: only what stands on it is drawn. */
const STILL = { arcs: [], light: null, busy: false, named: false }

/**
 * What is asked of the model: the pieces that are held up leave their plates; the rest steps back for the one looked at.
 * Where that one stands in words, none leaves its plate: what waits is lit where it is, and the rest steps back for it.
 */
function useAsked(waits: ReadonlySet<string>, spot: Spot | null, looked: Looked, on: string | null): Now {
  const key = spot?.piece.key ?? null
  const { pointed, stands } = looked
  return useMemo(
    () => ({
      land: null,
      chosen: pointed || stands ? key : null,
      pointed: on,
      found: null,
      read: stands ? waits : key === null || !pointed ? NONE : new Set([key]),
      making: null,
      low: NONE,
      up: stands ? NONE : waits,
      tall: TALL,
      // Here nobody begins a goal: with none of them the table is only a table.
      bare: true,
    }),
    [waits, key, on, pointed, stands],
  )
}

/** The project as the map lays it, from the same records. */
function useModel({ snapshot, board, boardAt, identity: { token } }: TableProps): Chart {
  return useMemo(() => chartFrom({ snapshot, board, boardAt }, token, LONGER), [snapshot, board, boardAt, token])
}

const NARROW = `(max-width: ${String(PHONE)}px)`
const onNarrow = (tell: () => void) => {
  const narrow = window.matchMedia(NARROW)
  narrow.addEventListener('change', tell)
  return () => narrow.removeEventListener('change', tell)
}
const isNarrow = () => window.matchMedia(NARROW).matches

/** A phone has the goal the words are about, alone: the others go into the floor, and come up when the words are theirs. */
function useStanding(all: Chart, asks: Asks | null): Chart {
  const narrow = useSyncExternalStore(onNarrow, isNarrow, () => false)
  const spot = asks?.spot
  return useMemo(() => {
    const land = narrow && spot ? all.lands.find((l) => l.spots.includes(spot)) : undefined
    return land ? { ...all, lands: [land] } : all
  }, [all, narrow, spot])
}

/** What the pointer is over, on the table as it was last drawn. */
function useUnder(refs: Refs, chart: Chart, press: (u: Under) => void) {
  const { stage, room, sight, drawn } = refs
  const find = (px: { x: number; y: number }): Over | null => {
    const [look, box] = [sight.current.last, stage.current?.getBoundingClientRect()]
    if (!look || !box || !drawn.current) return null
    const now = drawn.current
    const on = underPoint(look.c, look.view, { x: px.x - box.left, y: px.y - box.top }, chart, now)
    return on && { ...on, stem: stemOf(look.c, look.view, on, now) }
  }
  return useHover(room, find, press)
}

interface Refs {
  stage: RefObject<HTMLDivElement | null>
  room: RefObject<HTMLDivElement | null>
  svg: RefObject<SVGSVGElement | null>
  /** What the thread says of where it goes. */
  says: RefObject<HTMLParagraphElement | null>
  sight: RefObject<Sight>
  /** What was asked of the model when it was last drawn. */
  drawn: RefObject<Now | null>
}

function useRefs(): Refs {
  const stage = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const says = useRef<HTMLParagraphElement>(null)
  const sight = useRef<Sight>({ scene: null, last: null })
  const drawn = useRef<Now>(null)
  return { stage, room, svg, says, sight, drawn }
}

/** The table drawn for this look of the camera, and the thread with it. */
function useTable(
  refs: Refs,
  chart: Chart,
  asks: Asks | null,
  asked: Now,
  { looked: { open, pointed, stands }, moved, onProjects }: Pick<TableProps, 'looked' | 'moved' | 'onProjects'>,
) {
  const { stage, room, svg, says, sight, drawn } = refs
  useEffect(() => {
    drawn.current = asked
  })
  const [card, spot] = [asks?.card, asks?.spot ?? null]
  const top = spot ? topOf(spot, asked) : 0
  const seat = useMemo<Seat | null>(
    () => (spot && card !== undefined ? { card, x: spot.x, y: spot.y, z: top } : null),
    [spot, card, top],
  )
  const { look, follow } = useWire(stage, svg, says, seat)
  // What it says appears when a person looks at the card: it is put in its place at once.
  useLayoutEffect(follow, [follow, pointed])
  const own = useRoom(stage, room, open, follow)
  // In the room it is seen from one's place at the table (use-home-room.ts).
  const { look: inRoom, sways } = useHomeRoom(stage, own, open)
  const view = inRoom?.view ?? own
  const seen = useCallback<See>(
    (c, v) => {
      sight.current.last = { c, view: v }
      sight.current.scene?.look(c, v)
      sways(c, v)
      look(c, v)
      if (inRoom) follow()
      moved.current?.()
    },
    [look, sight, moved, sways, inRoom, follow],
  )
  const others = useMemo(
    () => (stands ? chart.lands.filter((l) => l.spots.some((s) => asked.read.has(s.piece.key))) : null),
    [stands, chart, asked.read],
  )
  useTableLook(stage, chart, view, { spot, open, others }, { seen, onProjects, room: inRoom })
  return inRoom !== null
}

/** The card looked at and its piece, where it has one here. */
interface Asks {
  card: string
  spot: Spot
}

function asksOf({ front, looked }: Looked, projectId: string, chart: Chart): Asks | null {
  const card = front.find((c) => c.id === looked)
  const spot = pieceOf(card, projectId, chart)
  return card && spot ? { card: card.id, spot } : null
}

/** The pieces of the cards in front, the same set while they are the same. */
function useWaits({ front }: Looked, projectId: string, chart: Chart): ReadonlySet<string> {
  const keys = front.flatMap((card) => pieceOf(card, projectId, chart)?.piece.key ?? [])
  const all = keys.join(' ')
  return useMemo(() => new Set(all === '' ? [] : all.split(' ')), [all])
}

/** Tells the cards where their pieces are, on the table as it was last drawn. */
function useOrigin({ origin, looked, projectId }: TableProps, refs: Refs, chart: Chart) {
  const { stage, sight, drawn } = refs
  const { front } = looked
  useEffect(() => {
    origin.current = (id) => {
      const spot = pieceOf(
        front.find((c) => c.id === id),
        projectId,
        chart,
      )
      const [look, box] = [sight.current.last, stage.current?.getBoundingClientRect()]
      if (!spot || !look || !box || !drawn.current) return null
      const lies = lyingOf(look.c, look.view, spot, drawn.current)
      return { ...lies, x: lies.x + box.left, y: lies.y + box.top }
    }
    return () => {
      origin.current = null
    }
  }, [origin, front, projectId, chart, stage, sight, drawn])
}

/** What the pointer is over, what a press there does, and the piece that answers it: under the pointer, or by its tag. */
function usePointer({ projectId, looked, onOpen, onPick }: TableProps, refs: Refs, chart: Chart) {
  const pieceAt = (id: string | null) =>
    pieceOf(
      looked.front.find((c) => c.id === id),
      projectId,
      chart,
    )?.piece.key ?? null
  // A piece that waits is the thing itself: a press on it brings its words. Any other opens the map there.
  const press = ({ land, spot }: Under) => {
    const card = looked.stands && spot && looked.front.find((c) => pieceAt(c.id) === spot.piece.key)
    if (card) onPick(card.id)
    else onOpen(hashOf(spot ? { at: 'piece', key: spot.piece.key } : { at: 'island', id: land.island.id }))
  }
  const under = useUnder(refs, chart, press)
  return { under, on: under?.spot?.piece.key ?? pieceAt(looked.stands ? looked.over : null) }
}

const isDrawn = (flat: boolean, chart: Chart, inRoom: boolean) => !flat && (chart.lands.length > 0 || inRoom)

function Table(props: TableProps) {
  const { projectId, identity, looked, door, onOpen } = props
  const refs = useRefs()
  const [flat, setFlat] = useState(false)
  const onFlat = useCallback(() => setFlat(true), [])
  const project = useModel(props)
  // In the study the project isn't on the desk: it is through the door.
  const study = useStudy()
  const all = study ? BARE : project
  const asks = asksOf(looked, projectId, all)
  const chart = useStanding(all, asks)
  const { under, on } = usePointer(props, refs, chart)
  const asked = useAsked(useWaits(looked, projectId, all), asks?.spot ?? null, looked, on)
  const inRoom = useTable(refs, chart, asks, asked, props)
  useLampOf(HER_PLACE)
  useOrigin(props, refs, chart)
  const changed = useChanged(project, accountOf(identity), projectId)
  const drawn = isDrawn(flat, chart, inRoom)
  return (
    <>
      <div ref={refs.stage} className="vt" data-stands={looked.stands || undefined} aria-hidden>
        {drawn && (
          <>
            <ModelView sight={refs.sight} chart={chart} now={asked} over={STILL} onFlat={onFlat} />
            <Goals chart={chart} lit={litOf(chart, looked, asks, under)} />
            <Words {...{ refs, chart, asks, under }} told={toldOf(looked)} />
          </>
        )}
      </div>
      <div ref={refs.room} className="vh-under" data-on={(drawn && under !== null) || undefined} />
      {inRoom && <Study {...props} chart={project} />}
      {door && !study && createPortal(<Door changed={changed} onPress={() => onOpen('')} />, door)}
    </>
  )
}

/** What the study has besides what waits: the day on its wall, and what it is furnished from. */
const Study = ({ identity, chart, projects, onEnter }: TableProps & { chart: Chart }) => (
  <>
    <Day {...{ identity, chart, projects, onEnter }} />
    <Furnish room={OWN} />
  </>
)

const NOBODY: Looked = { front: [], looked: null, pointed: false, open: false, stands: false, over: null }

/** Home's place in the room with nothing on the table: while the project is read, and where what needs one can't be. */
export function BareTable({ onProjects }: Pick<HomeTableProps, 'onProjects'>) {
  const refs = useRefs()
  const moved = useRef<(() => void) | null>(null)
  const asked = useAsked(NONE, null, NOBODY, null)
  const inRoom = useTable(refs, BARE, null, asked, { looked: NOBODY, moved, onProjects })
  useLampOf(HER_PLACE)
  return (
    <>
      <div ref={refs.stage} className="vt" aria-hidden>
        {inRoom && <ModelView sight={refs.sight} chart={BARE} now={asked} over={STILL} onFlat={() => undefined} />}
      </div>
      <div ref={refs.room} className="vh-under" />
    </>
  )
}

/** The goal whose name is lit: the one under the pointer, else that of what stands in words. */
function litOf({ lands }: Chart, { stands }: Looked, asks: Asks | null, under: Under | null): string | null {
  const land = under?.land ?? (stands && asks ? lands.find((l) => l.spots.includes(asks.spot)) : null)
  return land?.island.id ?? null
}

/** Whether the thread says where it goes: what stands in words has said it. */
const toldOf = ({ stands, pointed }: Looked) => !stands && (pointed || window.innerWidth <= PHONE)

interface WordsProps {
  refs: Refs
  chart: Chart
  asks: Asks | null
  under: Over | null
  /** Someone looks at the card: its thread says where it goes. Until then the first one's only hangs there. */
  told: boolean
}

/** The card's thread, and the name of what is under the pointer: one of the two speaks at a time. */
function Words({ refs, chart, asks, under, told }: WordsProps) {
  return (
    <>
      {asks && <Wire key={asks.card} {...{ refs, chart, told }} spot={asks.spot} hushed={under !== null} />}
      {under && <Name key={under.spot?.piece.key ?? under.land.island.id} {...under} />}
    </>
  )
}

interface WireProps {
  refs: Refs
  chart: Chart
  spot: Spot
  /** Whether it says where it goes, and whether something else on the table is saying its name. */
  told: boolean
  hushed: boolean
}

/** A thread, given its way by use-wire.ts, and where it goes in words: the piece and its goal. */
function Wire({ refs, chart, spot, told, hushed }: WireProps) {
  const goal = chart.lands.find((l) => l.spots.includes(spot))?.island.title
  return (
    <>
      <svg ref={refs.svg} className="vt-wire" data-yours={spot.piece.standing === 'yours' || undefined}>
        <path className="vt-wire-under" />
        <path className="vt-wire-over" pathLength={1} />
        <circle className="vt-wire-from" r="4" />
        <circle className="vt-wire-to" r="4.5" />
      </svg>
      {told && (
        <p ref={refs.says} className="vt-says" data-hushed={hushed || undefined}>
          <strong>{spot.piece.title}</strong>
          <span>{goal}</span>
        </p>
      )}
    </>
  )
}

/** How much changed on the map since this person last had it in front of them: it is told there. */
function useChanged(chart: Chart, account: string, projectId: string): number {
  const [before] = useState(() => recall(account, projectId))
  return useMemo(() => (before ? changesOf(before, chart).length : 0), [before, chart])
}

/** The way to the map, and what is new on it. */
function Door({ changed, onPress }: { changed: number; onPress: () => void }) {
  return (
    <button type="button" className="vt-door" onClick={onPress}>
      {changed > 0 && <span className="vt-changed">{changesWords(changed)}</span>}
      <span className="vn-pill vt-see">
        {SEE_MAP}
        <Icon name="forward" size={14} />
      </span>
    </button>
  )
}
