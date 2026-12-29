// On a phone the chat and a report have all of the window (app/theme.css): what is on the foot is under them, and whoever is at the door is said over that
// paper instead, so they are let in without putting it away.
import { useSyncExternalStore } from 'react'

const PHONE = '(max-width: 760px)'
const PAPER = '.shell > :is(.side-panel, .report-pane):not([hidden]), .shell .side-panel:not([hidden])'

const watch = (tell: () => void) => {
  const seen = new MutationObserver(tell)
  seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  const phone = window.matchMedia(PHONE)
  phone.addEventListener('change', tell)
  return () => {
    seen.disconnect()
    phone.removeEventListener('change', tell)
  }
}
export const usePaperOver = (): boolean =>
  useSyncExternalStore(
    watch,
    () => window.matchMedia(PHONE).matches && document.querySelector(PAPER) !== null,
    () => false,
  )
