// Home: what a person sees as they open the app (docs/plans/home-board.md). Not a room, and not a list of cards all alike:
// a few pieces on a quiet ground, each of its own kind, with what it is about in it. Who they are, what waits on them (and is
// answered here), their day, who is meeting right now, their projects, and their own space with Sophia. Her
// light is by what matters now, and the moment says what that is (moment.ts). The office is only where one meets: none of it is here.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import { useMedia } from '../../app/useMedia.ts'
import { does, leftAt } from '../../app/passage.ts'
import { comesFor, type Came } from '../../app/came.ts'
import { useNow } from '../../app/use-now.ts'
import { SophiaLight } from '../light/SophiaLight.tsx'
import { herFromFace } from '../personal/face/from-home.ts'
import { dayOf, type Day, type Mine } from '../map/day.ts'
import { seatOf } from '../map/set/seat.ts'
import type { Shelved } from '../map/shelf.ts'
import { useShelved } from '../map/use-shelved.ts'
import { useSpaceGlance } from '../personal/usePersonal.ts'
import { useBriefs } from './briefs.ts'
import { changedSince, changedWords, linesOf, type Change } from './changed.ts'
import type { Given, Waits } from './given.ts'
import { lastOpen } from './last-open.ts'
import { useTasksIn } from './tasks-of.ts'
import { Calm } from './Calm.tsx'
import { Meeting } from './Meeting.tsx'
import { columnsOf, meetsAs, ranked, standing, type Has, type Piece, type Shape } from './moment.ts'
import { goIn, useDepth, useMoves } from './moves.ts'
import { Live, Projects } from './Rooms.tsx'
import { Notes, Space } from './Space.tsx'
import { Today } from './Today.tsx'
import { useAbout } from './use-about.ts'
import { useLead } from './use-lead.ts'
import { Waiting } from './Waiting.tsx'
import { You } from './You.tsx'
import './board.css'

export type { Given, Receipt, Waits } from './given.ts'

export interface HomeBoardProps {
  given: Given
  identity: Identity
  projects: readonly ProjectSummary[]
  /** Whether they were read: with none, there is nothing to say of them, nor of the day. */
  listed: Has
  /** This device has never had them here: until it is known they are thought to be beginning. */
  fresh: boolean
  /** What is written to Sophia so far: what it is about comes to the front. */
  typed: string
  /** Into a project's room; `joins`: into its call too. */
  onEnter: (projectId: string, joins: boolean) => void
  /** To one of the person's tasks, where it is. */
  onTask: (task: Mine) => void
  onPersonal: () => void
  /** To their own notes there. */
  onNotes: () => void
}

/** Where people are now, else where one meets next, else the first. */
function roomOf(projects: readonly ProjectSummary[]): ProjectSummary | undefined {
  const soonest = projects
    .filter((p) => p.nextSession)
    .toSorted((a, b) => (a.nextSession?.startsAt ?? '').localeCompare(b.nextSession?.startsAt ?? ''))[0]
  return projects.find((p) => (p.room?.people.length ?? 0) > 0) ?? soonest ?? projects[0]
}

const NONE: readonly never[] = []

function useDay(projects: readonly ProjectSummary[], identity: Identity) {
  const minute = useNow(30_000)
  const now = useMemo(() => new Date(minute), [minute])
  const all = projects.length > 0 ? projects : NONE
  const [shelved, given] = [useShelved(all, identity), useTasksIn(all, identity)]
  const day = useMemo(
    () =>
      dayOf(
        { projects, islands: shelved.flatMap((s) => s.islands), tasks: given.map(({ tasks }) => tasks) },
        tokenSubject(identity.token),
        now,
      ),
    [projects, shelved, given, identity.token, now],
  )
  const read = shelved.every((s) => s.read) && given.every((g) => g.read)
  return { now, day, shelved, given, read }
}

