// The small parts the pilot's cards share. Presentational only: props in, markup out (VP-03).
import type { ReactNode } from 'react'

/** A card's scope line: whose it is, a state in words, and that it is not live. */
export function Scope({ who, state, word }: { who: string; state: 'ok' | 'wait' | 'stop'; word: string }) {
  return (
    <p className="vn-scope" data-scope>
      <span>{who}</span>
      <span className="vn-state" data-state={state}>
        {word}
      </span>
      <span className="vn-sim">simulated</span>
    </p>
  )
}

export function Sentence({ children }: { children: ReactNode }) {
  return (
    <p className="vn-sentence">
      <span className="vn-icon" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

export function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="vn-tile">
      <span className="vn-tile-label">{label}</span>
      <span className="vn-tile-value">{value}</span>
    </div>
  )
}
