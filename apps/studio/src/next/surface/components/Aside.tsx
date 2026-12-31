// The private aside: one line under a card's sentence that only this person is told. It always says so in words, before
// the line itself, so it is never read as part of what the project sees.
import { ASIDE_WHO } from './aside-view.ts'

export function Aside({ text }: { text: string }) {
  return (
    <p className="vs-aside" data-aside>
      <span className="vs-aside-who">{ASIDE_WHO}</span>
      <span className="vs-aside-text">{text}</span>
    </p>
  )
}
