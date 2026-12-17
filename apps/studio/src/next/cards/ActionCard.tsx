import { Scope, Sentence } from './parts.tsx'

export function ActionCard() {
  return (
    <article className="vn-card" data-card="action">
      <Sentence>
        Finch B2 is <strong>ready for your approval</strong>.
      </Sentence>
      <Scope who="Finch · shared with 3" state="wait" word="Waiting on you" />
      <div className="vn-actions">
        <button type="button" className="vn-pill" data-kind="secondary">
          Not yet
        </button>
        <button type="button" className="vn-pill" data-kind="primary">
          Approve B2
        </button>
      </div>
    </article>
  )
}
