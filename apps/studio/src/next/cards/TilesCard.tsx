import { Scope, Sentence, Tile } from './parts.tsx'

/** `who` is the teammate who pinned the comments (the Studio's own strings name no person, so the page gives the name). */
export function TilesCard({ who }: { who: string }) {
  return (
    <article className="vn-card" data-card="tiles">
      <Sentence>
        {who} pinned <strong>2 comments</strong> on Finch B2 before the review.
      </Sentence>
      <Scope who="Finch · shared with 3" state="wait" word={`Waiting on ${who}`} />
      <div className="vn-tiles">
        <Tile label="Report" value="Finch B2 · checked" />
        <Tile label="Transcript" value="Room · 14 Dec" />
      </div>
    </article>
  )
}
