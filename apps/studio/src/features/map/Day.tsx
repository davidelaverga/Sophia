// The person's day on the wall of their study (day.ts, docs/plans/studio-room.md): when they meet, who is in a room right now,
// and what they have under way. Beside it, on the same board, is what waits on them (next/home).
import { useMemo } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useNow } from '../../app/use-now.ts'
import type { Chart } from './map-layout.ts'
import { dayOf, greeting, peopleWords, type Day as DayIs } from './day.ts'
import './day.css'

const DATE = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
/** As many of each as there is room for on the board. */
const MOST = { meets: 2, within: 2, mine: 3 }

interface Props {
  identity: Identity
  chart: Chart
  projects: readonly ProjectSummary[]
  onEnter: (projectId: string) => void
}

const Meets = ({ meets, today }: Pick<DayIs, 'meets' | 'today'>) => (
  <>
    <h2>{today || meets.length === 0 ? 'Today' : 'Next'}</h2>
    {meets.length > 0 ? (
      <ul className="vd-meets">
        {meets.slice(0, MOST.meets).map(({ id, at, title, project, on }) => (
          <li key={id} data-on={on || undefined}>
            <time>{at}</time>
            <strong>{title}</strong>
            <span>{project}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="vd-none">Nothing planned</p>
    )}
  </>
)

const Mine = ({ mine }: Pick<DayIs, 'mine'>) => (
  <>
    <h2>
      Your tasks <span>{mine.length}</span>
    </h2>
    <ul className="vd-mine">
      {mine.slice(0, MOST.mine).map(({ key, title, moving }) => (
        <li key={key}>
          <span className="piece-mark" data-standing={moving ? 'moving' : 'planned'} />
          {title}
        </li>
      ))}
    </ul>
  </>
)

export function Day({ identity: { name, token }, chart, projects, onEnter }: Props) {
  const minute = useNow(30_000)
  const now = useMemo(() => new Date(minute), [minute])
  const { meets, today, within, mine } = useMemo(
    () =>
      dayOf(
        projects,
        chart.lands.map((l) => l.island),
        tokenSubject(token),
        now,
      ),
    [projects, chart, token, now],
  )
  return (
    <>
      <header className="vd-head">
        <h1>{greeting(now, name)}</h1>
        <p>{DATE.format(now)}</p>
      </header>
      <section className="vd-day" aria-label="Your day">
        {within.length > 0 && (
          <ul className="vd-now" aria-label="In a room now">
            {within.slice(0, MOST.within).map(({ projectId, project, people }) => (
              <li key={projectId}>
                <button type="button" onClick={() => onEnter(projectId)}>
                  <strong>{peopleWords(people)}</strong>
                  <span>In {project} now</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Meets {...{ meets, today }} />
        {mine.length > 0 && <Mine mine={mine} />}
      </section>
    </>
  )
}
