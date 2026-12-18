// Viewer-local state (architecture 04 §2, 13 §3): one person's lens and unsent drafts in one project.
// It never becomes a project mutation, so changing it cannot move another person's view or retask work.
// Lens and non-chat drafts are kept per viewer/project on this device. The chat's draft is kept in the tab only
// (useViewerState, held-in-tab.ts): a reload finds it, another tab or account never does (drafts-survive-reload.md).

import { DRAFT_MOST } from '../../app/held-in-tab.ts'
import { NEXT } from '../../app/next.ts'
import { EMPTY_ROOM_DRAFT, type RoomDraft, type RoomDraftTarget } from '../conversation/room-draft.ts'

export const LENSES = ['converse', 'explore', 'build'] as const
export type Lens = (typeof LENSES)[number]

export interface ViewerState {
  lens: Lens
  /** Unsent text per lens. Kept until the viewer clears it; server events never touch it. */
  drafts: Partial<Record<Lens, string>>
  roomDraft?: RoomDraft
}

export type ViewerAction =
  | { type: 'lens'; lens: Lens }
  | { type: 'draft'; lens: Lens; text: string }
  | { type: 'roomDraft'; draft: RoomDraft; expected?: RoomDraft }
  /** Another viewer (or project) at the same page: their stored state, whole. */
  | { type: 'load'; state: ViewerState }

export const INITIAL_VIEWER_STATE: ViewerState = { lens: 'converse', drafts: {} }

/**
 * The lenses a project's Studio offers: Converse alone outside the vision flag, where Explore and Build would only say
 * they are coming; every lens under it (docs/plans/prod-honesty.md, as route.ts `viewsShown`). Where the Violet pilot
 * is on, Build is offered too: it is the pilot's Studio loop (VP-08).
 */
export const lensesShown = (vision: boolean, next = NEXT): readonly Lens[] =>
  vision ? LENSES : next ? ['converse', 'build'] : ['converse']

/** The lens shown for a stored or linked one: itself when offered, else Converse. The stored choice is kept. */
export const shownLens = (lens: Lens, vision: boolean): Lens => (lensesShown(vision).includes(lens) ? lens : 'converse')

const isLens = (value: unknown): value is Lens => LENSES.some((l) => l === value)

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  if (action.type === 'load') return action.state
  if (action.type === 'lens') return action.lens === state.lens ? state : { ...state, lens: action.lens }
  if (action.type === 'roomDraft') {
    if (action.expected && (state.roomDraft ?? EMPTY_ROOM_DRAFT) !== action.expected) return state
    return { ...state, roomDraft: action.draft }
  }
  const drafts = { ...state.drafts }
  if (action.text === '') delete drafts[action.lens]
  else drafts[action.lens] = action.text
  return { ...state, drafts }
}

/**
 * Signing out forgets every view's unsent words on this device, whoever's, and keeps each view's lens: words written
 * and not sent are personal, which lens was open is not (terms-privacy.md; Codex P1 on #366). True when a view held
 * unsent words, so the sign-in says they were cleared only when some were.
 */
export function forgetViewerDrafts(store: Storage = localStorage): boolean {
  let went = false
  try {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter(
      (k): k is string => k?.startsWith('sophia.viewer.v1.') === true,
    )
    for (const key of keys) {
      const { lens, drafts } = readViewerState(store.getItem(key))
      store.setItem(key, JSON.stringify({ lens, drafts: {} }))
      if (Object.values(drafts).some((text) => text.trim() !== '')) went = true
    }
  } catch {
    // Storage refused: there is nothing kept to forget.
  }
  return went
}

/**
 * Whose the state rendered is: the key it was loaded for, and the state a load for it handed the reducer, until a
 * render shows that state (null once it has, or for the state the view started with).
 */
export interface StateOwner {
  key: string
  loaded: ViewerState | null
}

/**
 * Whether the state rendered under `key` is that key's to keep (drafts-survive-reload.md): the owner as it stands once
 * it is, or null while it is still another viewer's or project's (the key moved and nothing was loaded for it, or the
 * load is not rendered yet), so one viewer's words are never written under another's key.
 */
export function ownedBy(owner: StateOwner, key: string, state: ViewerState): StateOwner | null {
  if (owner.key !== key) return null
  if (owner.loaded === null) return owner
  return owner.loaded === state ? { key, loaded: null } : null
}

/** Storage key: per viewer and project, so two people on one browser never share a view. */
export const viewerKey = (viewer: string, projectId: string) => `sophia.viewer.v1.${viewer}.${projectId}`

function parseObject(raw: string | null): object | null {
  try {
    const parsed: unknown = raw === null ? null : JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? parsed : null
  } catch {
    return null
  }
}

