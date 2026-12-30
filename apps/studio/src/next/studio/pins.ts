// The Studio loop's comment pins (VP-08). A pin is a comment addressed to one element of one render of one version:
// `{versionId, outputChecksum, elementId}`. Against the version on screen it is here, elsewhere or stale, and that is
// said in words: a pin is never moved to another version or another render on its own. Pure; the pins are kept on the
// device through a small store a test can replace.

export interface Pin {
  readonly id: string
  readonly versionId: string
  /** The checksum of the rendered output the comment was made on (the version's entry SHA-256). */
  readonly outputChecksum: string
  readonly elementId: string
  readonly words: string
  readonly author: string
  /** When it was pinned, ISO. */
  readonly at: string
}

/** What is on screen: one version, in one render. */
export interface Viewed {
  readonly versionId: string
  readonly outputChecksum: string
}

/** Here: this version in this render. Elsewhere: another version. Stale: this version, but not the render commented on. */
export type Place = 'here' | 'elsewhere' | 'stale'

export function placeOf(pin: Pick<Pin, 'versionId' | 'outputChecksum'>, viewed: Viewed): Place {
  if (pin.versionId !== viewed.versionId) return 'elsewhere'
  return pin.outputChecksum === viewed.outputChecksum ? 'here' : 'stale'
}

export const PIN_WORDS_MOST = 500
export const PINS_MOST = 200
const ID_MOST = 200

/** Words a pin may carry: something, and no more than a PinNote shows. */
export const pinWordsAllowed = (words: string): boolean => {
  const said = words.trim()
  return said.length > 0 && said.length <= PIN_WORDS_MOST
}

export interface Numbered {
  readonly pin: Pin
  /** Its number, by the order pinned: it never changes with the version on screen. */
  readonly index: number
  readonly place: Place
}

/** Every pin with its number and its place against what is on screen, oldest first. */
export const numbered = (pins: readonly Pin[], viewed: Viewed): Numbered[] =>
  pins.map((pin, at) => ({ pin, index: at + 1, place: placeOf(pin, viewed) }))

/** The pins a marker is drawn for: only those made on exactly what is on screen. */
export const drawn = (all: readonly Numbered[]): Numbered[] => all.filter((n) => n.place === 'here')

/** The pins a new version is asked from: those on the version on screen, in this render. A stale one is left out. */
export const askedFrom = (pins: readonly Pin[], viewed: Viewed): Pin[] =>
  pins.filter((pin) => placeOf(pin, viewed) === 'here')

/** «on B1», and for a render that has changed since, that it has. */
export function placeWords(place: Place, label: string): string {
  return place === 'stale' ? `on ${label} · stale` : `on ${label}`
}

export const STALE_NOTE = 'Made on an earlier render of this version. It has not been moved: check it still applies.'

export const PINS_KEY = 'sophia.next.studio.pins.v1'
/** One account's pins on one design of one project: another account on this browser, project or design never reads them. */
export const pinsKey = (account: string, projectId: string, sessionId: string): string =>
  `${PINS_KEY}.${account}.${projectId}.${sessionId}`

/** Whether there is room for one more: asked before a comment is sent, so none is sent that could not be pinned. */
export const pinsFull = (pins: readonly Pin[]): boolean => pins.length >= PINS_MOST

const short = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= ID_MOST

function readPin(value: unknown): Pin | null {
  if (typeof value !== 'object' || value === null) return null
  const get = (key: string): unknown => Reflect.get(value, key)
  const [id, versionId, outputChecksum, elementId, author, at] = [
    get('id'),
    get('versionId'),
    get('outputChecksum'),
    get('elementId'),
    get('author'),
    get('at'),
  ]
  const words = get('words')
  if (!short(id) || !short(versionId) || !short(outputChecksum) || !short(elementId) || !short(author)) return null
  if (typeof words !== 'string' || !pinWordsAllowed(words) || !short(at) || Number.isNaN(Date.parse(at))) return null
  return { id, versionId, outputChecksum, elementId, words, author, at }
}

/** What the device kept, read defensively: anything unreadable is left out, and a second pin of one id is not a pin. */
export function readPins(raw: string | null): Pin[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const out: Pin[] = []
  for (const value of parsed.slice(0, PINS_MOST)) {
    const pin = readPin(value)
    if (!pin || seen.has(pin.id)) continue
    seen.add(pin.id)
    out.push(pin)
  }
  return out
}

/** The pins with one more, unless it is not a pin or there is no room. */
export function withPin(pins: readonly Pin[], pin: Pin): Pin[] {
  if (pins.length >= PINS_MOST || pins.some((p) => p.id === pin.id) || !readPin(pin)) return [...pins]
  return [...pins, pin]
}

/** The two ends of the browser's storage the pins use. */
export type Keeping = Pick<Storage, 'getItem' | 'setItem'>

export function loadPins(store: Keeping | null, key: string): Pin[] {
  try {
    return readPins(store?.getItem(key) ?? null)
  } catch {
    return []
  }
}

/** Whether the device kept them: a storage that refuses keeps the pins for this page only, and the page says so. */
export function keepPins(store: Keeping | null, key: string, pins: readonly Pin[]): boolean {
  try {
    if (!store) return false
    store.setItem(key, JSON.stringify(pins))
    return true
  } catch {
    return false
  }
}
