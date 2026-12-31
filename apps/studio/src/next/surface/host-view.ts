// The host's words, pure (contract 04 sections 3 and 6): what shows when a spec cannot, and what a press says while it is sent and after. Which specs become
// cards is decide-surface.ts's: that reads them with the validator, which a plain list has no need of. No React and no json-render here.
import { ACTIONS } from './actions.ts'
import { EVIDENCE_WORDS } from './components/card-view.ts'
import { scopeWords, stateWords } from './components/scope-view.ts'
import type { Evidence } from './components/card-view.ts'
import type { Scope, StateFacts } from './components/scope-view.ts'
import type { ActionName } from './actions.ts'
import type { SurfaceSpec } from './validate.ts'
import { NO_SENTENCE, NO_SCOPE, NOT_SERVED } from './host-words.ts'

export * from './host-words.ts'

/** What the host knows of one candidate; only `id` is required. Everything the plain list says comes from here. */
export interface SurfaceCandidate {
  readonly id: string
  /** What it is, for the sheet that dresses it. */
  readonly kind?: string
  readonly sentence?: readonly { readonly text: string; readonly strong?: true | undefined }[]
  readonly scope?: Scope
  readonly state?: StateFacts | null
  readonly source?: Evidence
  /** The candidate's evidence; the plain list says someone's own words (a `quote`), which no sentence holds. */
  readonly evidence?: readonly { readonly label: string; readonly kind?: string | undefined }[]
  /** The candidate's own actions: what the plain list offers as buttons, with the behaviour of the pills. */
  readonly actions?: readonly { readonly name: ActionName; readonly label: string; readonly primary?: boolean }[]
}

// ---- Words -----------------------------------------------------------------------------------------------------

/** The evidence label as it is shown: live, replayed or simulated; a candidate that says nothing is not called live. */
export const evidenceWords = (source: Evidence | undefined): string => EVIDENCE_WORDS[source ?? 'simulated']

// ---- The plain row ---------------------------------------------------------------------------------------------

export interface PlainRowFacts {
  readonly id: string
  readonly sentence: string
  readonly parts: readonly { readonly text: string; readonly strong?: true | undefined }[]
  readonly scope: string
  readonly state: string | null
  readonly evidence: string
  /** Someone's own words on this candidate, already in quotes, or null. */
  readonly quote: string | null
  readonly actions: readonly { readonly name: ActionName; readonly label: string; readonly primary: boolean }[]
}

/** One candidate as the plain list says it: only from the candidate, never from a spec. */
export function plainRow(candidate: SurfaceCandidate): PlainRowFacts {
  const parts = candidate.sentence && candidate.sentence.length > 0 ? candidate.sentence : [{ text: NO_SENTENCE }]
  return {
    id: candidate.id,
    sentence: parts.map((p) => p.text).join(''),
    parts,
    scope: candidate.scope ? scopeWords(candidate.scope) : NO_SCOPE,
    state: stateWords(candidate.state ?? null),
    evidence: evidenceWords(candidate.source),
    quote: candidate.evidence?.find((t) => t.kind === 'quote')?.label ?? null,
    actions: (candidate.actions ?? []).map((a) => ({ name: a.name, label: a.label, primary: a.primary === true })),
  }
}

// ---- What a press says -----------------------------------------------------------------------------------------

/** The words for an action that cannot run: unserved in the pilot. Null when it can be asked. */
export const unservedWords = (action: ActionName): string | null => (ACTIONS[action].served ? null : NOT_SERVED)

/** The evidence label a card's own spec says it has; a spec that says nothing readable is called simulated, never live. */
export function sourceOf(spec: SurfaceSpec): Evidence {
  const source = spec.elements[spec.root]?.props['source']
  return source === 'live' || source === 'replayed' || source === 'simulated' ? source : 'simulated'
}
