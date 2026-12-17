// A candidate as the specs the surface renders (04 sections 2 and 6), built by code. Pure, and free of zod and
// json-render: it uses the shapes the validator exports. Every spec built here passes `validateSpec` (tested).
import type { ActionName } from '../surface/actions.ts'
import type { SurfaceElement, SurfaceSpec } from '../surface/validate.ts'
import type { Candidate, CandidateKind } from './candidates.ts'
import { isPlain } from './to-candidates.ts'

type Icon = 'decision' | 'permission' | 'guest' | 'reply' | 'mention' | 'version' | 'build' | 'room'

const ICON: Readonly<Record<CandidateKind, Icon>> = {
  decision: 'decision',
  permission: 'permission',
  guest: 'guest',
  reply: 'reply',
  mention: 'mention',
  'version-ready': 'version',
  'approval-wanted': 'version',
  'build-stage': 'build',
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
export const hasFocus = (c: Candidate): boolean => c.kind === 'approval-wanted' && !isPlain(c)

function body(c: Candidate, prefix: string): { ids: string[]; elements: Record<string, SurfaceElement> } {
  const s = `${prefix}s`
  const l = `${prefix}l`
  return {
    ids: [s, l],
    elements: {
      [s]: el('Sentence', {
        parts: c.sentence.map((p) => (p.strong ? { text: p.text, strong: true } : { text: p.text })),
        icon: isPlain(c) ? null : ICON[c.kind],
      }),
      [l]: el('ScopeLine', { scope: c.scope, state: c.state, due: null }),
    },
  }
}

/** Up to two tiles and two pills, in the order the candidate gives them (pills: the primary last, as the design draws). */
function parts(c: Candidate, prefix: string) {
  const elements: Record<string, SurfaceElement> = {}
  const tiles = c.evidence.slice(0, 2).map((t, i) => {
    const id = `${prefix}t${i + 1}`
    elements[id] = el(
      'Tile',
      { label: t.label, sub: t.sub, kind: TILE_KIND[c.kind] ?? 'report' },
      bind(t.opens, 'open'),
    )
    return id
  })
  const pills = c.actions
    .slice(0, 2)
    .toSorted((a, b) => Number(a.primary) - Number(b.primary))
    .map((a, i) => {
      const id = `${prefix}b${i + 1}`
      elements[id] = el('PillButton', { label: a.label, primary: a.primary, busy: busy(prefix) }, bind(a.name, 'press'))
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
          title: c.sentence
            .map((x) => x.text)
            .join('')
            .slice(0, 120),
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
