// The keys one has in any browser, while this one is open: they are for the page that is seen, and not for the app or for what it is opened in.
export interface Keys {
  finds: () => void
  writes: () => void
  steps: (by: number) => void
  zooms: (by: number) => void
  rests: () => void
}
type Pressed = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>
type Does = (does: Keys) => void
const ALT: Readonly<Record<string, Does>> = {
  ArrowLeft: (does) => does.steps(-1),
  ArrowRight: (does) => does.steps(1),
}
const larger: Does = (does) => does.zooms(1)
/** With the shift key or without it: where the sign is depends on the keyboard. */
const SIZES: Readonly<Record<string, Does>> = {
  '=': larger,
  '+': larger,
  '-': (does) => does.zooms(-1),
  '0': (does) => does.zooms(0),
}
const LETTERS: Readonly<Record<string, Does>> = { f: (does) => does.finds(), l: (does) => does.writes() }
/** What a key is for; null where it isn't the browser's. Pure. */
export function keyOf({ key, ctrlKey, metaKey, altKey, shiftKey }: Pressed): Does | null {
  const isWith = ctrlKey || metaKey
  if (key === 'Escape') return (does) => does.rests()
  if (altKey) return isWith ? null : (ALT[key] ?? null)
  if (!isWith) return null
  return SIZES[key] ?? (shiftKey ? null : (LETTERS[key.toLowerCase()] ?? null))
}
export function listens(does: Keys): () => void {
  const pressed = (e: KeyboardEvent) => {
    const is = keyOf(e)
    if (!is) return
    if (e.key !== 'Escape') {
      e.preventDefault()
      e.stopPropagation()
    }
    is(does)
  }
  document.addEventListener('keydown', pressed, true)
  return () => document.removeEventListener('keydown', pressed, true)
}