/** What changed in each project since they last had it open on this device; nothing is said of one they never had. */
function useChanged(
  { projects, identity }: Pick<HomeBoardProps, 'projects' | 'identity'>,
  { shelved, given }: Pick<ReturnType<typeof useDay>, 'shelved' | 'given'>,
): { changed: readonly (readonly Change[])[]; briefs: ReturnType<typeof useBriefs> } {
  const [last] = useState(() => lastOpen(accountOf(identity)))
  const briefs = useBriefs(projects.length > 0 ? projects : NONE, identity)
  const changed = useMemo(() => {
    const me = tokenSubject(identity.token)
    return projects.map(({ projectId }, i) => {
      const was = last[projectId]
      const records = { snapshot: shelved[i]?.snapshot, brief: briefs[i]?.is, tasks: given[i]?.tasks ?? NONE }
      return was === undefined ? NONE : changedSince(was, me, records)
    })
  }, [projects, shelved, given, briefs, last, identity.token])
  return { changed, briefs }
}

const parentOf = ({ offsetParent }: HTMLElement) => (offsetParent instanceof HTMLElement ? offsetParent : null)
/** Over the corner of it, and on the page all the same where that has little beside it. */
const AT: Readonly<Record<Shape, number>> = { wide: -16, half: -16, narrow: -9 }

/** Her light, beside the piece that is looked at: it goes from one to the next. */
function useHer(board: RefObject<HTMLElement | null>, shape: Shape, when: unknown) {
  const her = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const [el, light] = [board.current, her.current]
    if (!el || !light) return undefined
    // Where it will be, and not where it is on its way there.
    const go = () => {
      let [x, y] = [AT[shape], AT[shape]]
      for (let one = el.querySelector<HTMLElement>('.hb-lead'); one && one !== el; one = parentOf(one))
        [x, y] = [x + one.offsetLeft, y + one.offsetTop]
      light.style.translate = `${String(x)}px ${String(y)}px`
    }
    go()
    const sizes = new ResizeObserver(go)
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [board, shape, when])
  // Come back to from the person's own space, she comes from where she was there.
  useEffect(() => {
    if (her.current) herFromFace(her.current)
  }, [])
  // As Home goes she is where she was: whatever comes next has her from there.
  useLayoutEffect(() => {
    const light = her.current
    return () => {
      const { x, y, width } = light?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0 }
      if (width > 0) leftAt({ x: x + width / 2, y: y + width / 2, size: width })
    }
  }, [])
  return her
}

/** As many lines under the first as there is room for. */
const BEFORE = 2
const LINES: Readonly<Record<Shape, number>> = { wide: 5, half: 5, narrow: 3 }

function useShape(): Shape {
  const [narrow, half] = [useMedia('(max-width: 680px)'), useMedia('(max-width: 1100px)')]
  return narrow ? 'narrow' : half ? 'half' : 'wide'
}

/** What waits, in the order of the moment, and which of it is first. */
function useMoment(given: Given, day: Day, now: Date, typed: string) {
  const meets = day.today ? day.meets[0] : undefined
  const { notice, waits } = given
  const order = useMemo(() => (notice ? waits : ranked(waits, meetsAs(meets, now))), [notice, waits, meets, now])
  return { order, ...useLead(order, typed) }
}

/** What someone goes into a project for: what changed in it, when one meets there, or the call that is on. */
type For = 'changed' | 'meets' | 'joins'
function whyOf(why: For, project: ProjectSummary | undefined, changes: readonly Change[]): Came | null {
  if (!project || why === 'joins') return null
  const { projectId, nextSession } = project
  if (why === 'changed') return { projectId, lines: linesOf(changes) }
  return (
    nextSession && {
      projectId,
      lines: [],
      meets: { title: nextSession.title, from: nextSession.startsAt, to: nextSession.endsAt },
    }
  )
}

