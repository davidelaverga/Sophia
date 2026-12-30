import { Scope, Sentence } from './parts.tsx'

export function PillCard() {
  return (
    <article className="vn-card" data-card="pill">
      <Sentence>
        Your note on <strong>Finch B2</strong> is saved.
      </Sentence>
      <Scope who="only you" state="ok" word="Done" />
    </article>
  )
}
