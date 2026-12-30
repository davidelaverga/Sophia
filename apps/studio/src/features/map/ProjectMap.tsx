// The project as a model of itself (docs/plans/project-map.md): each goal its work and what came of it, standing together
// as far as they are built. A press goes in and the model turns to face the reader, Esc or the path comes out, the
// wheel or a drag moves by hand; the field finds things where they stand, or asks Sophia, and her reading happens on the
// model, by her own light. A prototype behind the map flag (app/map.ts): the Studio's other views are as they were.
import type { Order } from '../../app/map.ts'
import { MAP_ASK } from '../../app/map-ask.ts'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { EmptyState } from '@sophia/ui'
import type { Snapshot } from '@sophia/contracts'
import { useFigures } from '../figure/kept.ts'
import { figureStudio } from '../figure/studio.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import { useCommands } from '../../app/useCommands.ts'
import { useMedia } from '../../app/useMedia.ts'
import type { ProjectRoom } from '../voice/useProjectRoom.ts'
import { SectionLedge } from '../voice/Ledge.tsx'
import { useRoomPresence } from '../voice/useRoomPresence.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { GoalActs, type Acting } from './acts.tsx'
import { arranged, bothSides, type Around } from './around.ts'
import { AroundSheet, type Lit } from './around-view.tsx'
import { hasAround, roomOf } from './aim.ts'
import type { Camera, View } from './camera.ts'
import type { Way } from './cross.ts'
import type { Found } from './find.ts'
import { AboveView } from './AboveView.tsx'
import { headOf, partsOf, type GoalNow } from './held-up.ts'
import { LandView, type Said } from './land-view.tsx'
import type { Change } from './map-changes.ts'
import { MapField } from './map-field.tsx'
import { useFollowFocus, useMapKeys } from './map-keys.ts'
import type { Chart, Land, Spot } from './map-layout.ts'
import { piecesOf, todosOf, type Piece, type Island } from './map-model.ts'
import { useTasksOf } from '../home/tasks-of.ts'
import { useForYouTold } from './use-for-you.ts'
import { MapSide } from './map-side.tsx'
import { Under, useKeptGo } from './make/Under.tsx'
import { Here } from './Here.tsx'
import type { AtTable } from './order.ts'
import { LEDGED } from './order-ledge.ts'
import { SHELVED } from './order-shelf.ts'
import { People } from './people.tsx'
import { asFigure, seatsOf, type Seated } from './people-view.ts'
import { useClear, useStraight } from './room-view.ts'
import { useIn } from './set/now-in.ts'
import { RoomPlaces } from './set/RoomPlaces.tsx'
import { ModeSwitch } from './set/ModeSwitch.tsx'
import { useWorld } from './world/world.ts'
import { MapTop, NAMES, type TasksRead } from './map-top.tsx'
import { lightTelling, overOf, underPages } from './scene/asked.ts'
import { rowsIn, type Rows } from './order-rows.ts'
import { lookBefore, ModelView, type Sight } from './scene/ModelView.tsx'
import { isPlace, topOf, type Now } from './scene/solids.ts'
import { useAsk } from './use-ask.ts'
import { isTaken } from './hers.ts'
import { useFront, useHers } from './use-hers.ts'
import type { NewOnes } from './use-all.ts'
import { saidOf as saidOfChange } from './of-all.ts'
import { useDigest, type Told } from './use-digest.ts'
import { useChanges } from './use-changes.ts'
import { atOf, useChart, useOrder, type At } from './use-chart.ts'
import { freeOf, useFlights, useSize, useView, type Size } from './use-flights.ts'
import { FACING } from './page.ts'
import { usePages, type Pages } from './use-page.ts'
import { hiddenOf } from './use-roll.ts'
import { useRound } from './use-round.ts'
import { useSeek } from './use-seek.ts'
import { placed } from './words.ts'
import { ALL, useWhere, type Where } from './use-where.ts'
import { useAbove } from './use-above.ts'
import { useTasksAfar } from './set/tasks-afar.ts'
import { newsSaid } from './set/afar-news.ts'
import { onMapFrom } from './set/lie.ts'
import { FROM_OVER } from './set/places-in.ts'
import { useProjectGo } from '../studio/project-go.tsx'
import { useWork, type Work as Read } from './use-work.ts'
import './map-tokens.css'
import './map.css'
// What gives way at the foot is there from the first time it is fitted, and not once the call's part comes (voice/Ledge.tsx).
import './call/call-now.css'

export interface ProjectMapProps {
  /** Which section of the project it is now: each is an order of the same pieces (arrange.ts). */
  order: Order
  /** Turns to the section's own page; absent on the map, whose list is its own. */
  onList?: (() => void) | undefined
  /** That page is over it (studio/FullView.tsx): this puts it away. */
  onUncover?: (() => void) | undefined
  /** A task is about to be gone to in Tasks, where its own page has all of it. */
  onTask: () => void
  /** Out of the project, to where all of them are. */
  onProjects: () => void
  /** Its room, for who is in it; and going there. */
  room: Pick<ProjectRoom, 'participants' | 'voiceLevel' | 'sophia'>
  onRoom: () => void
  /** The model can't be drawn here: only the map has a plan of it, and every other section its page. */
  onFlat: () => void
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  board: ReadBoard | undefined
  /** The board is on its way, or could not be read: the tasks on the map are missing, not none. */
  boardReading: boolean
  boardFailed: boolean
  retryBoard?: (() => void) | undefined
  /** Editors and admins ask Sophia and decide; viewers look. */
  canAct: boolean
  admin: boolean
  /** The question goes to the room's chat, to Sophia: where a research can't be begun from here (app/map-ask.ts). */
  onAskInRoom: (question: string) => void
  /** It is all of their projects that are seen, and none of them in particular (AllMap.tsx). */
  all?: OfAll | undefined
}

