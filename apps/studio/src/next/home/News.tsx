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

/** The cards' own region, a focusable one that stays (surface/SurfaceHost.tsx), or the list in its place. */
const cardsOf = (from: Element): HTMLElement | null =>
  from.closest('[data-next]')?.querySelector<HTMLElement>('[data-surface]') ?? null

export function News({ items, onReread }: Props) {
  if (items.length === 0) return null
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    const cards = cardsOf(e.currentTarget)
    onReread()
    cards?.focus()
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
