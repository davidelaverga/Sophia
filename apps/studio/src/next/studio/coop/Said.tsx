// The one turn a live stage shows (VP-08 candidate; SIMULATED). By voice, what Sophia says comes in word by word on the
// session's clock, and what was there before fades as she begins; by text, and with reduced motion, a turn is there
// whole. The whole turn is in the page from its first word, so it is read out once, when it changes, and never word by
// word: the words not yet said are only not yet seen.
import { useState } from 'react'
import { SIMULATED } from '../words.ts'
import { shown, wordsOf } from './mode.ts'
import { WHO, type Turn } from './talk.ts'
import { LISTENING } from './words.ts'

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

const whoOf = (turn: Turn): string =>
  turn.who === 'you' && !turn.typed ? `${WHO.you} · ${SIMULATED.toLowerCase()}` : WHO[turn.who]

interface Props {
  turn: Turn | null
  /** The session's live time since the turn began. */
  sinceMs: number
  /** By voice: her words come in as she says them. */
  stream: boolean
}

export function Said({ turn, sinceMs, stream }: Props) {
  const [whole] = useState(still)
  const moves = stream && !whole
  const { gone, clear } = useGone(turn, moves)
  const words = turn ? wordsOf(turn.words) : []
  const said = moves && turn?.who === 'sophia' ? shown(words.length, sinceMs) : words.length
  return (
    <div className="vl-stream" data-stream={stream}>
      {gone && (
        <p className="vl-turn vl-gone" aria-hidden="true" data-gone onAnimationEnd={clear}>
          {gone.words}
        </p>
      )}
      <p
        className="vl-turn"
        aria-live="polite"
        aria-atomic
        data-turn
        data-caption
        data-who={turn?.who ?? 'sophia'}
        data-saying={said < words.length}
      >
        {turn && <span className="vl-who">{whoOf(turn)}</span>}{' '}
        <span className="vl-words" key={turn ? `${String(turn.atMs)} ${turn.who}` : 'none'}>
          {turn
            ? words.map((word, at) => (
                <span key={`${String(at)} ${word}`} className="vl-word" data-word data-on={at < said}>
                  {word}{' '}
                </span>
              ))
            : LISTENING}
        </span>
      </p>
    </div>
  )
}