/** What there is of every project, for the same room to set out; whoever presses a piece goes to it in its own. */
export interface OfAll extends NewOnes {
  islands: readonly Island[]
  state: TasksRead['state']
  retry: () => void
  goesTo: (key: string) => boolean
  /** All that is new was seen. */
  onSeen: () => void
  /** The room can't be drawn here: they are a list. */
  flat: boolean
}

export function ProjectMap({ snapshot, ...rest }: ProjectMapProps) {
  useIn(rest.all ? undefined : rest.projectId, accountOf(rest.identity))
  // Until it is open that is said by her, in the middle, for every section (Opens.tsx).
  if (!snapshot) return null
  return <Stage snapshot={snapshot} {...rest} />
}

type StageProps = ProjectMapProps & { snapshot: Snapshot }

/** What she is at, or what a finished report rests on, with each page at its place on this stage. */
type Work = Omit<Read, 'pages'> & { pages: readonly Around[] }

function useArranged(read: Read, view: View): Work {
  const { pages, keeping } = read
  const { w, h } = roomOf(view)
  const half = read.sheet?.page && read.sheet.w / 2
  const around = useMemo(() => {
    const room = { w, h, ...(half && { half }) }
    // A page as wide as the window has them written on it.
    return half && !bothSides(room) ? [] : arranged(pages, room, keeping)
  }, [pages, w, h, half, keeping])
  return { ...read, pages: around }
}

/** What is around the piece that is open, and which of it is pointed at. */
function useAround(read: Read, view: View) {
  const work = useArranged(read, view)
  const [id, set] = useState<string | null>(null)
  const lit: Lit = { id, set }
  return { work, lit }
}

/** The model's canvas, told every look; or that it can't be drawn here. */
function useSight() {
  const sight = useRef<Sight>({ scene: null, last: null })
  const [flat, setFlat] = useState(false)
  const seen = useCallback((c: Camera, view: View) => {
    sight.current.last = { c, view }
    sight.current.scene?.look(c, view)
  }, [])
  const onFlat = useCallback(() => setFlat(true), [])
  return { sight, flat, seen, onFlat }
}

/** The goal and the piece looked at, or the goal pointed at, and the piece under the pointer, by name. */
const named = (at: At, pointed: Spot | null, over: Pick<Land, 'island'> | null) => ({
  land: (at.land ?? over)?.island.id ?? null,
  chosen: at.spot?.piece.key ?? null,
  pointed: pointed?.piece.key ?? null,
})

interface Asked extends ReturnType<typeof named> {
  kin: ReadonlySet<string> | undefined
  chart: Chart
  found: readonly { key: string }[] | null
  work: Work
  /** The one she tells of. */
  hers: string | null
}

const NONE: ReadonlySet<string> = new Set()

/** What is asked of the model now: a new answer only when one of its parts changes. */
function useNow({ chart, land, chosen, pointed, kin, found, work, hers }: Asked): Now {
  const { sheet, own, pages, phase } = work
  const making = work.light && sheet ? sheet.piece.key : null
  const opened = pages.length
  const { low, read } = useMemo(() => {
    const all = chart.lands.flatMap((l) => l.spots)
    const stay = phase === 'over' ? NONE : own
    // Set out to be read, a goal leaves what is around its report the whole of the floor.
    const around = chart.inside && !sheet?.page ? null : pages
    const under = new Set(sheet && pages.length > 0 ? underPages(sheet, around, all, stay) : NONE)
    const reads = hers === null ? own : new Set([...own, hers])
    return { low: under, read: new Set([...reads].filter((key) => !under.has(key))) }
  }, [chart, sheet, own, pages, phase, hers])
  return useMemo(
    () => ({
      land,
      chosen,
      pointed,
      kin: chosen === null && !found ? kin : undefined,
      found: found && new Set(found.map((f) => f.key)),
      read,
      making: making === null ? null : { key: making, opened },
      low,
    }),
    [land, chosen, pointed, kin, found, read, making, opened, low],
  )
}

/** What else is known, or being done, for the goal of what is pointed at, where its name is beside it and not its goal's. */
const useKin = (pointed: Spot | null, homes: ReadonlyMap<string, Island>): ReadonlySet<string> | undefined =>
  useMemo(() => {
    const home = pointed?.named === undefined ? undefined : homes.get(pointed.piece.key)
    return home && new Set(piecesOf(home).map((p) => p.key))
  }, [pointed, homes])

type Charted = Omit<ReturnType<typeof useChart>, 'spots'> & { spots: ReadonlyMap<string, Spot> }

interface Looking extends Charted, ReturnType<typeof useWhere> {
  order: Order
  stage: RefObject<HTMLElement | null>
  size: Size | null
  at: At
  /** What the field's words find; null while they find nothing in particular. */
  shown: readonly Found[] | null
  /** How many rows the field's words offer; null while nothing is typed. */
  rows: number | null
  /** Where one comes to who goes on going farther. */
  beyond: Way | null
  /** Someone sits at the table as their figure. */
  figures: boolean
  /** It is a list, and what goes under the window with it. */
  list: Rows | undefined
  roll: RefObject<HTMLDivElement | null>
}

/** A list has nothing around its rows, nor her light on them: what is beside them says it. */
const inList = (read: Read): Read => ({ ...read, sheet: null, pages: [], own: NONE, light: null, says: null })

/** From where: a page that is open from over it, what is set out to be read from before it, and all of it from its own. */
const isStraight = ({ look }: Chart) => look?.rolls ?? (look?.holds === true && look.lens !== undefined)
function poseOf({ land, spot }: At, chart: Chart) {
  const { look, inside } = chart
  // A list, and the board, are looked at from straight before them, whatever is open there.
  if (isStraight(chart)) return look?.pose
  if (spot?.page) return FACING
  if (!land || look?.holds) return look?.pose
  return spot && hasAround(spot) ? undefined : inside
}

