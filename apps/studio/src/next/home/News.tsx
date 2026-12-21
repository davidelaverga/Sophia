// Home's own news, under her light (news-view.ts): a re-read that failed and the way to read again, what arrived, what
// stepped back. It renders; the words and what counts are in news-view.ts. Arrivals are already said to a screen
// reader by the live count beside it (NextHome), so they are drawn here and not said twice. The press leaves as soon as
// it is made (the line says the read is out, then goes once it is in), so the focus is handed to the cards rather than
// dropped on the page.
import type { MouseEvent } from 'react'
import type { NewsItem } from './news-view.ts'

interface Props {
  items: readonly NewsItem[]
  onReread: () => void
}

const SAID_ELSEWHERE: readonly NewsItem['kind'][] = ['arrived']

/**
 * Where the focus goes as the press leaves: the cards' own region where there is one (surface/SurfaceHost.tsx), else
 * Home itself, which is always there (the List view, an empty Home and the plain list have no cards region; Codex P2
 * on #667). Both take the focus without being a stop of their own.
 */
const afterPress = (from: Element): HTMLElement | null => {
  const home = from.closest<HTMLElement>('[data-next]')
  return home?.querySelector<HTMLElement>('[data-surface]') ?? home
}

export function News({ items, onReread }: Props) {
  if (items.length === 0) return null
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    const next = afterPress(e.currentTarget)
    onReread()
    next?.focus()
  }
  return (
    <div className="vh-news" data-news>
      {items.map((item) => (
        <p
          key={item.kind}
          className="vh-news-item"
          data-news={item.kind}
          role={SAID_ELSEWHERE.includes(item.kind) ? undefined : 'status'}
          aria-hidden={SAID_ELSEWHERE.includes(item.kind) || undefined}
        >
          <span>{item.words}</span>
          {item.press !== null && (
            <button type="button" className="vh-news-press" onClick={press}>
              {item.press}
            </button>
          )}
        </p>
      ))}
    </div>
  )
}