/** Only known lenses with string text; anything else stored under `drafts` is dropped. */
function readDrafts(value: unknown): ViewerState['drafts'] {
  const drafts: ViewerState['drafts'] = {}
  if (typeof value !== 'object' || value === null) return drafts
  for (const [key, text] of Object.entries(value))
    if (isLens(key) && key !== 'converse' && typeof text === 'string') drafts[key] = text
  return drafts
}

/** Whatever was stored, read defensively: a malformed or foreign value yields the initial state. */
export function readViewerState(raw: string | null): ViewerState {
  const parsed = parseObject(raw)
  if (!parsed) return INITIAL_VIEWER_STATE
  return {
    lens: 'lens' in parsed && isLens(parsed.lens) ? parsed.lens : INITIAL_VIEWER_STATE.lens,
    drafts: readDrafts('drafts' in parsed ? parsed.drafts : null),
  }
}

/** The chat's draft is the tab's (useViewerState); only the other lens drafts are device conveniences. */
export function storedViewerState(state: ViewerState): ViewerState {
  const { converse: _chat, ...drafts } = state.drafts
  return { lens: state.lens, drafts }
}

function readRoomTarget(value: unknown): RoomDraftTarget | null {
  if (typeof value !== 'object' || value === null) return null
  const valueByKey: Record<string, unknown> = Object.fromEntries(Object.entries(value))
  const { recipient, replyTo, exchangeId, inputEpoch } = valueByKey
  if (recipient === 'room' && (typeof replyTo === 'string' || replyTo === null)) return { recipient, replyTo }
  if (recipient !== 'sophia') return null
  if (exchangeId === null && inputEpoch === null) return { recipient, exchangeId, inputEpoch }
  if (typeof exchangeId !== 'string' || typeof inputEpoch !== 'number') return null
  return Number.isSafeInteger(inputEpoch) ? { recipient, exchangeId, inputEpoch } : null
}

export function readRoomDraft(value: unknown): RoomDraft | null {
  const text = value && typeof value === 'object' && 'text' in value ? value.text : value
  if (typeof text !== 'string' || text.trim() === '' || text.length > DRAFT_MOST) return null
  const target = value && typeof value === 'object' && 'target' in value ? readRoomTarget(value.target) : null
  return { text, target }
}

/** The lens an address names (`?lens=explore`), or null: none, or not a lens. */
export function lensInAddress(search: string): Lens | null {
  const value = new URLSearchParams(search).get('lens')
  return isLens(value) ? value : null
}

/**
 * The address's search with the lens in it, Converse too: an address without one is no claim (the stored lens
 * stands), so a link that shows Converse must say so (Codex on #242). Null takes the lens out: nothing shows one.
 */
/**
 * The lens of one address carried into another search: an address normalized (a legacy or trailing-slash path) keeps
 * the lens a shared link named (Codex on #242).
 */
export const lensKept = (from: string, into: string): string => withLensInAddress(into, lensInAddress(from))

/**
 * What an address says of its lens, for whose it is: the path and the lens alone, so a report opened over it since
 * (its own parameters, pushed by the viewer) does not make it another address (Codex on #242).
 */
export const lensAddress = (pathname: string, search: string): string =>
  `${pathname}${withLensInAddress('', lensInAddress(search))}`

export function withLensInAddress(search: string, lens: Lens | null): string {
  const params = new URLSearchParams(search)
  if (lens === null) params.delete('lens')
  else params.set('lens', lens)
  const out = params.toString()
  return out ? `?${out}` : ''
}

/** Whose lens the address carries, kept for the tab (sessionStorage): the viewer's key and the address it wrote. */
export const LENS_FOR_KEY = 'sophia.lens-for.v2'

/** What the tab remembers: the key of the shell that wrote the address, and that address (path and search). */
export interface LensWrite {
  key: string
  address: string
}

/** The remembered write, read defensively: anything else is none (a link opened fresh). */
export function readLensWrite(raw: string | null): LensWrite | null {
  const parsed = parseObject(raw)
  if (!parsed || !('key' in parsed) || !('address' in parsed)) return null
  const { key, address } = parsed
  return typeof key === 'string' && typeof address === 'string' ? { key, address } : null
}

/**
 * The lens the address names, where it is this viewer's to read: a link opened fresh (nothing written in this tab),
 * an address written for this key, or an address other than the one written (a link followed since: another
 * project's, a pasted one; Codex on #242). Another subject at the very address the last one left reads none, and their
 * own stored state stands (app-auth.spec, «resets for another subject»).
 */
export function addressLensFor(
  key: string,
  here: { pathname: string; search: string },
  wrote: LensWrite | null,
): Lens | null {
  const named = lensInAddress(here.search)
  if (!named) return null
  const left = wrote !== null && wrote.key !== key && wrote.address === lensAddress(here.pathname, here.search)
  return left ? null : named
}