/** All of it on the table, which is in the middle of the window; or the room from over it, wherever one is in that. */
const isRound = ({ lies, clear, above }: Chart, { land }: At) =>
  above !== undefined || (lies?.on === 'table' && !clear && land === null)

/** What is over the stage as this stands, and from where it is looked at (use-flights.ts). */
function overOn({ order, chart, at, figures, list }: Looking, flat: boolean) {
  const page = at.spot?.page === true
  return {
    panel: at.spot !== null && !page,
    page,
    // All of it stays where it is as one writes.
    rows: null,
    flat,
    // In the room they are on their seats, and with it open they aren't there: the foot of the window is free.
    figures: figures && !chart.lies && !chart.clear,
    list,
    pose: poseOf(at, chart),
    lens: chart.look?.lens,
    round: isRound(chart, at),
    deep: order === 'updates' || (order === 'goals' && chart.clear === true),
  }
}

/** How the map is looked at: what is at work or open on it, with what is around that, and the flights there. */
function useLooking(on: Looking, { snapshot, projectId, identity }: StageProps) {
  const { order, stage, size, chart, spots, records, where, go, at, rows, beyond, list, roll, shown: found } = on
  const model = useSight()
  const { flat, seen } = model
  const view = useView(size, overOn(on, flat))
  const before = useCallback(() => lookBefore(stage.current), [stage])
  const chosen = at.spot?.piece ?? null
  const follows = order === 'map' && !list && !chart.above
  const own = useWork({ snapshot, chart, chosen, records, projectId, identity, follows })
  const read = list ? inList(own) : own
  const flight = {
    order,
    stage,
    chart,
    spots,
    where,
    at,
    work: read,
    found,
    seeking: rows !== null,
    size,
    view,
    go,
    flat,
    seen,
    before,
    beyond,
    roll,
  }
  return { model, view, ...useAround(read, view), ...useFlights(flight) }
}

const PHONE = '(max-width: 719px)'
const FEW = 720
/** Beside the switch there isn’t the width even for how many are in the call. */
const SMALL = '(max-width: 379px)'

/** What changed, as Updates says it of each piece: what this device saw, and what the project says besides. */
const useChanged = (list: readonly Change[], told: ReadonlyMap<string, string>): ReadonlyMap<string, string> =>
  useMemo(() => new Map([...told, ...list.flatMap(saidOfChange)]), [list, told])

/** Who is in the call, by where each sits, for what they have to lie before them. */
const seatedAt = (seats: readonly Seated[]): readonly AtTable[] =>
  seats.flatMap((s) => (s.at && s.figure ? [{ id: s.figure, name: s.name, ...s.at, figure: asFigure(s) }] : []))

const NOTHING_NEW: ReadonlyMap<string, string> = new Map()
const NO_LINES: Told['lines'] = []

/** The pieces as this section sets them out, and what changed of them since they were last seen. */
interface Ordering {
  where: Where
  size: Size | null
  pages: Pages
  list: Rows | undefined
  seats: readonly Seated[]
}

/** Whether a section has the room round it: the map, once there is something of it to lie on the table. */
const hasRoom = (order: Order, goals: number) => order !== 'map' || goals > 0

/** The room is round it where there is one, office or clear (one-place-two-ways.md); and what is in it is set out straight where this
 * person has it clear. */
function useRoomy(order: Order, goals: number) {
  const world = useWorld()
  const straight = useStraight()
  const room = world !== 'none' && hasRoom(order, goals)
  return { room, clear: room && straight }
}

/** Beside something that is read, the goals have no more room than a hand gives them, and are set out as there. */
function useNarrow(order: Order, size: Size | null): boolean {
  const hand = useMedia(PHONE)
  return hand || (order === 'goals' && size !== null && size.w < FEW)
}

/** The pieces of the project, or of all of them. */
function useIslands({ order, snapshot, board, projectId, identity, all }: StageProps) {
  const { islands: own, records } = useChart(snapshot, board)
  const planned = all?.islands ?? own
  // Tasks has all there is to do, what people gave each other too; elsewhere it is by goals, and those are of none.
  const given = useTasksOf(projectId, identity, order === 'work' && !all)
  const islands = useMemo(() => {
    const todos = order === 'work' ? todosOf(given, tokenSubject(identity.token)) : null
    return todos ? [...planned, todos] : planned
  }, [planned, given, order, identity.token])
  useForYouTold(all ? null : projectId, identity, planned)
  return { planned, islands, records }
}

/** What is new of it, and up to where that was read. */
function useNews({ order, projectId, identity, snapshot, all }: StageProps, islands: readonly Island[]): NewOnes {
  // Map says how much of it is new, and Updates what.
  const shows = !all && (order === 'updates' || order === 'map')
  const told = useDigest({ projectId, identity, cursor: snapshot.cursor, islands, shows })
  const { sequence } = told
  const upTo = useMemo(() => (sequence === null ? [] : [{ projectId, sequence }]), [projectId, sequence])
  return all ?? { ...told, upTo }
}

