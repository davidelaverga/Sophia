// Where the focus goes in the personal space when the control that had it goes away (a suggestion decided, Ask again
// pressed, the notes closed): never the page, where the next letter typed would be a place's key (L locks the space).
import { onScreen } from '../../app/shortcuts.ts'

/**
 * The message bar where a keyboard is at hand; on touch the conversation itself, so no phone keyboard pops up
 * uninvited and a letter typed next on a keyboard is still text for the bar (it is inside the typing scope, shortcuts.ts).
 */
export function conversationLanding(): HTMLElement | null {
  const touch = matchMedia('(hover: none)').matches
  const field = touch ? null : document.querySelector<HTMLElement>('#c-input:not(:disabled)')
  return field ?? document.getElementById('c-log')
}

export function focusConversation(): void {
  conversationLanding()?.focus({ preventScroll: true })
}

/**
 * Home's row for a side: your row with Sophia, else (a first visit) its section's heading, never the line, which would
 * open a phone's keyboard and set her listening (Personal); or the first project's row (Work).
 */
export const homeRowFor = (side: string): HTMLElement | null =>
  side === 'work'
    ? document.querySelector<HTMLElement>('.hw-index[data-door="work"] .hw-row')
    : (document.querySelector<HTMLElement>('.hw-you .hw-row') ?? document.getElementById('hw-you-h'))

/**
 * Where the focus lands in a place when what had it is gone: home's row with Sophia (or its heading), else a heading; over
 * the pilot's Home, which has none of them, the account button.
 */
export function placeLanding(): HTMLElement | null {
  const landings = [homeRowFor('personal'), document.getElementById('c-w-h'), document.getElementById('c-p-h')]
  return landings.find((el) => el && onScreen(el)) ?? placesAccount()
}

/**
 * The places' bar's Personal switch: it stays in the bar wherever the person is, so a focus whose control went with
 * the personal space (a lock from L, the chip or another tab) waits there until the arrival moves it to the door.
 */
export function focusPersonalSwitch(): void {
  document
    .querySelector<HTMLElement>(':is(.places-switch, .places-bar .bar-places) [data-place="personal"]')
    ?.focus({ preventScroll: true })
}

/** The account button of the bar at home, or the pilot's: where a sheet opened from an account menu gives the focus back. */
export const placesAccount = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(':is(.places-bar, .vp-account) .account-btn')

/** Back to the Notes toggle once the notes close; to the heading when the toggle went with them (no notes left). */
export function focusNotesToggle(): void {
  requestAnimationFrame(() => {
    const toggle = document.querySelector<HTMLElement>('[aria-controls="c-notes"]')
    ;(toggle ?? document.getElementById('c-p-h'))?.focus({ preventScroll: true })
  })
}

/**
 * A control that appears in place of the one that had the focus (a refused note's form): it takes the focus only if
 * that was dropped (it went with the change). A person who moved on meanwhile keeps it where they put it. Whether it
 * moved.
 */
export function focusIfDropped(el: HTMLElement | null): boolean {
  const now = document.activeElement
  if (now && now !== document.body) return false
  el?.focus({ preventScroll: true })
  return true
}

/**
 * A focus move that waits (an answer, the voice heard), taken as the act begins: at the end it moves the focus
 * only if the person left it where the act did, or it was dropped. The control that had it may still be on screen,
 * about to go; whoever moved on meanwhile keeps the focus where they put it.
 */
export function focusLater(): (el: HTMLElement | null) => void {
  const from = document.activeElement
  return (el) => {
    const now = document.activeElement
    if (now && now !== document.body && now !== from) return
    el?.focus({ preventScroll: true })
  }
}

/** Once the next frame is drawn: the control that takes the focus may be the one a state change brings back. */
export function focusSoon(selector: string): void {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }))
}