/** Into a room by its picture, and the room is told what for. */
function useEnter(
  { projects, onEnter, onTask }: Pick<HomeBoardProps, 'projects' | 'onEnter' | 'onTask'>,
  changed: readonly (readonly Change[])[],
) {
  // Whoever is here came for nothing yet.
  useEffect(() => comesFor(null), [])
  const into = (why: For) => (projectId: string, from: HTMLElement) => {
    const at = projects.findIndex((p) => p.projectId === projectId)
    comesFor(whyOf(why, projects[at], changed[at] ?? NONE))
    goIn(from, seatOf(projectId), () => onEnter(projectId, why === 'joins'))
  }
  const toTask = (task: Mine) => {
    comesFor(task.given ? { projectId: task.of, lines: [], todoId: task.id } : null)
    onTask(task)
  }
  return { into, toTask }
}

/** What was pressed is gone once another comes first: who pressed it, and not by hand, goes on from the one that came. */
function useFollows(board: RefObject<HTMLElement | null>, id: string | undefined) {
  const acted = useRef(false)
  useEffect(() => {
    if (acted.current) board.current?.querySelector<HTMLElement>('.hb-lead')?.focus({ preventScroll: true })
    acted.current = false
  }, [board, id])
  return () => {
    acted.current = true
  }
}

/** Where people are now; not said twice while going in there is what comes first. */
function liveOf(room: ProjectSummary | undefined, lead: Waits | undefined): ProjectSummary | null {
  if (!room || (room.room?.people.length ?? 0) === 0) return null
  return lead?.meets && lead.about === room.projectId ? null : room
}

interface FirstProps extends Pick<HomeBoardProps, 'given' | 'projects'> {
  moment: ReturnType<typeof useMoment>
  /** What there is with nothing waiting. */
  calm: ReactNode
  /** As many lines as there is room for. */
  most: number
  onEnter: (projectId: string, from: HTMLElement) => void
  onAct: () => void
}

/** What comes first, and the rest under it. What of a meeting's own project waits is in it, to be settled before. */
function First({ given, projects, moment: { order, lead, choose, hold }, calm, most, onEnter, onAct }: FirstProps) {
  const meeting = lead?.meets ? lead : null
  const open = meeting ? order.filter((w) => w !== lead && w.about === meeting.about).slice(0, BEFORE) : []
  const acts = meeting ? (
    <Meeting project={projects.find((p) => p.projectId === meeting.about)} {...{ open, onEnter }} onChoose={choose} />
  ) : (
    lead && given.acts(lead.id)
  )
  return (
    <div className="hb-waits" {...hold} onClickCapture={onAct}>
      <Waiting
        {...{ given, lead, acts, most, calm }}
        rest={order.filter((w) => w !== lead && !open.includes(w))}
        onChoose={choose}
      />
      <p className="sr-only" role="status">
        {meeting && `${meeting.words}, ${meeting.state?.words ?? ''}`}
      </p>
    </div>
  )
}

/** How long the tasks of every project are waited for: from then on the day is shown, and they come to it. */
const DAY_WAITS = 2400
function useLate(waits: boolean): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!waits) return undefined
    const timer = setTimeout(() => setLate(true), DAY_WAITS)
    return () => clearTimeout(timer)
  }, [waits])
  return late
}

const of = (known: boolean, is = true): Has => (known ? (is ? 'here' : 'none') : 'coming')

/** What there is of each piece so far. */
function useHas(
  { given, listed }: HomeBoardProps,
  space: ReturnType<typeof useSpaceGlance>,
  read: boolean,
  live: boolean,
  few: boolean,
): { has: Record<Piece, Has>; day: boolean } {
  const said = space.is?.turns.some((t) => t.author === 'person') === true
  const late = useLate(listed === 'here')
  const day = late || read
  const has: Record<Piece, Has> = {
    you: 'here',
    waits: of(given.coming !== 'first'),
    projects: listed,
    live: listed === 'here' && !live ? 'none' : listed,
    // The day it is today is known from the beginning, and what is on it goes under that.
    today: few ? (listed === 'coming' ? 'coming' : 'none') : 'here',
    // Where nothing was said there is nothing to go on from: one writes to her at the foot of the page.
    space: of(space.read, said),
    notes: of(space.read, (space.is?.notes.length ?? 0) > 0),
  }
  return { has, day: listed === 'here' && day }
}

