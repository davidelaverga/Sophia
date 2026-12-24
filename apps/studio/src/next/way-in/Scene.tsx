// What Sophia is, seen and not told, for whoever this device doesn't know (scene.ts): Home's own pieces around the sign-in, each out
// of her light and back into it. It isn't read by a screen reader, who has its one sentence; it is still where less motion is asked
// for; and it goes back to her as they begin to write, for there is one thing to do here.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMedia } from '../../app/useMedia.ts'
import { arrive, calm, goesBack } from '../../features/home/moves.ts'
import { Faces } from '../../features/home/Marks.tsx'
import { her, says, seed } from './her.ts'
import { after, BEATS, LAST, oneOf, SCENE, type Beat, type Shown } from './scene.ts'

function useBeat(on: boolean): Beat | null {
  const [is, setIs] = useState(() => (calm() ? { beat: LAST, round: 9 } : { beat: 0, round: 1 }))
  useEffect(() => {
    if (!on || calm()) return undefined
    const next = after(is.beat, is.round)
    if (next.beat === is.beat) return undefined
    const timer = setTimeout(() => setIs(next), BEATS[is.beat]?.ms)
    return () => clearTimeout(timer)
  }, [is, on])
  return on ? (BEATS[is.beat] ?? null) : null
}

const Live = () => (
  <>
    <Faces of={SCENE.people} />
    <strong>{SCENE.meets}</strong>
    <span>{SCENE.project}</span>
  </>
)
const Decision = ({ chosen }: { chosen: boolean }) => (
  <>
    <p className="hb-where">
      {SCENE.project}
      <strong>{SCENE.decides}</strong>
    </p>
    <b>{SCENE.asks}</b>
    <span className="wi-ways-to">
      {SCENE.choices.map((words, i) => (
        <i key={words} data-chosen={(chosen && i === 0) || undefined}>
          {words}
        </i>
      ))}
    </span>
  </>
)
const Day = () => (
  <>
    <p className="hb-date">
      <b>{SCENE.day.number}</b>
      <span>{SCENE.day.name}</span>
    </p>
    <p className="hb-next">
      <strong>{SCENE.day.what}</strong>
      <em>{SCENE.day.where}</em>
    </p>
  </>
)

const CLASS: Readonly<Record<Shown, string>> = {
  live: 'hb-live',
  asks: 'wi-asks',
  decision: 'wi-decision',
  day: 'hb-today',
}

/** Each comes out of her as it is there, and goes back as it isn't: what is on its way back is still drawn. */
const GOES = 460
function usePieces(shows: readonly Shown[], roomy: boolean) {
  const scene = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState<readonly Shown[]>([])
  const key = shows.join()
  const all = [...new Set([...drawn, ...shows])]
  useLayoutEffect(() => {
    const el = scene.current
    if (!el) return undefined
    const wanted = new Set(key.split(','))
    const at = her()?.at() ?? seed()
    const pieces = [...el.querySelectorAll<HTMLElement>('[data-piece]')]
    const came = pieces.filter((one) => one.dataset.stands === undefined && wanted.has(one.dataset.piece ?? ''))
    for (const one of came) one.dataset.stands = ''
    const gone = pieces.filter((one) => one.dataset.stands !== undefined && !wanted.has(one.dataset.piece ?? ''))
    // One at a time, where there is room for one: it comes once the one before it has gone.
    if (came.length > 0) arrive(el, came, at, !roomy && gone.length > 0 ? GOES : 0)
    if (gone.length === 0) return undefined
    for (const one of gone) delete one.dataset.stands
    const back = goesBack(el, gone, at)
    let on = true
    void back.then(() => {
      if (!on) return
      says('gives')
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- its own names
      setDrawn(key.split(',').filter(Boolean) as Shown[])
    })
    return () => {
      on = false
    }
  }, [key, roomy])
  if (drawn.length < all.length) setDrawn(all)
  return { scene, all }
}

export function Scene({ on }: { on: boolean }) {
  const roomy = useMedia('(min-width: 1240px)')
  const beat = useBeat(on)
  const { scene, all } = usePieces(beat ? (roomy ? beat.shows : oneOf(beat)) : [], roomy)
  const chosen = beat?.chosen ?? false
  return (
    <>
      <p className="wi-is">{SCENE.is}</p>
      <div ref={scene} className="wi-scene" aria-hidden>
        {all.map((piece) => (
          <div key={piece} className={`hb-piece ${CLASS[piece]}`} data-piece={piece}>
            {piece === 'live' && <Live />}
            {piece === 'asks' && <span>{SCENE.asks}</span>}
            {piece === 'decision' && <Decision chosen={chosen} />}
            {piece === 'day' && <Day />}
          </div>
        ))}
      </div>
    </>
  )
}
