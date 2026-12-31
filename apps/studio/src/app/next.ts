// The pilot's flag (docs/missions/2026-12-16-violet-pilot/03_ARCHITECTURE.md, section 3), following vision.ts and
// attention.ts. The build sets VITE_SOPHIA_NEXT=1 to make the pilot available; a per-browser preference (`sophia.next`,
// kept the way the theme is) turns it on for the person; `?next=off` in the address always wins and only turns it off.
// import.meta.env exists only under Vite; unit tests import this module under plain Node.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

/** Where this browser keeps the person's choice. */
export const NEXT_KEY = 'sophia.next'
const ON = 'on'

/** The build makes the pilot available. Without it nothing of the pilot is downloaded (SignedIn's branch is dead code). */
export const NEXT_BUILD = env?.VITE_SOPHIA_NEXT === '1'

const askedFor = (search: string | undefined) => new URLSearchParams(search).get('next')

/**
 * On where the build makes it available and this browser keeps the preference, unless the address says `next=off`: that
 * wins, and only turns it off, for that page. `kept` is what the browser holds under NEXT_KEY (null when nothing).
 */
export const nextOn = (flag: string | undefined, search: string | undefined, kept: string | null): boolean =>
  flag === '1' && askedFor(search) !== 'off' && kept === ON

/**
 * What the browser should hold after this address: `on` once `?next=on` asks for it, where the build makes the pilot
 * available (no settings control exists yet, so the address is how a person turns it on); otherwise what it held. Never
 * anything where the build does not, and `next=off` changes nothing kept: it is for that page only.
 */
export const keptAfter = (flag: string | undefined, search: string | undefined, kept: string | null): string | null =>
  flag === '1' && askedFor(search) === ON ? ON : kept

/** The two ends of the browser's storage this module uses, so a test can give its own. */
export type Keeping = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const browserStorage = (): Keeping | null => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null // storage refused: the preference cannot be kept, so it is off
  }
}

/** Reads the preference and applies the address to it (keptAfter); a storage that refuses leaves it off. */
export function readNext(flag: string | undefined, search: string | undefined, store: Keeping | null): boolean {
  if (flag !== '1' || !store) return false
  try {
    const before = store.getItem(NEXT_KEY)
    const after = keptAfter(flag, search, before)
    if (after !== before && after !== null) store.setItem(NEXT_KEY, after)
    return nextOn(flag, search, after)
  } catch {
    return false
  }
}

/** Lets the preference go, so today's Home shows again on the next load. */
export function forgetNext(store: Keeping | null): void {
  try {
    store?.removeItem(NEXT_KEY)
  } catch {
    // Nothing to do: a storage that refuses kept nothing.
  }
}

/** Whether the pilot shows for this page: read once, as the page loads, as the other flags are. */
export const NEXT = readNext(
  env?.VITE_SOPHIA_NEXT,
  (globalThis as { location?: Location }).location?.search,
  browserStorage(),
)

/** "Back to today's Home": the preference goes and the page loads again at home. */
export function leaveNext(): void {
  forgetNext(browserStorage())
  ;(globalThis as { location?: Location }).location?.assign('/')
}
