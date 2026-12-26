// By her name, what she is doing, and where it isn't as it was asked, why and what can be done; and, pressed, all that has happened.
import { useEffect, useState, type Ref } from 'react'
import { waited, type HerLine } from '../../features/personal/face/now.ts'
import { useNow } from '../../app/use-now.ts'
import type { Done, HerIs } from './store.ts'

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

/** For how long, told as it goes: by the page's clock what she does here, and by the day's what is served. */
function Waited({ her, line }: { her: HerIs | null; line: HerLine | null }) {
  const now = useNow(1000)
  const since = her?.since ?? null
  const seconds =
    since !== null ? (performance.now() - since) / 1000 : line?.since ? (now - Date.parse(line.since)) / 1000 : null
  return seconds === null ? null : <span className="self-secs">{waited(seconds)}</span>
}

interface Props {
  card: Ref<HTMLDivElement>
  /** What she does here; null while the talk says it. */
  her: HerIs | null
  line: HerLine | null
  did: readonly Done[]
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

/** Where it isn't as it was asked: why, and what can be done. */
function Why({ why, acts }: Pick<HerIs, 'why' | 'acts'>) {
  return (
    <>
      {why && <p className="self-why">{why}</p>}
      {acts.length > 0 && (
        <div className="self-acts">
          {acts.map(({ label, run, quiet }, i) => (
            <button key={label} type="button" data-first={(i === 0 && !quiet) || undefined} onClick={run}>
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

/** Hers, and what she does, or what the talk says of her. */
const saysOf = (her: HerIs | null, line: HerLine | null) =>
  her ?? { name: 'Sophia', is: 'rest', says: line?.words ?? '' }

export function HerCard({ card, her, line, did }: Props) {
  const [told, setTold] = useState(false)
  useAway(told, () => setTold(false))
  const { name, is, says } = saysOf(her, line)
  return (
    <div ref={card} className="self-her" data-is={is} hidden={!her && !line}>
      <p className="self-line">
        <button
          type="button"
          aria-expanded={told}
          aria-label="Sophia: what has happened"
          onClick={() => setTold(!told)}
        >
          {name}
        </button>{' '}
        {says && <span>{says}</span>} <Waited her={her} line={line} />
      </p>
      {her && <Why {...her} />}
      {told && <Did did={did} />}
    </div>
  )
}
