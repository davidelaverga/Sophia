// How Sophia works, seen as it is asked for (scene.ts): the one piece says what it is and has the way back, and Home's own pieces
// come out of her light about it and go back into it. They are a picture, with nothing to press; whoever has the page read to them
// has the same in order, in the piece itself.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { arrive, calm, goesBack } from '../../features/home/moves.ts'
import { Done, TaskMark } from '../../features/home/Marks.tsx'
import { finePointer } from './Address.tsx'
import { her, says, seed } from './her.ts'
import { BEATS, LAST, SCENE, TOLD, type Beat, type Shown } from './scene.ts'

/** Where it is, from its beginning each time it is asked for. */
export function useShow(on: boolean) {
  const [beat, setBeat] = useState(0)
  if (!on && beat !== 0) setBeat(0)
  useEffect(() => {
    if (!on || beat === LAST) return undefined
    const timer = setTimeout(() => setBeat(beat + 1), BEATS[beat]?.ms)
    return () => clearTimeout(timer)
  }, [on, beat])
  return { beat: on ? (BEATS[beat] ?? null) : null, again: () => setBeat(0) }
}

/** Under the sentence, for whoever wants to see it. Come back from it by hand, one is where one was. */
export function See({ back, onSee }: { back: boolean; onSee: () => void }) {
  const press = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (back && !finePointer()) press.current?.focus()
  }, [back])
  return (
    <button ref={press} type="button" className="wi-see" onClick={onSee}>
      <svg viewBox="0 0 12 12" aria-hidden>
        <path d="M3.4 1.9v8.2L10 6z" />
      </svg>
      {SCENE.see}
    </button>
  )
}

/** What the one piece holds meanwhile. */
export function Works({ onBack, onAgain }: { onBack: () => void; onAgain: () => void }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  useEffect(() => {
    const leaves = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', leaves)
    return () => window.removeEventListener('keydown', leaves)
  }, [onBack])
  return (
    <div className="wi-works">
      <h1 ref={title} tabIndex={-1} className="wi-title">
        {SCENE.title}
      </h1>
      <p className="wi-how">{SCENE.how}</p>
      <ol className="sr-only">
        {TOLD.map((words) => (
          <li key={words}>{words}</li>
        ))}
      </ol>
      <div className="wi-does">
        <button type="button" className="hb-act wi-go" data-primary onClick={onBack}>
          {SCENE.back}
        </button>
        <button type="button" className="hb-act wi-go" onClick={onAgain}>
          {SCENE.again}
        </button>
      </div>
    </div>
  )
}

/** Someone, and nobody in particular. */
const Someone = () => (
  <i>
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="9.2" r="3.7" />
      <path d="M4.9 19.6a7.1 7.1 0 0 1 14.2 0z" />
    </svg>
  </i>
)

const Report = ({ works }: { works: boolean }) => (
  <>
    {works ? <TaskMark moving /> : <Done />}
    <strong>{SCENE.writes}</strong>
    <span key={String(works)}>{works ? SCENE.going : SCENE.read}</span>
  </>
)

const CLASS: Readonly<Record<Shown, string>> = {
  meets: 'hb-live',
  asks: 'wi-asks',
  report: 'wi-line',
  decided: 'wi-line',
}

/** Where the page is too short for all of it, it goes down with what comes. */
function follows(scene: HTMLElement): void {
  const under = scene.getBoundingClientRect().bottom + 16 - window.innerHeight
  if (under > 0) scene.closest('.wi')?.scrollBy({ top: under, behavior: calm() ? 'auto' : 'smooth' })
}

/** Each comes out of her as it is there, and goes back as it isn't: what is on its way back is still drawn. */
function usePieces(shows: readonly Shown[]) {
  const scene = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState<readonly Shown[]>([])
  const key = shows.join()
  const all = [...new Set([...drawn, ...shows])]
  useLayoutEffect(() => {
    const el = scene.current
    if (!el) return
    const wanted = new Set(key.split(','))
    const at = her()?.at() ?? seed()
    const pieces = [...el.querySelectorAll<HTMLElement>('[data-piece]')]
    const came = pieces.filter((one) => one.dataset.stands === undefined && wanted.has(one.dataset.piece ?? ''))
    for (const one of came) one.dataset.stands = ''
    const gone = pieces.filter((one) => one.dataset.stands !== undefined && !wanted.has(one.dataset.piece ?? ''))
    if (came.length > 0) {
      arrive(el, came, at)
      follows(el)
    }
    if (gone.length === 0) return
    for (const one of gone) delete one.dataset.stands
    // Each leaves its place once it is in her, whatever has come since; one that was wanted again meanwhile stays.
    void goesBack(el, gone, at).then(() => {
      const left = new Set(gone.filter((one) => one.dataset.stands === undefined).map((one) => one.dataset.piece))
      says('gives')
      setDrawn((were) => were.filter((piece) => !left.has(piece)))
    })
  }, [key])
  if (drawn.length < all.length) setDrawn(all)
  return { scene, all }
}

const NONE: readonly Shown[] = []

export function Scene({ beat }: { beat: Beat | null }) {
  const { scene, all } = usePieces(beat?.shows ?? NONE)
  return (
    <div ref={scene} className="wi-scene" aria-hidden>
      {all.map((piece) => (
        <div key={piece} className={`hb-piece ${CLASS[piece]}`} data-piece={piece}>
          {piece === 'meets' && (
            <>
              <span className="hb-faces">
                <Someone />
                <Someone />
              </span>
              <strong>{SCENE.meets}</strong>
            </>
          )}
          {piece === 'asks' && <span>{SCENE.asks}</span>}
          {piece === 'report' && <Report works={beat?.works ?? false} />}
          {piece === 'decided' && (
            <>
              <Done />
              <strong>{SCENE.decided}</strong>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