/** Their only project, with nothing in it yet and nobody having said what it is for, once that is known. */
const emptyOf = (
  projects: readonly ProjectSummary[],
  [only, ...others]: readonly Shelved[],
  [brief]: ReturnType<typeof useBriefs>,
) =>
  only?.read && only.islands.length === 0 && others.length === 0 && brief?.is?.mission === null
    ? projects[0]
    : undefined

/** There is only them and what comes first: with nothing made yet, or while that is thought likely. */
const isFew = ({ listed, fresh, projects }: HomeBoardProps): boolean =>
  listed === 'here' ? projects.length === 0 : listed === 'coming' && fresh

/** The day, without the meeting that comes first already. */
const restOf = (day: Day, lead: Waits | undefined): Day => (lead?.meets ? { ...day, meets: day.meets.slice(1) } : day)

interface AtRestProps extends Pick<HomeBoardProps, 'given' | 'projects' | 'onTask'> {
  day: Day
  empty: ProjectSummary | undefined
  onEnter: (projectId: string, from: HTMLElement) => void
}
/** What comes first with nothing waiting. */
const AtRest = ({ given, ...rest }: AtRestProps) => {
  const { start, after = null, undo, begun, onAsk, writes } = given
  return <Calm {...rest} {...{ start, after, undo, begun, onAsk, writes }} />
}

export function HomeBoard(props: HomeBoardProps) {
  const { given, identity, projects, typed, onPersonal, onNotes } = props
  const board = useRef<HTMLDivElement>(null)
  const shape = useShape()
  const read = useDay(projects, identity)
  const { now, day, shelved } = read
  const { changed, briefs } = useChanged(props, read)
  const moment = useMoment(given, day, now, typed)
  const { order, lead, topics } = moment
  const { into, toTask } = useEnter(props, changed)
  const room = roomOf(projects)
  const live = liveOf(room, lead)
  const few = isFew(props)
  const space = useSpaceGlance(identity)
  const { has, day: known } = useHas(props, space, read.read, live !== null, few)
  const all = columnsOf(shape, given.notice === null && order.length === 0)
  const columns = standing(all, has)
  useMoves(board)
  useDepth(board)
  useAbout(board, topics, projects)
  const onAct = useFollows(board, lead?.id)
  const her = useHer(board, shape, [columns.join(), lead?.id, order.length].join(' '))
  const busy = given.coming !== null
  useEffect(() => does(busy ? 'think' : 'rest'), [busy])
  const meets = { onTask: toTask, onEnter: into('meets') }
  const calm = <AtRest {...{ given, day, projects, ...meets }} empty={emptyOf(projects, shelved, briefs)} />
  const pieces: Readonly<Record<Piece, ReactNode>> = {
    you: <You {...{ identity, now }} />,
    space: <Space space={space.is} account={accountOf(identity)} onPersonal={onPersonal} />,
    waits: <First {...{ given, projects, moment, onAct, calm }} most={LINES[shape]} onEnter={into('joins')} />,
    today: <Today {...{ identity, now, known, ...meets }} begun={given.begun} day={restOf(day, lead)} />,
    notes: <Notes space={space.is} onNotes={onNotes} />,
    live: live && <Live project={live} onEnter={into('joins')} />,
    projects: (
      <Projects
        {...{ projects, shelved, now }}
        changed={changed.map(changedWords)}
        live={live?.projectId ?? null}
        begun={given.begun}
        onEnter={into('changed')}
      />
    ),
  }
  return (
    <div ref={board} className="hb" data-shape={shape} data-few={few || undefined}>
      {columns.map((column, i) => (
        <div key={i} className="hb-col" data-col={all[i]?.[0]}>
          {column.map((piece) => (
            <Fragment key={piece}>{pieces[piece]}</Fragment>
          ))}
        </div>
      ))}
      <div ref={her} className="hb-her vn-light" data-busy={given.coming ?? undefined} aria-hidden>
        <SophiaLight mode={busy ? 'think' : 'rest'} target={null} attention={null} working={false} onPaper />
      </div>
    </div>
  )
}