function useOrdered(props: StageProps, { where, size, pages, list, seats: who }: Ordering) {
  const { order, projectId, identity, all } = props
  const { planned, islands, records } = useIslands(props)
  const tasks = tasksRead(props)
  const narrow = useNarrow(order, size)
  const [year] = useState(() => new Date().getFullYear())
  const open = order === 'map' ? { pages } : {}
  const seats = useMemo(() => seatedAt(who), [who])
  const mapped = useRoomy('map', planned.length)
  const plain = { narrow, changed: NOTHING_NEW, lines: NO_LINES, year }
  // All there is of the project: what changed is told by it, and what isn't on the table is found in it.
  const map = useOrder('map', planned, where, plain)
  const above = useAbove(planned, size, order === 'map' && tasks.state !== 'reading')
  const over = useOrder('map', planned, where, {
    ...plain,
    ...mapped,
    ...(!mapped.room && open),
    above,
    full: map.chart,
  })
  const changes = useChanges({
    chart: map.chart,
    projectId,
    account: accountOf(identity),
    tasks: tasks.state,
    // It is Updates that says what changed; here it changes in its place.
    free: false,
    shows: order === 'updates' && !all,
  })
  const told = useNews(props, islands)
  const changed = useChanged(changes.list, told.changed)
  const roomy = useRoomy(order, islands.length)
  const asked = { narrow, changed, lines: told.lines, year, pages, rows: list, ...roomy, seats }
  const other = useOrder(order, islands, where, asked)
  const isMap = order === 'map' && !list
  const { chart, spots } = isMap ? over : other
  const news = { count: changed.size + told.lines.length, upTo: told.upTo, read: told.read, changed }
  const found = isMap ? map : { chart, spots }
  return {
    islands,
    records,
    chart,
    spots,
    found,
    asked,
    tasks,
    changes: { ...changes, drawn: chart },
    news,
  }
}

/** A list keeps only what the words find, where they find something; the model shows it where it stands. */
function useKept(ordered: ReturnType<typeof useOrdered>, order: Order, where: Where, found: readonly Found[] | null) {
  const { islands, asked, chart, spots, changes, found: _found, ...rest } = ordered
  const listed = asked.rows !== undefined
  const keeps = useMemo(() => (listed && found ? new Set(found.map((f) => f.key)) : null), [listed, found])
  const kept = useOrder(order, islands, where, asked, keeps)
  return keeps
    ? { ...rest, islands, ...kept, changes: { ...changes, drawn: kept.chart } }
    : { ...rest, islands, chart, spots, changes }
}

/** Going to a place by a press: what was gone to takes the column, so the words that led to it are done. */
function usePress(
  pressed: RefObject<boolean>,
  { go, goesTo }: { go: (to: Where) => void; goesTo: (key: string) => boolean },
  forget: () => void,
) {
  const latest = useRef(forget)
  useEffect(() => {
    latest.current = forget
  })
  return useCallback(
    (to: Where) => {
      if (to.at === 'piece' && goesTo(to.key)) return
      pressed.current = true
      latest.current()
      go(to)
    },
    [go, goesTo, pressed],
  )
}

/** Out of a piece to its goal, where that is a place of its own; else to all of it. */
const outOf = ({ land, spot }: At): Where =>
  spot && land && (land.enters || !land.reads) ? { at: 'island', id: land.island.id } : ALL

/** Going on going farther steps out of what is open, and out of the project where nothing is. */
const beyondOf = (at: At, press: (to: Where) => void, onProjects: () => void): Way =>
  at.land ? { to: null, go: () => press(outOf(at)) } : { to: 'work', go: onProjects }

/** The stage's size, whether it is a list, who is at its foot, and what all that leaves of it to a page. */
function useFoot(stage: RefObject<HTMLElement | null>, props: StageProps) {
  const size = useSize(stage)
  const table = useTable(props)
  const listing = useList(size, props.onUncover !== undefined, props.all?.flat === true)
  const free = freeOf(size, table.figures, listing.list !== undefined)
  return { size, table, ...listing, pages: usePages(free) }
}

/** As a list, how much of the stage it has, and what goes under the window; kept from one section to the next. */
function useList(size: Size | null, covered: boolean, always: boolean) {
  const roll = useRef<HTMLDivElement>(null)
  const [listed, setListed] = useState(false)
  const width = size?.w
  // Under its own page it is the room, and a list again as that goes.
  const rows = (listed || always) && !covered
  const list = useMemo(() => (rows && width !== undefined ? rowsIn(width) : undefined), [rows, width])
  return { roll, list, listed, turn: () => setListed(!listed) }
}

/** The pieces as they are set out, and what the field's words find and leave of them. */
function useSought(props: StageProps, ordering: Ordering) {
  const { order, canAct } = props
  const ordered = useOrdered(props, ordering)
  const { shown, ...seeking } = useSeek(ordered.islands, ordered.found.chart, ordered.found.spots, canAct)
  const { tasks, changes, news, ...charted } = useKept(ordered, order, ordering.where, shown)
  // In a list what isn't found isn't there: nothing has to step back for it.
  return { charted, tasks, changes, news, shown, stands: ordering.list ? null : shown, ...seeking }
}

/** Where the person is on the map, what is with it, and how they move. */
function useStage(props: StageProps) {
  const { order, snapshot } = props
  const stage = useRef<HTMLElement>(null)
  const { where, go } = useWhere(order)
  const { size, table, pages, list, listed, roll, turn } = useFoot(stage, props)
  const sought = useSought(props, { where, size, pages, list, seats: table.seats })
  const { charted, tasks, changes, news, seek, setWords, pointed, goal, setPointed, shown, stands } = sought
  const { islands, chart } = charted
  const at = useMemo(() => atOf(where, chart), [where, chart])
  const rows = seek.words.trim() === '' ? null : seek.choices.length
  const kept = useKeptGo(props)
  const press = usePress(useFollowFocus(stage, where), { go, goesTo: props.all?.goesTo ?? kept }, () => {
    setPointed(null)
    setWords('')
  })
  const beyond = beyondOf(at, press, props.onProjects)
  const { strayed, whole, ...looked } = useLooking(
    { ...charted, order, stage, size, where, go, at, rows, shown, beyond, figures: table.figures, list, roll },
    props,
  )
  const { work } = looked
  const openPiece = useCallback((piece: Piece) => press({ at: 'piece', key: piece.key }), [press])
  const out = () => {
    if (changes.now) return changes.end()
    if (strayed) whole()
    else press(outOf(at))
    return undefined
  }
  // Esc is the map's only where there is somewhere to step out to.
  const leave = changes.now || strayed || at.land || at.spot ? out : null
  const [over, setOver] = useState<Land | null>(null)
  const homes = useMemo(() => new Map(islands.flatMap((i) => piecesOf(i).map((p) => [p.key, i]))), [islands])
  const { on, lit, hers } = useHers({ stage, chart, spots: charted.spots, homes }, { on: pointed, lit: over })
  const kin = useKin(on, homes)
  const now = useNow({ ...named(at, on, changes.now?.change.land ?? lit), chart, kin, found: stands, work, hers })
  const seen = { ...charted, ...looked, order, size, snapshot, homes, stage, where, at, now, pages, table }
  const field = { seek, seeking: rows !== null, pointed, goal, setPointed, setOver, setWords }
  return {
    ...seen,
    ...field,
    list,
    listed,
    roll,
    turn,
    tasks,
    changes,
    news,
    press,
    openPiece,
    out,
    leave,
    whole: strayed ? whole : null,
  }
}

