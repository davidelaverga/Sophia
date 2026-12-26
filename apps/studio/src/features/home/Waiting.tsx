// What waits on the person (given.ts): the first in full, answered where it stands; the others a line each, and a line that is
// pressed grows into the first. What was settled here stays as its receipt.
import { useState, type ReactNode } from 'react'
import type { Given, Waits } from './given.ts'
import { Done } from './Marks.tsx'

interface Props {
  given: Given
  /** The talk that comes before all of it, while it is on. */
  talk: ReactNode
  lead: Waits | undefined
  /** The others, in the order of the moment. */
  rest: readonly Waits[]
  /** As many lines as there is room for under the first; the rest come under them once they are asked for. */
  most: number
  /** What there is to press for the first. */
  acts: ReactNode
  /** What there is with none. */
  calm: ReactNode
  onChoose: (id: string) => void
}

const Lead = ({ is, acts, since }: { is: Waits; acts: ReactNode; since: string | null }) => (
  <section
    className="hb-piece hb-lead"
    tabIndex={-1}
    data-moves={is.id}
    data-about={is.about ?? ''}
    data-hers={is.hers || undefined}
    aria-label="First"
  >
    <div className="hb-lead-in">
      {since !== null && <p className="hb-since">{since}</p>}
      <p className="hb-where">
        {is.where}
        {is.state && <strong data-tone={is.state.tone}>{is.state.words}</strong>}
      </p>
      <h2>{is.words}</h2>
      <div className="hb-acts">{acts}</div>
    </div>
  </section>
)

const Line = ({ is, onChoose }: { is: Waits; onChoose: (id: string) => void }) => (
  <li>
    <button
      type="button"
      className="hb-piece hb-line"
      data-moves={is.id}
      data-about={is.about ?? ''}
      data-hers={is.hers || undefined}
      onClick={() => onChoose(is.id)}
    >
      <span className="hb-line-in">
        <span className="hb-line-words">{is.words}</span>
        {is.isNew ? <em>New</em> : is.state && <em data-tone={is.state.tone}>{is.state.words}</em>}
      </span>
    </button>
  </li>
)

/** In the place of the first: that there is none, or why it isn't here. */
const Instead = ({ children, name }: { children: ReactNode; name: string }) => (
  <section className="hb-piece hb-lead" tabIndex={-1} data-moves={name}>
    <div className="hb-lead-in">{children}</div>
  </section>
)

/** It is the piece of their conversation, come to the front (Space.tsx): by the same name, it goes from the one place to the other. */
const Talk = ({ children }: { children: ReactNode }) => (
  <section className="hb-piece hb-lead hb-talk" tabIndex={-1} data-moves="space" aria-label="Talking with Sophia">
    {children}
  </section>
)

export function Waiting({ given, talk, lead, rest, most, acts, calm, onChoose }: Props) {
  const { notice, stale, since, receipts } = given
  const [all, setAll] = useState(false)
  const more = all ? 0 : rest.length - most
  if (notice)
    return (
      <>
        {talk && <Talk>{talk}</Talk>}
        <Instead name="notice">{notice}</Instead>
      </>
    )
  return (
    <>
      {talk ? (
        <Talk>{talk}</Talk>
      ) : lead ? (
        <Lead key={lead.id} is={lead} {...{ acts, since }} />
      ) : (
        <Instead name="clear">{calm}</Instead>
      )}
      {stale}
      {(rest.length > 0 || receipts.length > 0) && (
        <ul className="hb-lines" aria-label="Also waiting">
          {/* What was just done is under what comes next, where it is seen, and not after all that waits. */}
          {receipts.map(({ id, done, words }) => (
            <li key={id}>
              <p className="hb-piece hb-line hb-receipt" data-moves={id}>
                <span className="hb-line-in">
                  <span className="hb-line-words">{words}</span>
                  <em>{done}</em>
                  <Done />
                </span>
              </p>
            </li>
          ))}
          {(all ? rest : rest.slice(0, most)).map((is) => (
            <Line key={is.id} is={is} onChoose={onChoose} />
          ))}
        </ul>
      )}
      {more > 0 && (
        <button type="button" className="hb-more" onClick={() => setAll(true)}>
          {`Show ${String(more)} more`}
        </button>
      )}
    </>
  )
}
