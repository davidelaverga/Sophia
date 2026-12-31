// By her name, what she is doing, and where it isn't as it was asked, why and what can be done; and, pressed, all that has happened.
import { useEffect, useState, type ReactNode, type Ref } from 'react'
import { Icon } from '@sophia/ui'
import type { Act, Done, HerIs, Mode, Work } from './store.ts'

const at = (when: Date) => when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
/** As many as are read at once, the last first. */
const MOST = 9

function Did({ did }: { did: readonly Done[] }) {
  return (
    <div className="self-did" role="dialog" aria-label="What has happened">
      <h2>What has happened</h2>
      {did.length === 0 ? (
        <p>Nothing yet. All she does is written down here, and what she couldn’t do, with why.</p>
      ) : (
        <ol>
          {did
            .slice(-MOST)
            .toReversed()
            .map(({ what, how, when }) => (
              <li key={`${String(when.getTime())} ${what}`} data-how={how}>
                <time>{at(when)}</time>
                {what}
              </li>
            ))}
        </ol>
      )}
    </div>
  )
}

interface Props {
  card: Ref<HTMLDivElement>
  /** What goes on; null where what is said right under her says it. */
  her: HerIs | null
  did: readonly Done[]
  /** All that runs, for as long as it does. */
  works: readonly Work[]
}

/** A press anywhere else, or Esc, puts what has happened away. */
function useAway(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return undefined
    const press = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest('.self-her'))) close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', press)
    window.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', press)
      window.removeEventListener('keydown', key, true)
    }
  }, [open, close])
}

const Bell = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden data-on={on || undefined}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
    <path d="M10 21h4" />
  </svg>
)
const Does = ({ act: { label, run, quiet, on, icon }, first }: { act: Act; first: boolean }) => (
  <button type="button" data-first={(first && !quiet) || undefined} aria-pressed={on} onClick={run}>
    {icon && <Bell on={on === true} />}
    {label}
  </button>
)
/** Where the browser has what it is allowed: drawn, for it is no part of the page. */
const Allow = () => (
  <span className="self-allow" aria-hidden>
    <i>
      <Icon name="micOff" />
    </i>
    {window.location.host}
  </span>
)

/** All of it, for whoever hears the page, and for whoever asks why. What she answers is said already. */
const heardOf = ({ name, says, short, why }: HerIs) =>
  why || short ? [`${name} ${says}`.trim(), short, why].filter(Boolean).join('. ').replaceAll('..', '.') : ''

interface SaidProps {
  her: HerIs
  /** What it begins with, which has all that happened behind it. */
  children: ReactNode
}
function Said({ her, children }: SaidProps) {
  const [asked, setAsked] = useState(false)
  return (
    <>
      <p className="self-line">
        {children} {her.says && <span>{her.says}</span>}{' '}
        {her.why && (
          <button type="button" className="self-ask" aria-expanded={asked} onClick={() => setAsked(!asked)}>
            Why?
          </button>
        )}
      </p>
      {her.short && <p className="self-short">{her.short}</p>}
      {asked && <p className="self-why">{her.why}</p>}
      {her.allows && <Allow />}
      {her.acts.length > 0 && (
        <div className="self-acts">
          {her.acts.map((act, i) => (
            <Does key={act.label} act={act} first={i === 0} />
          ))}
        </div>
      )}
    </>
  )
}

/* ── What runs just now ── */
const AT_WORK: ReadonlySet<Mode> = new Set<Mode>(['write', 'think', 'check'])
/** Of what runs, what the sentence by her name doesn't say already: that is the last that began. */
const besides = (works: readonly Work[], her: HerIs | null): readonly Work[] => {
  const all = works.filter(({ isThought, isOver }) => !isThought && !isOver)
  return her && AT_WORK.has(her.is) && her.name === 'Sophia' ? all.slice(0, -1) : all
}
/** Sooner than this nobody asks how long it takes. */
const LONG = 4
/** How long it has taken until now, in seconds; null while that is soon. */
function useSeconds(since: number): number | null {
  const [is, setIs] = useState(() => performance.now())
  useEffect(() => {
    const every = window.setInterval(() => setIs(performance.now()), 1000)
    return () => window.clearInterval(every)
  }, [])
  const seconds = Math.round((is - since) / 1000)
  return seconds < LONG ? null : seconds
}
/** What goes on for long is told by the minute: nobody counts the seconds of that. */
const longFor = (seconds: number): string =>
  seconds < 90 ? `${String(seconds)} s` : `${String(Math.round(seconds / 60))} min`
function Runs({ work: { says, step, since } }: { work: Work }) {
  const seconds = useSeconds(since)
  return (
    <li>
      <span>
        {says}
        {step && <small> · {step}</small>}
      </span>
      {seconds !== null && <time>{longFor(seconds)}</time>}
    </li>
  )
}
/** Two at most are read at a glance. */
const FEW = 2
/** What runs besides what is said by her name. */
export function Running({ works, her }: Pick<Props, 'works' | 'her'>) {
  const runs = besides(works, her)
  if (!her || runs.length === 0) return null
  return (
    <ul className="self-runs" aria-label="What is running now">
      {runs.slice(-FEW).map((work) => (
        <Runs key={work.key} work={work} />
      ))}
    </ul>
  )
}

export function HerCard({ card, her, did, works }: Props) {
  const [told, setTold] = useState(false)
  useAway(told, () => setTold(false))
  return (
    <>
      <p className="sr-only" role="status">
        {her && heardOf(her)}
      </p>
      <div
        ref={card}
        className="self-her"
        data-is={her?.is ?? 'rest'}
        data-works={works.some(({ isThought }) => !isThought) || undefined}
        hidden={!her}
      >
        {her && (
          <Said key={`${her.name} ${her.says}`} her={her}>
            <button
              type="button"
              aria-expanded={told}
              aria-label={`${her.name}: what has happened`}
              onClick={() => setTold(!told)}
            >
              {her.name}
            </button>
          </Said>
        )}
        <Running {...{ works, her }} />
        {told && <Did did={did} />}
      </div>
    </>
  )
}