type OnStage = ReturnType<typeof useStage>

/** How long all of it takes to come up the first time. */
const OPENS = 1500

/** While it opens its words wait for what they are written on; from one section to the next they go with it. */
function useOpening(): boolean {
  const [opening, setOpening] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setOpening(false), OPENS)
    return () => clearTimeout(timer)
  }, [])
  return opening
}

/** While it comes up the first time its words wait; and whether it is an office that is round it. */
function useWaits({ lies }: Chart) {
  const [opening, clear] = [useOpening(), useClear()]
  return { 'data-opening': opening || undefined, 'data-office': (lies && !clear) || undefined }
}
/** And whether it is on the table with whoever has what, or has the room open and clear. */
const layOf = ({ clear, lands, above }: Chart) => ({
  'data-above': above && (above.open ? 'near' : 'all'),
  'data-shelf': lands[0]?.island.id === SHELVED ? '' : undefined,
  'data-ledge': lands[0]?.island.id === LEDGED ? (lands[0].spots.length > 0 ? 'new' : '') : undefined,
  'data-last': lands[0]?.last,
  'data-clear': clear ? '' : undefined,
})

/** What its sheet (map.css) is told of how it stands. */
const stateOf = ({ at, where, model, seeking, now, work, list, chart }: OnStage) => ({
  'data-at': at.spot ? 'piece' : where.at,
  'data-flat': model.flat || undefined,
  'data-seeking': seeking || undefined,
  'data-finding': now.found ? '' : undefined,
  'data-working': work.light ? '' : undefined,
  'data-page': at.spot?.page,
  'data-rows': list && '',
  'data-table': chart.lies?.on === 'table' || undefined,
  'data-around': at.spot && work.pages.length > 0 ? '' : undefined,
})

/** Who is in the project's room: in the call as it has them, and out of it as the server lists them. */
function useTable({ room, projectId, identity, all }: ProjectMapProps) {
  const before = useRoomPresence(projectId, identity, room.participants.length === 0 && !all)
  const { participants } = room
  const account = accountOf(identity)
  const table = useMemo(() => seatsOf(participants, before, account), [participants, before, account])
  const made = useFigures()
  const who = useMemo(() => (before.known ? before.people.map((p) => p.name) : null), [before])
  return useMemo(() => {
    // A figure is taller than a light: what is on the floor leaves them that much more of the foot.
    const figures = made >= 0 && table.seats.some(asFigure)
    // Where none can be drawn everyone is their light.
    if (figures && !figureStudio())
      return { ...table, seats: table.seats.map((s) => ({ ...s, figure: null })), figures: false, who }
    return { ...table, figures, who }
  }, [table, made, who])
}

/** Where there is a room round it, whoever made a figure sits there; the rest of them are at the foot, by name. */
const isThere = (s: Seated) => s.at !== null && asFigure(s)
function Around3({ on: { table, chart }, room, onRoom }: ProjectMapProps & { on: OnStage }) {
  return (
    <People
      seats={chart.lies ? table.seats.filter(isThere) : table.seats}
      more={chart.lies ? 0 : table.more}
      {...{ onRoom }}
      round={chart.lies?.on}
      level={room.voiceLevel}
      sophia={room.sophia?.output === 'playing'}
    />
  )
}

const isFloor = (at: EventTarget) =>
  at instanceof Element && !at.closest('button, a, input, [data-own], .map-field, .map-top')

/** The room round it is the way to the other sections, while nothing of this one is open. */
const Places = (props: { stage: RefObject<HTMLElement | null>; on: OnStage; covered: boolean }) => {
  const { chart, at } = props.on
  const busy = props.covered || !chart.lies || at.land !== null || at.spot !== null
  return <RoomPlaces stage={props.stage} isRoom={onFloor} busy={busy} />
}

const onFloor = ({ target }: PointerEvent) => target !== null && isFloor(target)

function useFlat({ flat }: OnStage['model'], onFlat: () => void) {
  useEffect(() => {
    if (flat) onFlat()
  }, [flat, onFlat])
}

const actingOf = ({ projectId, identity, canAct, admin, board }: StageProps) => ({
  projectId,
  identity,
  canAct,
  admin,
  board,
})

/** What the room from over it says, once all it is told by is here. */
const answerOf = ({ chart, islands, tasks, news }: OnStage) =>
  chart.above && tasks.state === 'here'
    ? { says: headOf(partsOf(islands)), beyond: chart.above.beyond, news: newsSaid(news) }
    : null

/** What was asked of Sophia is gone to once it is on the map. */
function useAsked({ projectId, identity }: StageProps, { spots, openPiece }: OnStage) {
  const { asking, ask, arrived, taken } = useAsk({ projectId, identity, spots })
  useEffect(() => {
    if (!arrived) return
    taken()
    openPiece(arrived.piece)
  }, [arrived, taken, openPiece])
  return { asking, ask }
}

