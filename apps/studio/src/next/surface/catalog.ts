// The surface catalog: the twelve components a spec may use (contract 04 section 2), as json-render's catalog so that
// @json-render/react can build a registry from it later. This is the one file in the pilot that reads by zod.
export { READS } from './no-eval.ts'
import { defineCatalog } from '@json-render/core'
import { schema } from '@json-render/react/schema'
import { z } from 'zod'
import { ACTIONS } from './actions.ts'
import type { ActionName } from './actions.ts'

export const CARD_WEIGHTS = ['pill', 'sentence', 'media', 'action'] as const
export const CARD_SOURCES = ['live', 'replayed', 'simulated'] as const
export const ICON_NAMES = ['decision', 'permission', 'guest', 'reply', 'mention', 'version', 'build', 'room'] as const
export const TONES = ['ok', 'wait', 'stop'] as const
export const TILE_KINDS = ['report', 'transcript', 'request', 'version', 'time', 'asked', 'quote'] as const
export const STAGE_STATES = ['done', 'now', 'next', 'unknown'] as const
export const CHANGE_LEVELS = ['component', 'section', 'page'] as const

/** The limits the validator reports on, in one place. */
export const LIMITS = {
  sentenceCharacters: 160,
  pills: 2,
  tiles: 2,
  elements: 200,
  /** A PillButton's label, a ScopeLine's project title and state words, a Tile's label and sub, a FocusView's title. */
  pillLabel: 40,
  scopeTitle: 80,
  stateWords: 80,
  tileLabel: 80,
  tileSub: 120,
  focusTitle: 160,
  /** An Aside's words, a person's name in People, and how many People shows by name. */
  asideText: 200,
  personName: 40,
  peopleShown: 4,
  candidateId: 120,
} as const

const words = (max: number) => z.string().min(1).max(max)
const id = z.string().min(1).max(LIMITS.candidateId)

const partSchema = z.strictObject({ text: z.string().min(1), strong: z.literal(true).optional() })
const scopeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('private') }),
  z.strictObject({
    kind: z.literal('project'),
    title: words(LIMITS.scopeTitle),
    sharedWith: z.number().int().min(0).max(10_000),
  }),
])
const stateSchema = z.strictObject({ tone: z.enum(TONES), words: words(LIMITS.stateWords) })
const stageSchema = z.strictObject({
  name: words(80),
  state: z.enum(STAGE_STATES),
  at: z.string().max(40).nullable(),
})
const groupSchema = z.strictObject({
  level: z.enum(CHANGE_LEVELS),
  name: words(80),
  changes: z.array(words(200)).max(30),
})

interface ComponentDef {
  readonly props: z.ZodType
  readonly slots: string[]
  readonly events: string[]
  readonly description: string
}

const SLOTS = ['body', 'evidence', 'actions']

export const COMPONENT_NAMES = [
  'Card',
  'Sentence',
  'ScopeLine',
  'Tile',
  'Media',
  'PillButton',
  'FocusView',
  'StageList',
  'ChangeList',
  'PinNote',
  'Aside',
  'People',
] as const
export type ComponentName = (typeof COMPONENT_NAMES)[number]

const isComponentName = (type: string): type is ComponentName => (COMPONENT_NAMES as readonly string[]).includes(type)

