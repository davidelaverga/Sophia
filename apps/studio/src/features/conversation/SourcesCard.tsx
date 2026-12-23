// The pages one of Sophia's answers was grounded on (Google Search, SOPHIA_LIVE_SEARCH on the bridge), in Sophia's
// column like a result's card. Titles and sites are what Google gives: plain text only, never markup. Each page opens in
// a new tab without this page as its opener; what she searched for opens Google's own results for it.
import { Icon } from '@sophia/ui'
import { searchLink, type ChatSourcesItem } from './chat-view.ts'

export function SourcesCard({ sources }: { sources: ChatSourcesItem }) {
  const title = sources.sources.length === 1 ? 'Source' : `${String(sources.sources.length)} sources`
  return (
    <div className="chat-notice chat-sources" role="group" aria-label={`${title} from the web`}>
      <p className="chat-notice-title">
        <Icon name="link" />
        <strong>{title}</strong>
      </p>
      <ol className="chat-sources-list">
        {sources.sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {s.title}
            </a>
            {s.site && s.site !== s.title ? <span className="chat-sources-site">{s.site}</span> : null}
          </li>
        ))}
      </ol>
      {sources.queries.length > 0 ? (
        <p className="chat-sources-queries">
          <Icon name="search" />
          <span>Searched Google for</span>
          {sources.queries.map((q) => (
            <a key={q} className="chat-sources-query" href={searchLink(q)} target="_blank" rel="noopener noreferrer">
              {q}
            </a>
          ))}
        </p>
      ) : null}
    </div>
  )
}
