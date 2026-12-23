// Home: what a person sees as they open the app (docs/plans/home-board.md). Not a room, and not a list of cards all alike:
// a few pieces on a quiet ground, each of its own kind, with what it is about in it. Who they are, what waits on them (and is
// answered here), their day, who is meeting right now, their projects, and their own space with Sophia. Her
// light is by what matters now, and goes where the person looks. The office is only where one meets: none of it is here.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { tokenSubject } from '../../app/auth-callback.ts'
import { useNow } from '../../app/use-now.ts'
import { SophiaLight } from '../light/SophiaLight.tsx'
import { dayOf } from '../map/day.ts'
import { furnishNext } from '../map/set/Furnish.tsx'
import { seatOf } from '../map/set/seat.ts'
import { useShelved } from '../map/use-shelved.ts'
import type { Given } from './given.ts'
import { goIn, useDepth, useMoves } from './moves.ts'
import { Live, Projects } from './Rooms.tsx'
import { Notes, Space } from './Space.tsx'
import { Today } from './Today.tsx'
import { Waiting } from './Waiting.tsx'
import { You } from './You.tsx'
import './board.css'

export type { Given, Receipt, Waits } from './given.ts'

export interface HomeBoardProps {
  given: Given
  identity: Identity
  projects: readonly ProjectSummary[]
  /** Into a project's room. */
  onEnter: (projectId: string) => void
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
/** Over the corner of it. */
const AT = -16

/** Her light, beside the piece that is looked at: it goes from one to the next. */
function useHer(board: RefObject<HTMLElement | null>, when: unknown) {
  const her = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const [el, light] = [board.current, her.current]
    if (!el || !light) return undefined
    // Where it will be, and not where it is on its way there.
    const go = () => {
      let [x, y] = [AT, AT]
      for (let one = el.querySelector<HTMLElement>('.hb-lead'); one && one !== el; one = parentOf(one))
        [x, y] = [x + one.offsetLeft, y + one.offsetTop]
      light.style.translate = `${String(x)}px ${String(y)}px`
    }
    go()
    const sizes = new ResizeObserver(go)
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [board, when])
  return her
}

export function HomeBoard({ given, identity, projects, onEnter, onPersonal }: HomeBoardProps) {
  const board = useRef<HTMLDivElement>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const { now, day, shelved } = useDay(projects, identity)
  const lead = given.waits.find((w) => w.id === chosen) ?? given.waits[0]
  const shape = `${lead?.id ?? ''} ${String(given.waits.length)} ${String(given.receipts.length)}`
  useMoves(board, shape)
  useDepth(board)
  const her = useHer(board, shape)
  const room = roomOf(projects)
  const enter = useCallback(
    (projectId: string, from: HTMLElement) => {
      // One sees to the room as one wants it, and joins from there.
      furnishNext()
      goIn(from, seatOf(projectId), () => onEnter(projectId))
    },
    [onEnter],
  )
  const furnish = (from: HTMLElement) => {
    if (room) enter(room.projectId, from)
  }
  return (
    <div ref={board} className="hb" data-evening={now.getHours() >= 19 || now.getHours() < 6 || undefined}>
      <div className="hb-col" data-col="you">
        <You {...{ identity, now }} onOffice={room ? furnish : null} />
        <Space {...{ identity, onPersonal }} />
      </div>
      <div className="hb-col" data-col="waits">
        <Waiting {...{ given, lead }} onChoose={setChosen} />
      </div>
      <div className="hb-col" data-col="day">
        <Today {...{ day, now }} />
        <Notes {...{ identity, onPersonal }} />
      </div>
      <div className="hb-col" data-col="rooms">
        {(room?.room?.people.length ?? 0) > 0 && room && <Live project={room} onEnter={enter} />}
        <Projects {...{ projects, shelved, now }} onEnter={enter} />
      </div>
      <div ref={her} className="hb-her vn-light" aria-hidden>
        <SophiaLight mode="rest" target={null} attention={null} working={false} onPaper />
      </div>
    </div>
  )
}