/** What of the project is in front of the person, for Sophia to speak of. */
function useInFront({ projectId, identity, snapshot, order, all }: StageProps, { islands, tasks, news }: OnStage) {
  const { read, changed } = news
  const fresh = useMemo(() => (read === 'here' ? new Set(changed.keys()) : null), [read, changed])
  const whole = tasks.state === 'here'
  useFront({ projectId, identity, title: snapshot.title, view: order, islands, fresh, whole }, !all)
}

/** The room round it: how it lies, from where all of it is seen, and what is on its board from there. */
function useInRoom(on: OnStage) {
  const { chart, at, islands, news } = on
  const above = chart.above?.open === null
  useRound(chart.lies, at.spot?.page === true, above)
  useTasksAfar(above, islands, news.changed)
  useShelved(on)
}

/** The floor around a page is the way back from it, as it is from a sheet; and the table around a pile that is open. */
const isLeft = ({ at, chart }: OnStage, target: EventTarget) =>
  (at.spot?.page === true || (chart.above !== undefined && chart.above.open !== null)) && isFloor(target)
/** Beside all of a section, which is over it, the room is the way back from that. */
function goesBack(on: OnStage, { onUncover }: StageProps, target: EventTarget): void {
  if (!onUncover) {
    if (isLeft(on, target)) on.out()
  } else if (isFloor(target)) onUncover()
}

/** The goal whose pile one has gone down to; with a task of it open, that has the column and its own way out. */
const nearOf = ({ at, chart }: OnStage): GoalNow | null => (at.spot ? null : (chart.above?.open?.goal ?? null))

/** How a question asked at its foot goes: a research begun from here, or said to her in the room's chat; nobody's who only looks. */
const asksBy = (
  { canAct, onAskInRoom }: StageProps,
  ask: (question: string, goalId: string | null) => Promise<void>,
) => (!canAct ? undefined : MAP_ASK ? ask : onAskInRoom)

/** All that is new of every project is seen at once. */
const seenBy = (changes: OnStage['changes'], all: OfAll | undefined) =>
  all ? { ...changes, seen: all.onSeen } : changes

function Stage(props: StageProps) {
  const on = useStage(props)
  const { stage, chart, at, work, press } = on
  const waits = useWaits(chart)
  useInRoom(on)
  useFlat(on.model, props.onFlat)
  useInFront(props, on)
  const { asking, ask } = useAsked(props, on)
  const acting = actingOf(props)
  const isPageOpen = at.spot?.page === true
  const covered = props.onUncover !== undefined
  // Under its own page Esc is that one's.
  const keys = useMapKeys(stage, chart, at, covered ? null : on.leave)
  // In a list its page goes with the rows.
  const rolls = chart.look?.rolls === true
  const side = <Side on={on} {...props} />
  return (
    <section
      ref={stage}
      className="map"
      // It has a foot from the first (voice/Ledge.tsx): said afterwards, all of the page would be worked out again for it.
      data-foot=""
      aria-label={`${NAMES[props.order]} of ${props.snapshot.title}`}
      data-order={props.order}
      {...layOf(chart)}
      {...waits}
      {...stateOf(on)}
      data-covered={covered ? '' : undefined}
      onKeyDown={keys}
      onClick={(e) => goesBack(on, props, e.target)}
    >
      <Model on={on} />
      <Roll on={on}>
        {chart.above ? <FromAbove {...props} on={on} /> : <Lands on={on} acting={acting} />}
        {rolls && isPageOpen && side}
      </Roll>
      <OnTheMap on={on} />
      <span className="sr-only" role="status">
        {heard(work) || told(on.changes)}
      </span>
      <MapTop
        {...{ at, press }}
        order={props.order}
        islands={on.islands}
        inFront={chart.above !== undefined}
        near={nearOf(on)}
        says={answerOf(on)}
        whole={on.whole}
        tasks={on.tasks}
        changes={seenBy(on.changes, props.all)}
        news={on.news}
        last={chart.lands[0]?.last === true}
        identity={props.identity}
      />
      <Made {...props} />
      <Foot {...props} {...{ on, asking }} onAsk={asksBy(props, ask)} />
      {!(rolls && isPageOpen) && side}
      <Around3 on={on} {...props} />
      <Places {...{ stage, on, covered }} />
    </section>
  )
}

/** What Sophia makes on the project's board, for whoever is elsewhere in it. */
const Made = ({ projectId, identity, all }: StageProps) => !all && <Under {...{ projectId, identity }} />

/** The goals that wait for this person, from the one after this on, as they lie on the table. */
function waitingAfter({ islands }: OnStage, here: string | null): readonly GoalNow[] {
  const all = partsOf(islands).now.filter((g) => g.pace === 'yours')
  const at = all.findIndex((g) => g.island.id === here)
  return [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))]
}

/** What is new and stands on the shelves: where they are from over the room, and how many. */
function shelfNews({ chart, islands, news }: OnStage) {
  const count = islands.flatMap((i) => i.results).filter((r) => r.kind === 'report' && news.changed.has(r.key)).length
  return chart.lies && count > 0 ? { count, at: onMapFrom(chart.lies.lie, FROM_OVER) } : null
}

/** The room as it is seen from over it, or one pile of its table from near. */
function FromAbove({ on, projectId, identity, board, onTask }: StageProps & { on: OnStage }) {
  const { chart, setOver, openPiece, press } = on
  const { above, lands } = chart
  if (!above) return null
  return (
    <AboveView
      {...{ above, lands, board }}
      shelf={shelfNews(on)}
      project={{ projectId, identity }}
      others={waitingAfter(on, above.open?.goal.island.id ?? null)}
      onOver={setOver}
      onOpen={openPiece}
      onEnter={(id) => press({ at: 'island', id })}
      onOut={() => press(ALL)}
      onReview={onTask}
    />
  )
}

