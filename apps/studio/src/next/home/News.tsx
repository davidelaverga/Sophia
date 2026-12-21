// Home's own news, under her light (news-view.ts): a re-read that failed and the way to read again, what arrived, what
// stepped back. It renders; the words and what counts are in news-view.ts. Arrivals are already said to a screen
// reader by the live count beside it (NextHome), so they are drawn here and not said twice. The press leaves as soon as
// it is made (the line says the read is out, then goes once it is in), so the focus is handed to the cards rather than
// dropped on the page.
import { useLayoutEffect, useRef } from 'react'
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

/**
 * The press beside a failed read. It leaves when a read starts, by this press or by the page's own pace (every 20 s),
 * and again when the read is in; whenever it leaves while it holds the focus, the focus is handed on (afterPress), so
 * it is never dropped on the page (Codex P2s on #667).
 */
function Press({ words, onPress }: { words: string; onPress: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const el = button.current
    // A layout effect's cleanup runs before the button is taken out, so it can still say whether it had the focus.
    return () => {
      if (el && document.activeElement === el) afterPress(el)?.focus()
    }
  }, [])
  return (
    <button ref={button} type="button" className="vh-news-press" onClick={onPress}>
      {words}
    </button>
  )
}

export function News({ items, onReread }: Props) {
  if (items.length === 0) return null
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
          {item.press !== null && <Press words={item.press} onPress={onReread} />}
        </p>
      ))}
    </div>
  )
}
