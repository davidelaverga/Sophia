// A candidate as the specs the surface renders (04 sections 2 and 6), built by code. Pure, and free of zod and
// json-render: it uses the shapes the validator exports. Every spec built here passes `validateSpec` (tested).
import type { ActionName } from '../surface/actions.ts'
import type { SurfaceElement, SurfaceSpec } from '../surface/validate.ts'
import type { Candidate, CandidateKind } from './candidates.ts'
import { LIMITS } from '../surface/catalog.ts'
import { fitted, NO_LABEL, NO_TILE, safeParts, safeScope } from './spec-words.ts'
import { NOTHING } from './sentence-view.ts'

type Icon = 'decision' | 'permission' | 'guest' | 'reply' | 'mention' | 'version' | 'build' | 'room'

const ICON: Readonly<Record<CandidateKind, Icon | null>> = {
  decision: 'decision',
  permission: 'permission',
  guest: 'guest',
  reply: 'reply',
  mention: 'mention',
  'version-ready': 'version',
  'approval-wanted': 'version',
  'build-stage': 'build',
  other: null,
  'room-live': 'room',
}

const TILE_KIND: Readonly<Record<string, 'report' | 'transcript' | 'request' | 'version'>> = {
  decision: 'request',
  permission: 'request',
  'version-ready': 'version',
  'approval-wanted': 'version',
}

const el = (type: string, props: Record<string, unknown>, extra: Partial<SurfaceElement> = {}): SurfaceElement => ({
  type,
  props,
  children: [],
  ...extra,
})
const bind = (action: ActionName, event: string): Pick<SurfaceElement, 'on'> => ({ on: { [event]: { action } } })
const busy = (id: string) => ({ $bindState: `/busy/${id}` })

/** The kinds that have a larger view (04 section 3): an approval opens as a focus view, the needs open at their record. */
export const hasFocus = (c: Candidate): boolean => c.kind === 'approval-wanted'

function body(c: Candidate, prefix: string): { ids: string[]; elements: Record<string, SurfaceElement> } {
  const s = `${prefix}s`
  const l = `${prefix}l`
  return {
    ids: [s, l],
    elements: {
      [s]: el('Sentence', { parts: safeParts(c.sentence, NOTHING), icon: ICON[c.kind] }),
      [l]: el('ScopeLine', { scope: safeScope(c.scope), state: safeState(c.state), due: null }),
    },
  }
}

/** The state's words made safe and within their limit; the tone is the candidate's. */
const safeState = (state: Candidate['state']): Candidate['state'] =>
  state && { tone: state.tone, words: fitted(state.words, LIMITS.stateWords, 'Waiting') }

/** Up to two tiles and two pills, in the order the candidate gives them (pills: the primary last, as the design draws). */
function parts(c: Candidate, prefix: string) {
  const elements: Record<string, SurfaceElement> = {}
  const tiles = c.evidence.slice(0, 2).map((t, i) => {
    const id = `${prefix}t${i + 1}`
    elements[id] = el(
      'Tile',
      {
        label: fitted(t.label, LIMITS.tileLabel, NO_TILE),
        sub: fitted(t.sub, LIMITS.tileSub, NO_TILE),
        kind: TILE_KIND[c.kind] ?? 'report',
      },
      bind(t.opens, 'open'),
    )
    return id
  })
  const pills = c.actions
    .slice(0, 2)
    .toSorted((a, b) => Number(a.primary) - Number(b.primary))
    .map((a, i) => {
      const id = `${prefix}b${i + 1}`
      elements[id] = el(
        'PillButton',
        { label: fitted(a.label, LIMITS.pillLabel, NO_LABEL), primary: a.primary, busy: busy(prefix) },
        bind(a.name, 'press'),
      )
      return id
    })
  return { elements, tiles, pills }
}

/** The card for one candidate. `lead` changes the size, never the meaning. */
export function specFor(c: Candidate, options: { lead: boolean }): SurfaceSpec {
  const root = 'c1'
  const b = body(c, root)
  const p = parts(c, root)
  return {
    root,
    state: { busy: { [root]: false } },
    elements: {
      [root]: el(
        'Card',
        { candidateId: c.id, weight: c.weight, lead: options.lead, source: c.source },
        {
          slots: { body: b.ids, evidence: p.tiles, actions: p.pills },
          ...(hasFocus(c) ? bind('openFocus', 'open') : {}),
        },
      ),
      ...b.elements,
      ...p.elements,
    },
  }
}

/** The larger view of a candidate, for the kinds that have one; null for the others. */
export function focusFor(c: Candidate): SurfaceSpec | null {
  if (!hasFocus(c)) return null
  const root = 'f1'
  const b = body(c, root)
  const p = parts(c, root)
  return {
    root,
    state: { busy: { [root]: false } },
    elements: {
      [root]: el(
        'FocusView',
        {
          candidateId: c.id,
          title: fitted(
            safeParts(c.sentence, NOTHING)
              .map((x) => x.text)
              .join(''),
            LIMITS.focusTitle,
            NOTHING,
          ),
        },
        { slots: { body: b.ids, evidence: p.tiles, actions: p.pills }, ...bind('closeFocus', 'close') },
      ),
      ...b.elements,
      ...p.elements,
    },
  }
}

/** Every spec for a list of candidates: each card, and a focus view after the card it belongs to. */
export function specsFor(candidates: readonly Candidate[], leadId: string | null): SurfaceSpec[] {
  return candidates.flatMap((c) => {
    const focus = focusFor(c)
    return [specFor(c, { lead: c.id === leadId }), ...(focus ? [focus] : [])]
  })
}