/** A report isn't on the table: named by an address, or found, it is gone to where the shelves have it. */
function useShelved({ chart, where, islands }: OnStage) {
  const go = useProjectGo()
  const asked = chart.above && where.at === 'piece' ? where.key : null
  const key = islands.some((i) => i.results.some((r) => r.key === asked)) ? asked : null
  useEffect(() => {
    if (key !== null) go?.({ view: 'knowledge', key })
  }, [key, go])
}

const tasksRead = ({ boardReading, boardFailed, retryBoard, all }: ProjectMapProps): TasksRead => ({
  ofAll: all !== undefined,
  state: boardFailed ? 'failed' : boardReading ? 'reading' : 'here',
  retry: retryBoard,
})

function Model({ on }: { on: OnStage }) {
  const { spots, work, now, model, changes } = on
  const { sheet, pages, own, light, phase } = work
  const change = changes.now?.change
  const over = useMemo(() => {
    const asked = overOf({ sheet, pages, own, light, gathering: phase === 'gathering' }, spots, now)
    if (light || !change) return asked
    const at = change.spot ?? middleOf(change.land)
    return {
      ...asked,
      light: lightTelling(at, change.spot ? topOf(change.spot, now) : 0),
    }
  }, [sheet, pages, own, light, phase, spots, now, change])
  if (model.flat) return null
  return <ModelView sight={model.sight} onFlat={model.onFlat} chart={changes.drawn} {...{ now, over }} />
}

/** What a goal says in place of how far it is: what changed of it, as that is told, or the piece of it one points at. */
function saidOf({ changes, pointed, now, at }: OnStage, land: Land): Said | null {
  const told = changes.now?.shown ? changes.now.change : null
  if (told?.land.island.id === land.island.id)
    return { key: told.key, title: told.spot && told.title, says: told.says, mark: told.mark }
  // While something is looked for, what is pointed at is what the picked row is. What has its own name says it itself.
  if ((at.land && !now.found) || !pointed || pointed.named !== undefined || !land.spots.includes(pointed)) return null
  const { key, title, note, standing, kind } = pointed.piece
  return { key, title, says: note, mark: kind === 'task' ? standing : null }
}

/** Whether it is the goal one is in, with nothing of it open: a page has the window to itself. */
const isIn = ({ land: open, spot }: At, land: Land) => !spot && open?.island.id === land.island.id

/** A group that is laid out to be read is put back by another press on its name. */
const isOpen = (at: At, land: Land) => land.enters && land.reads && at.land?.island.id === land.island.id

/** What a section with nothing in it says: where what it holds will come from, as its list does. */
const EMPTY: Readonly<Record<Order, string>> = {
  map: 'Goals, and what Sophia makes for them, will be drawn here.',
  updates: 'Goals, and what Sophia makes for them, will be drawn here.',
  goals: 'No goals yet. They’ll come from your conversations with Sophia in the room.',
  work: 'No tasks yet. They start from a goal’s plan, and goals come from your conversations with Sophia.',
  knowledge: 'No reports here yet. Ask Sophia to research something, by voice or in the chat.',
}

/** What goes under the window: of a list, all of it, by the page's own scroll; the model has nothing to scroll. */
function Roll({ on, children }: { on: OnStage; children: ReactNode }) {
  const { roll, chart, size, view, list } = on
  const { from, to } = view.sight ?? { from: 0, to: 0 }
  const way = {
    ['--from' as string]: `${String(from)}px`,
    ['--to' as string]: `${String((size?.h ?? 0) - to)}px`,
    ['--wide-list' as string]: `${String(list?.wide ?? 0)}px`,
  }
  return (
    <div ref={roll} className="map-roll" data-rolls={list && ''} style={list && way}>
      <div className="map-roll-on">{children}</div>
      {list && <div style={{ height: hiddenOf(view, chart.box) }} aria-hidden />}
    </div>
  )
}

function Lands({ on, acting }: { on: OnStage; acting: Acting }) {
  const { chart, at, now, homes, press, openPiece, setPointed, setOver, changes } = on
  // What is read from afar is left as it is around the piece that is open.
  const here = at.land && !at.land.reads ? at.land.island.id : null
  // Until the tasks are here nobody can say there are none: the head says they are on their way (map-top.tsx).
  if (chart.lands.length === 0 && (on.order === 'work' || on.tasks.ofAll) && on.tasks.state !== 'here') return null
  if (chart.lands.length === 0) return <EmptyState className="map-note map-none">{EMPTY[on.order]}</EmptyState>
  return (
    <ul className="lands">
      {changes.drawn.lands.map((land, i) => (
        <LandView
          key={land.island.id}
          {...{ land, now }}
          order={i}
          on={here === land.island.id}
          opened={at.land?.island.id === land.island.id}
          aside={here !== null && here !== land.island.id}
          onEnter={() => press(isOpen(at, land) ? ALL : { at: 'island', id: land.island.id })}
          onOpen={openPiece}
          goalOf={({ piece }) => homes.get(piece.key)?.title ?? null}
          onPoint={setPointed}
          onOver={setOver}
          said={saidOf(on, land)}
          acts={isIn(at, land) && land.island.goal && <GoalActs goal={land.island.goal} {...acting} />}
          picked={on.goal === land.island}
        />
      ))}
    </ul>
  )
}

/** The foot of the section: how it looks, the room in the middle, and the field; one surface under all three. */
function Foot({
  on,
  order,
  onList,
  onUncover,
  asking,
  onAsk,
  all,
}: Pick<StageProps, 'order' | 'onList' | 'onUncover' | 'all'> & FieldProps) {
  const { table } = on
  const small = useMedia(SMALL)
  const inCall = table.seats.some((s) => s.voice !== null)
  return (
    <>
      <SectionLedge />
      <AsWhat {...{ on, order, onList, onUncover }} />
      {/* The room one would go to is a project's. */}
      {!all && <Here who={inCall || small ? null : table.who} />}
      <Field {...{ on, asking, onAsk, onUncover }} inAll={all !== undefined} />
    </>
  )
}

