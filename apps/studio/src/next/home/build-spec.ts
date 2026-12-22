// A candidate as the specs the surface renders (04 sections 2 and 6), built by code. Pure, and free of zod and
// json-render: it uses the shapes the validator exports. Every spec built here passes `validateSpec` (tested).
import type { ActionName } from '../surface/actions.ts'
import type { SurfaceElement, SurfaceSpec } from '../surface/validate.ts'
import type { Candidate, CandidateKind } from './candidates.ts'
import { LIMITS } from '../surface/catalog.ts'
import { fitted, NO_LABEL, NO_TILE, safeParts, safeScope } from './spec-words.ts'
import { NOTHING } from './sentence-view.ts'
import { asideFor } from './aside-words.ts'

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

/**
 * Every card has a larger view (design 02 section 1.5): pressing it brings it forward with all it holds. The card itself
 * may show less (a pill shows one press and no tiles); the larger view never does.
 */
export const hasFocus = (_c: Candidate): boolean => true

interface Built {
  ids: string[]
  elements: Record<string, SurfaceElement>
}

const sentence = (c: Candidate): SurfaceElement =>
  el('Sentence', { parts: safeParts(c.sentence, NOTHING), icon: ICON[c.kind] })
const scopeLine = (c: Candidate): SurfaceElement =>
  el('ScopeLine', { scope: safeScope(c.scope), state: safeState(c.state), due: null })

/** The state's words made safe and within their limit; the tone is the candidate's. */
const safeState = (state: Candidate['state']): Candidate['state'] =>
  state && { tone: state.tone, words: fitted(state.words, LIMITS.stateWords, 'Waiting') }

/** The people in the room and the private aside, when the candidate has them: what a body holds after its lines. */
function extras(c: Candidate, prefix: string, aside: string | null): Built {
  const elements: Record<string, SurfaceElement> = {}
  const given = c.people?.names ?? []
  const names = given.map((n) => fitted(n, LIMITS.personName, '')).filter((n) => n !== '')
  const shown = names.slice(0, LIMITS.peopleShown)
  if (shown.length > 0) {
    // A name that cannot be said is still a person: counted with the rest.
    const more = Math.min(999, (c.people?.more ?? 0) + given.length - shown.length)
    elements[`${prefix}p`] = el('People', { names: shown, more })
  }
  const said = aside === null ? '' : fitted(aside, LIMITS.asideText, '')
  if (said !== '') elements[`${prefix}a`] = el('Aside', { text: said })
  return { ids: Object.keys(elements), elements }
}

/** A card's body: the sentence, who can see it, then the people and the aside. */
function cardBody(c: Candidate, prefix: string, aside: string | null): Built {
  const more = extras(c, prefix, aside)
  return {
    ids: [`${prefix}s`, `${prefix}l`, ...more.ids],
    elements: { [`${prefix}s`]: sentence(c), [`${prefix}l`]: scopeLine(c), ...more.elements },
  }
}

/** A focus view's body: its title is the sentence, so the body starts at who can see it. */
function focusBody(c: Candidate, prefix: string, aside: string | null): Built {
  const more = extras(c, prefix, aside)
  return { ids: [`${prefix}l`, ...more.ids], elements: { [`${prefix}l`]: scopeLine(c), ...more.elements } }
}

/**
 * Up to two tiles and two pills, in the order the candidate gives them (pills: the primary last, as the design draws).
 * `whole` is the larger view, which holds every press. A card itself shows its one primary press: a second press
 * beside it on a narrow card broke its label over three lines, and the card's whole face already opens the larger
 * view where that press stands. A pill card shows no tiles either.
 */
function parts(c: Candidate, prefix: string, whole: boolean, here = false) {
  const elements: Record<string, SurfaceElement> = {}
  const slim = c.weight === 'pill' && !whole
  const tiles = (slim ? [] : c.evidence.slice(0, LIMITS.tiles)).map((t, i) => {
    const id = `${prefix}t${i + 1}`
    elements[id] = el(
      'Tile',
      {
        label: fitted(t.label, LIMITS.tileLabel, NO_TILE),
        sub: fitted(t.sub, LIMITS.tileSub, NO_TILE),
        kind: t.kind ?? TILE_KIND[c.kind] ?? 'report',
      },
      bind(t.opens, 'open'),
    )
    return id
  })
  const offered = c.actions.slice(0, LIMITS.pills)
  const shown = !whole && offered.some((a) => a.primary) ? offered.filter((a) => a.primary).slice(0, 1) : offered
  const pills = shown
    .toSorted((a, b) => Number(a.primary) - Number(b.primary))
    .map((a, i) => {
      const id = `${prefix}b${i + 1}`
      elements[id] = el(
        'PillButton',
        { label: fitted(a.label, LIMITS.pillLabel, NO_LABEL), primary: a.primary, busy: busy(prefix) },
        // A decision that can be answered here opens its choices, not the page its record lives on.
        bind(here && c.kind === 'decision' && a.name === 'openRecord' ? 'openFocus' : a.name, 'press'),
      )
      return id
    })
  return { elements, tiles, pills }
}

export interface SpecOptions {
  /** `lead` changes the size, never the meaning. */
  lead: boolean
  /** The private aside (aside-words.ts), or null. */
  aside?: string | null
  /** Whether a decision's press opens it here (Home over the project's model). */
  here?: boolean
}

/** The card for one candidate. */
export function specFor(c: Candidate, options: SpecOptions): SurfaceSpec {
  const root = 'c1'
  const b = cardBody(c, root, options.aside ?? null)
  const p = parts(c, root, false, options.here)
  return {
    root,
    state: { busy: { [root]: false } },
    elements: {
      [root]: el(
        'Card',
        { candidateId: c.id, weight: c.weight, lead: options.lead, source: c.source },
        { slots: { body: b.ids, evidence: p.tiles, actions: p.pills }, ...bind('openFocus', 'open') },
      ),
      ...b.elements,
      ...p.elements,
    },
  }
}

/** The larger view of a candidate: everything the record gives, and every press. */
export function focusFor(c: Candidate, aside: string | null = null): SurfaceSpec {
  const root = 'f1'
  const b = focusBody(c, root, aside)
  const p = parts(c, root, true)
  const title = safeParts(c.sentence, NOTHING)
    .map((x) => x.text)
    .join('')
  return {
    root,
    state: { busy: { [root]: false } },
    elements: {
      [root]: el(
        'FocusView',
        { candidateId: c.id, title: fitted(title, LIMITS.focusTitle, NOTHING) },
        { slots: { body: b.ids, evidence: p.tiles, actions: p.pills }, ...bind('closeFocus', 'close') },
      ),
      ...b.elements,
      ...p.elements,
    },
  }
}

/**
 * Every spec for the candidates in front: each card, and its focus view after it. `everyone` is all the person's
 * candidates, in front or waiting: the lead's private aside is counted from it. `here`: a decision is answered here.
 */
export function specsFor(
  candidates: readonly Candidate[],
  leadId: string | null,
  everyone: readonly Candidate[] = candidates,
  here = false,
): SurfaceSpec[] {
  return candidates.flatMap((c) => {
    const lead = c.id === leadId
    const aside = lead ? asideFor(c, everyone) : null
    return [specFor(c, { lead, aside, here }), focusFor(c, aside)]
  })
}
