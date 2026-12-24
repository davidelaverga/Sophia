// The one turn a live stage shows (VP-08 candidate; SIMULATED). By voice, what Sophia says comes in word by word on the
// session's clock, and what was there before fades as she begins; by text, and with reduced motion, a turn is there
// whole. A word once shown stays shown, whatever the mode changes to. A turn longer than a few lines is cut there and
// says where the rest is. What is read out is not this element but the list beside it (`Heard`): every turn is added
// to it once, whole, so two turns that land together are both read, in order, and no turn is read word by word.
import { useLayoutEffect, useRef, useState } from 'react'
import { shown, wordsOf } from './mode.ts'
import { whoOf, type Turn } from './talk.ts'
import { LISTENING, TURN_REST } from './words.ts'

/** Whether this browser asks for less motion: read once, as the stage is drawn. */
const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The turn that was on the stage until the one that is now: there only while it fades. */
function useGone(turn: Turn | null, fades: boolean) {
  const [seen, setSeen] = useState(turn)
  const [gone, setGone] = useState<Turn | null>(null)
  if (seen !== turn) {
    setSeen(turn)
    setGone(fades ? seen : null)
  }
  return { gone, clear: () => setGone(null) }
}

/** How many of the turn's words are seen: as many as the clock has reached, and never fewer than were seen before. */
function useSeen(turn: Turn | null, reached: number): number {
  const id = turn?.id ?? 0
  const [most, setMost] = useState({ id, count: reached })
  const count = most.id === id ? Math.max(most.count, reached) : reached
  if (most.id !== id || most.count !== count) setMost({ id, count })
  return count
}

/** Whether the turn is longer than the lines the stage gives it, measured as it is drawn and as the bar changes width. */
function useCut(turn: Turn | null) {
  const at = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const el = at.current
    if (!el) return undefined
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [turn])
  return { at, cut }
}

/** What is read out of the talk: its newest turns, each added once and whole. Not drawn. */
export function Heard({ turns }: { turns: readonly Turn[] }) {
  return (
    <div className="vl-sr" role="log" aria-live="polite" aria-relevant="additions" data-heard>
      {turns.slice(-3).map((turn) => (
        <p key={turn.id} dir="auto">
          {whoOf(turn)}: {turn.words}
        </p>
      ))}
    </div>
  )
}

/** How many words of a turn the clock has reached by voice: hers come in one by one, the person's are there whole. */
const reached = (turn: Turn | null, count: number, sinceMs: number): number =>
  turn?.who === 'sophia' ? shown(count, sinceMs) : count

/** A turn's words, each seen or not yet. */
function Words({ words, said }: { words: readonly string[]; said: number }) {
  return words.map((word, n) => (
    <span key={`${String(n)} ${word}`} className="vl-word" data-word data-on={n < said}>
      {word}{' '}
    </span>
  ))
}

interface Props {
  turn: Turn | null
  /** The session's live time since the turn began. */
  sinceMs: number
  /** By voice: her words come in as she says them. */
  stream: boolean
  /** Opens the whole conversation: where the rest of a long turn is. */
  onTalk: () => void
}

export function Said({ turn, sinceMs, stream, onTalk }: Props) {
  const [whole] = useState(still)
  const moves = stream && !whole
  const { gone, clear } = useGone(turn, moves)
  const { at, cut } = useCut(turn)
  const words = turn ? wordsOf(turn.words) : []
  const said = useSeen(turn, moves ? reached(turn, words.length, sinceMs) : words.length)
  return (
    <div className="vl-stream" data-stream={stream}>
      {gone && (
        <p className="vl-turn vl-gone" aria-hidden="true" data-gone onAnimationEnd={clear}>
          {gone.words}
        </p>
      )}
      <p
        className="vl-turn"
        data-turn
        data-caption
        data-who={turn?.who ?? 'sophia'}
        data-saying={said < words.length}
        data-cut={cut}
        ref={at}
      >
        {turn && <span className="vl-who">{whoOf(turn)}</span>}{' '}
        <span className="vl-words" dir="auto" key={turn ? turn.id : 'none'}>
          {turn ? <Words words={words} said={said} /> : LISTENING}
        </span>
      </p>
      {cut && (
        <button type="button" className="vl-rest" data-rest onClick={onTalk}>
          {TURN_REST}
        </button>
      )}
    </div>
  )
}