/**
 * The same pieces as a list or as they stand; and the section's own page, with all that can be done there: from a list, and from
 * a canvas with nothing on it, since not all there is is drawn (a research that failed isn't).
 */
function AsWhat({
  on,
  order,
  onList,
  onUncover,
}: { on: OnStage } & Pick<StageProps, 'order' | 'onList' | 'onUncover'>) {
  const { chart, list, islands, tasks } = on
  const bare = chart.lands.length === 0
  const turns = !bare || list !== undefined || islands.length > 0
  // Over it, its own page is put away by what it came out of.
  const page = onUncover ?? (list || (bare && tasks.state !== 'reading') ? onList : undefined)
  if (!turns && !page) return null
  return (
    <div className="map-as" data-own>
      {turns && <Turns {...{ on, order, onUncover }} />}
      {page && (
        <button type="button" className="map-as-all" aria-expanded={onUncover ? true : undefined} onClick={page}>
          Full view
        </button>
      )}
    </div>
  )
}

function Turns({
  on: { listed, turn, islands },
  order,
  onUncover,
}: { on: OnStage } & Pick<StageProps, 'order' | 'onUncover'>) {
  const world = useWorld()
  // Only where there is a room here to open, or to be in again.
  const room = hasRoom(order, islands.length) && world !== 'none'
  return (
    <>
      {room && <ModeSwitch />}
      <button
        type="button"
        className="pill"
        onClick={() => {
          onUncover?.()
          turn()
        }}
      >
        {listed ? 'As a map' : 'As a list'}
      </button>
    </>
  )
}

interface FieldProps {
  on: OnStage
  asking: ReturnType<typeof useAsk>['asking']
  onAsk: ((question: string, goalId: string | null) => unknown) | undefined
  onUncover?: (() => void) | undefined
}

/** The one field beside the map; a question asked inside a goal is about that goal. */
function Field({ on, asking, onAsk, onUncover, inAll }: FieldProps & { inAll: boolean }) {
  const field = useRef<HTMLInputElement>(null)
  const goal = on.at.land?.island.goal ?? null
  // All of a section has a search of its own, and the key is that one's while it is open.
  useCommands(
    [{ id: 'map-find', words: 'Find on the map', group: 'do', key: '/', run: () => field.current?.focus() }],
    onUncover === undefined,
  )
  // What is looked for is in the room: the page over it goes as one begins.
  useEffect(() => {
    const el = field.current
    if (!onUncover || !el) return undefined
    el.addEventListener('focus', onUncover)
    return () => el.removeEventListener('focus', onUncover)
  }, [onUncover])
  return (
    <MapField
      {...{ field, asking }}
      seek={on.seek}
      onOpen={(f) => on.press(f.piece ? { at: 'piece', key: f.key } : { at: 'island', id: f.island.id })}
      onAsk={
        onAsk ? (question) => (isTaken(question) ? on.setWords('') : void onAsk(question, goal?.id ?? null)) : undefined
      }
      inRoom={!MAP_ASK}
      inAll={inAll}
      about={goal?.title ?? null}
    />
  )
}

function Side({ on, projectId, identity, canAct, board, snapshot, order, onTask }: StageProps & { on: OnStage }) {
  const { at, work, records, press, out, lit, now, pages } = on
  if (!at.spot || !at.land) return null
  const { piece } = at.spot
  return (
    <MapSide
      {...{ projectId, identity, canAct, board, piece }}
      island={on.homes.get(piece.key) ?? at.land.island}
      inTasks={order === 'work'}
      onTask={onTask}
      sources={work.sources}
      readsAgain={work.readsAgain}
      task={work.phase === 'over' ? undefined : work.task}
      from={piece.kind === 'report' ? snapshot.work.find((t) => t.id === piece.taskId) : undefined}
      own={records.key}
      lit={lit}
      page={
        at.spot.page && {
          spot: at.spot,
          z: topOf(at.spot, now),
          flat: isPlace(at.spot, now),
          around: work.pages.length,
          pages,
        }
      }
      onOpen={(key) => press({ at: 'piece', key })}
      onClose={out}
    />
  )
}

/** What a screen reader hears of her work: that it began, and that the report is out. */
function heard(work: Pick<Work, 'task' | 'sheet' | 'phase'>): string {
  if (!work.task || !work.sheet) return ''
  return work.phase === 'reading' ? 'Sophia is researching' : `The report is ready: ${work.sheet.piece.title}`
}

/** And what she tells changed, as each happens. */
const told = ({ now }: OnStage['changes']): string => (now?.shown ? `${now.change.title}: ${now.change.says}` : '')

/** Sophia at work on the map, or what a finished report rests on: the pages, and her words. */
function OnTheMap({ on }: { on: OnStage }) {
  const { work, now, lit, press } = on
  const { sheet, pages, phase, says } = work
  if (!sheet) return null
  const z = topOf(sheet, now)
  return (
    <div className="map-work" data-phase={phase}>
      <AroundSheet
        spot={sheet}
        z={z}
        pages={pages}
        gathering={phase === 'gathering'}
        label={phase === 'over' ? 'What it cites' : 'What Sophia is reading'}
        lit={lit}
        onOpen={(key) => press({ at: 'piece', key })}
      />
      {says && (
        <p className="map-says" {...placed(sheet, z)}>
          <span key={says}>{says}</span>
        </p>
      )}
    </div>
  )
}

/** The middle of what stands on a goal: where her light is for all of it. */
const middleOf = ({ x, name, box }: Land) => ({ x, y: (box.top + name.y) / 2 })
