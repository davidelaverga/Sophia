// Home: what a person sees as they open the app (docs/plans/home-board.md). Not a room, and not a list of cards all alike:
// a few pieces on a quiet ground, each of its own kind, with what it is about in it. Who they are, what waits on them (and is
// answered here), their day, who is meeting right now, their projects, and their own space with Sophia. Her
// light is by what matters now, and the moment says what that is (moment.ts). The office is only where one meets: none of it is here.
import { Fragment, useCallback, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import { useMedia } from '../../app/useMedia.ts'
import { useNow } from '../../app/use-now.ts'
import { SophiaLight } from '../light/SophiaLight.tsx'
import { dayOf, type Day } from '../map/day.ts'
import { furnishNext } from '../map/set/Furnish.tsx'
import { seatOf } from '../map/set/seat.ts'
import { useShelved } from '../map/use-shelved.ts'
import type { Given, Waits } from './given.ts'
import { Meeting } from './Meeting.tsx'
import { columnsOf, meetsAs, ranked, type Piece, type Shape } from './moment.ts'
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
  /** What is written to Sophia so far: what it is about comes to the front. */
  typed: string
  /** Into a project's room. */
  onEnter: (projectId: string) => void
  /** To one of the person's tasks, where it is. */
  onTask: (projectId: string, taskId: string) => void
  onPersonal: () => void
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
  const shelved = useShelved(projects.length > 0 ? projects : NONE, identity)
  const day = useMemo(
    () =>
      dayOf(
        projects,
        shelved.flatMap((s) => s.islands),
        tokenSubject(identity.token),
        now,
      ),
    [projects, shelved, identity.token, now],
  )
  return { now, day, shelved }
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

/** One sees to the room as one wants it, and joins from there. */
function useEnter(onEnter: (projectId: string) => void) {
  return useCallback(
    (projectId: string, from: HTMLElement) => {
      furnishNext()
      goIn(from, seatOf(projectId), () => onEnter(projectId))
    },
    [onEnter],
  )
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
  /** As many lines as there is room for. */
  most: number
  onEnter: (projectId: string, from: HTMLElement) => void
  onAct: () => void
}

/** What comes first, and the rest under it. What of a meeting's own project waits is in it, to be settled before. */
function First({ given, projects, moment: { order, lead, choose, hold }, most, onEnter, onAct }: FirstProps) {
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
        {...{ given, lead, acts, most }}
        rest={order.filter((w) => w !== lead && !open.includes(w))}
        onChoose={choose}
      />
      <p className="sr-only" role="status">
        {meeting && `${meeting.words}, ${meeting.state?.words ?? ''}`}
      </p>
    </div>
  )
}

/** The day, without the meeting that comes first already. */
const restOf = (day: Day, lead: Waits | undefined): Day => (lead?.meets ? { ...day, meets: day.meets.slice(1) } : day)

export function HomeBoard({ given, identity, projects, typed, onEnter, onTask, onPersonal }: HomeBoardProps) {
  const board = useRef<HTMLDivElement>(null)
  const shape = useShape()
  const { now, day, shelved } = useDay(projects, identity)
  const moment = useMoment(given, day, now, typed)
  const { order, lead, topics } = moment
  const enter = useEnter(onEnter)
  const room = roomOf(projects)
  const live = liveOf(room, lead)
  const stands = [shape, lead?.id, order.length, given.receipts.length, live !== null].join(' ')
  useMoves(board, stands)
  useDepth(board)
  useAbout(board, topics, projects)
  const onAct = useFollows(board, lead?.id)
  const her = useHer(board, shape, stands)
  const pieces: Readonly<Record<Piece, ReactNode>> = {
    you: <You {...{ identity, now }} onOffice={room ? (from) => enter(room.projectId, from) : null} />,
    space: <Space {...{ identity, onPersonal }} />,
    waits: <First {...{ given, projects, moment, onAct }} most={LINES[shape]} onEnter={enter} />,
    today: <Today {...{ now, onTask }} day={restOf(day, lead)} onEnter={enter} />,
    notes: <Notes {...{ identity, onPersonal }} />,
    live: live && <Live project={live} onEnter={enter} />,
    projects: <Projects {...{ projects, shelved, now }} onEnter={enter} />,
  }
  return (
    <div ref={board} className="hb" data-shape={shape}>
      {columnsOf(shape, given.notice === null && order.length === 0).map((column) => (
        <div key={column.join()} className="hb-col" data-col={column[0]}>
          {column.map((piece) => (
            <Fragment key={piece}>{pieces[piece]}</Fragment>
          ))}
        </div>
      ))}
      <div ref={her} className="hb-her vn-light" aria-hidden>
        <SophiaLight mode="rest" target={null} attention={null} working={false} onPaper />
      </div>
    </div>
  )
}
