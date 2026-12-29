// What was pressed says how it goes, itself (docs/plans/always-known.md): on its way, taking long, waiting for the connection, there, or not. One
// place does it for every press of the app, by what it asked of the server (api/going.ts). The look is goes.css's.
import { onGoing, type Told } from '../../api/going.ts'

/** So long it is seen how it ended. */
const SEEN: Partial<Record<Told['is'], number>> = { done: 900, refused: 1500, lost: 1500 }
/** What answers at once needs no word of its being on its way. */
const AFTER = 120

/** Enter in a field pressed what sends it. */
const pressOf = (el: HTMLElement): HTMLElement =>
  el.matches('input:not([type="checkbox"]), textarea')
    ? (el.closest('form, .message-bar')?.querySelector<HTMLElement>('[type="submit"], .send') ?? el)
    : el

export function saysHowItGoes(): () => void {
  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
  const be = (el: HTMLElement, is: Told['is'] | null) => {
    if (is) el.dataset['goes'] = is
    else delete el.dataset['goes']
  }
  return onGoing(({ by, is }) => {
    const her = document.querySelector<HTMLElement>('.hb-her')
    if (by && her) be(her, is === 'slow' ? 'works' : is)
    if (by && her && SEEN[is]) setTimeout(() => her.dataset['goes'] === is && be(her, null), SEEN[is])
    if (!by) return
    const el = pressOf(by)
    clearTimeout(timers.get(el))
    if (is === 'works') {
      timers.set(
        el,
        setTimeout(() => be(el, is), AFTER),
      )
      return
    }
    be(el, is)
    const seen = SEEN[is]
    if (seen)
      timers.set(
        el,
        setTimeout(() => be(el, null), seen),
      )
  })
}