const DEFS = {
  Card: {
    props: z.strictObject({
      candidateId: id,
      weight: z.enum(CARD_WEIGHTS),
      lead: z.boolean(),
      source: z.enum(CARD_SOURCES),
    }),
    slots: SLOTS,
    events: ['open'],
    description:
      'The one top-level card on Home: a Sentence and a ScopeLine in body, up to two Tiles as evidence, up to two PillButtons as actions.',
  },
  Sentence: {
    props: z.strictObject({ parts: z.array(partSchema).min(1).max(12), icon: z.enum(ICON_NAMES).nullable() }),
    slots: [],
    events: [],
    description: 'One sentence of at most 160 characters in parts, with strong words marked and an optional icon.',
  },
  ScopeLine: {
    props: z.strictObject({ scope: scopeSchema, state: stateSchema.nullable(), due: z.string().max(60).nullable() }),
    slots: [],
    events: [],
    description: 'Who can see this card, its state in words and when it is due; required in every Card and FocusView.',
  },
  Tile: {
    props: z.strictObject({ label: words(LIMITS.tileLabel), sub: words(LIMITS.tileSub), kind: z.enum(TILE_KINDS) }),
    slots: [],
    events: ['open'],
    description:
      'One piece of evidence (a report, transcript, request or version) that opens its record; at most two per card.',
  },
  Media: {
    props: z.strictObject({ artifactId: id, versionId: id, alt: words(200), caption: z.string().max(200).nullable() }),
    slots: [],
    events: [],
    description: 'A verified artifact image of one version, shown with its alternative text and an optional caption.',
  },
  PillButton: {
    props: z.strictObject({ label: words(LIMITS.pillLabel), primary: z.boolean(), busy: z.boolean() }),
    slots: [],
    events: ['press'],
    description: 'A button that asks for one named action; busy may be bound to state; at most two per card.',
  },
  FocusView: {
    props: z.strictObject({ candidateId: id, title: words(LIMITS.focusTitle) }),
    slots: SLOTS,
    events: ['close'],
    description:
      'The card expanded in place with its body, evidence and actions; Esc closes it and focus returns to the card.',
  },
  StageList: {
    props: z.strictObject({ stages: z.array(stageSchema).min(1).max(12) }),
    slots: [],
    events: [],
    description: 'The Build report as stages that are done, now, next or unknown; unknown reads as not confirmed.',
  },
  ChangeList: {
    props: z.strictObject({ groups: z.array(groupSchema).min(1).max(12) }),
    slots: [],
    events: ['openChange'],
    description: 'What changed in a version, grouped from component up to section and page.',
  },
  PinNote: {
    props: z.strictObject({
      index: z.number().int().min(1).max(999),
      text: words(500),
      author: words(80),
      versionLabel: words(40),
      resolved: z.boolean(),
    }),
    slots: [],
    events: ['select'],
    description: 'A comment pinned to an element of a version; resolved may be bound to state.',
  },
  Aside: {
    props: z.strictObject({ text: words(LIMITS.asideText) }),
    slots: [],
    events: [],
    description:
      'One private line under the sentence: something only this person is told, always marked as seen by them alone.',
  },
  People: {
    props: z.strictObject({
      names: z.array(words(LIMITS.personName)).min(1).max(LIMITS.peopleShown),
      more: z.number().int().min(0).max(999),
    }),
    slots: [],
    events: [],
    description: 'The people in a room, by name, up to four, and how many more there are.',
  },
} satisfies Record<ComponentName, ComponentDef>

const act = (name: ActionName) => ({ params: z.strictObject({}), description: ACTIONS[name].words })

export const catalog = defineCatalog(schema, {
  components: DEFS,
  actions: {
    openFocus: act('openFocus'),
    closeFocus: act('closeFocus'),
    openRecord: act('openRecord'),
    markSeen: act('markSeen'),
    letIn: act('letIn'),
    joinRoom: act('joinRoom'),
    openApproval: act('openApproval'),
    approveVersion: act('approveVersion'),
    sendToBuild: act('sendToBuild'),
    pinComment: act('pinComment'),
    regenerate: act('regenerate'),
    tryAgain: act('tryAgain'),
  },
})

/**
 * The props that may be bound to state, with the literal the validator checks in place of the binding. Meaning-carrying
 * props (scope, candidateId, versionLabel, and the rest) are not here: they are always literal.
 */
export const BINDABLE: Readonly<Record<string, Readonly<Record<string, boolean | null>>>> = {
  PillButton: { busy: false },
  PinNote: { resolved: false },
  ScopeLine: { due: null },
}

export interface ComponentInfo {
  readonly slots: readonly string[]
  readonly events: readonly string[]
  readonly description: string
}

export function componentInfo(type: string): ComponentInfo | null {
  return isComponentName(type) ? DEFS[type] : null
}

export interface PropIssue {
  readonly path: string
  readonly words: string
}

/** The ways `props` fail the component's schema, as plain words; an empty list means they pass. Never throws. */
export function checkProps(type: string, props: unknown): readonly PropIssue[] {
  if (!isComponentName(type)) return [{ path: '', words: 'No such component.' }]
  const result = DEFS[type].props.safeParse(props)
  if (result.success) return []
  return result.error.issues.map((issue) => ({ path: issue.path.join('.'), words: issue.message }))
}
