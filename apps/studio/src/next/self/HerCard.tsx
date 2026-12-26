// By her name, what she is doing, and where it isn't as it was asked, why and what can be done; and, pressed, all that has happened.
import { useEffect, useState, type Ref } from 'react'
import { waited } from '../../features/personal/face/now.ts'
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

/** For how long, told as it goes, by the page's clock. */
function Waited({ since }: { since: number }) {
  useNow(1000)
  return <span className="self-secs">{waited((performance.now() - since) / 1000)}</span>
}

interface Props {
  card: Ref<HTMLDivElement>
  /** What goes on; null where what is said right under her says it. */
  her: HerIs | null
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

/** The same, for whoever hears the page: where something isn't as it was asked. What she answers is said already. */
const heardOf = ({ says, why }: HerIs) => (why ? `Sophia ${says}. ${why}` : '')

export function HerCard({ card, her, did }: Props) {
  const [told, setTold] = useState(false)
  useAway(told, () => setTold(false))
  return (
    <>
      <p className="sr-only" role="status">
        {her && heardOf(her)}
      </p>
      <div ref={card} className="self-her" data-is={her?.is ?? 'rest'} hidden={!her}>
        <p className="self-line">
          <button
            type="button"
            aria-expanded={told}
            aria-label="Sophia: what has happened"
            onClick={() => setTold(!told)}
          >
            {her?.name}
          </button>{' '}
          {her?.says && <span>{her.says}</span>} {her && her.since !== null && <Waited since={her.since} />}
        </p>
        {her && <Why {...her} />}
        {told && <Did did={did} />}
      </div>
    </>
  )
}
