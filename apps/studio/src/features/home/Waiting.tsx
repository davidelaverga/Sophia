// What waits on the person (given.ts): the first in full, answered where it stands; the others a line each, and a line that is
// pressed grows into the first. What was settled here stays as its receipt.
import type { Given, Waits } from './given.ts'
import { Done } from './Marks.tsx'

/** As many lines as there is room for under the first; the rest are in the list. */
const LINES = 5

interface Props {
  given: Given
  lead: Waits | undefined
  onChoose: (id: string) => void
}

function Lead({ is, given }: { is: Waits; given: Given }) {
  return (
    <section className="hb-piece hb-lead" data-moves={is.id} data-hers={is.hers || undefined} aria-label="First">
      <div className="hb-lead-in">
        <p className="hb-where">
          {is.where}
          {is.state && <strong data-tone={is.state.tone}>{is.state.words}</strong>}
        </p>
        <h2>{is.words}</h2>
        <div className="hb-acts">{given.acts(is.id)}</div>
      </div>
    </section>
  )
}

const Line = ({ is, onChoose }: { is: Waits; onChoose: (id: string) => void }) => (
  <li>
    <button
      type="button"
      className="hb-piece hb-line"
      data-moves={is.id}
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

export function Waiting({ given, lead, onChoose }: Props) {
  const { notice, waits, receipts, onList } = given
  const rest = waits.filter((w) => w !== lead)
  const more = rest.length - LINES
  if (notice)
    return (
      <section className="hb-piece hb-lead" data-moves="notice">
        <div className="hb-lead-in">{notice}</div>
      </section>
    )
  return (
    <>
      {lead && <Lead key={lead.id} is={lead} given={given} />}
      {(rest.length > 0 || receipts.length > 0) && (
        <ul className="hb-lines" aria-label="Also waiting">
          {rest.slice(0, LINES).map((is) => (
            <Line key={is.id} is={is} onChoose={onChoose} />
          ))}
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
        </ul>
      )}
      {more > 0 && (
        <button type="button" className="hb-more" onClick={onList}>
          {`${String(more)} more`}
        </button>
      )}
    </>
  )
}
