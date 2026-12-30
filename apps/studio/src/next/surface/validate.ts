// The gate a spec passes before anything renders (contract 04 sections 2, 3 and 6). Pure, and it never throws: whatever
// it is given, it answers with the spec or with every problem it found, each with a stable code and the element id.
import { isActionName } from './actions.ts'
import { BINDABLE, checkProps, componentInfo, LIMITS } from './catalog.ts'
import type { ActionName } from './actions.ts'

export interface ActionBinding {
  action: ActionName
  params?: Record<string, never>
}
export interface SurfaceElement {
  type: string
  props: Record<string, unknown>
  children?: string[]
  slots?: Record<string, string[]>
  on?: Record<string, ActionBinding | ActionBinding[]>
}
export interface SurfaceSpec {
  root: string
  elements: Record<string, SurfaceElement>
  state?: Record<string, unknown>
}

export type ProblemCode =
  | 'spec_unreadable'
  | 'spec_malformed'
  | 'spec_too_large'
  | 'root_missing'
  | 'root_not_container'
  | 'element_malformed'
  | 'element_field_not_allowed'
  | 'type_unknown'
  | 'prop_invalid'
  | 'prop_html'
  | 'prop_style'
  | 'prop_url'
  | 'binding_not_allowed'
  | 'binding_malformed'
  | 'slot_not_declared'
  | 'child_missing'
  | 'child_shared'
  | 'child_wrong_slot'
  | 'container_nested'
  | 'cycle'
  | 'scope_line_missing'
  | 'too_many_pills'
  | 'too_many_tiles'
  | 'event_not_declared'
  | 'action_unknown'
  | 'action_binding_malformed'
  | 'action_params_not_allowed'
  | 'sentence_too_long'

export interface Problem {
  readonly code: ProblemCode
  readonly elementId: string | null
  readonly words: string
}

export type Validation =
  { readonly ok: true; readonly spec: SurfaceSpec } | { readonly ok: false; readonly problems: readonly Problem[] }

const MAX_PROBLEMS = 60
const ELEMENT_FIELDS = ['type', 'props', 'children', 'slots', 'on']
const STYLE_KEYS = new Set(['style', 'classname', 'class', 'dangerouslysetinnerhtml'])
const URL_KEYS = new Set(['href', 'src', 'srcset', 'url', 'uri', 'link'])
const HTML = /<\/?[a-z!?]/i
const URL_LIKE =
  /(?:^|[\s(<"'“‘«])(?:[a-z][a-z0-9+.-]*:\/\/|\/\/[^\s/]|www\.|(?:javascript|data|vbscript|file|blob|mailto|tel):)/i
/** Whether text would be refused as HTML or as a web address inside a prop (builders neutralise such text first). */
export const looksUnsafe = (text: string): boolean => HTML.test(text) || URL_LIKE.test(text)
const BIND_PATH = /^\/[\w/-]{0,120}$/
const CONTAINERS = new Set(['Card', 'FocusView'])
/** What each slot of a Card or FocusView may hold (contract 04 section 2). */
const SLOT_HOLDS: Readonly<Record<string, ReadonlySet<string>>> = {
  body: new Set(['Sentence', 'ScopeLine', 'Media', 'StageList', 'ChangeList', 'PinNote', 'Aside', 'People']),
  evidence: new Set(['Tile']),
  actions: new Set(['PillButton']),
}

type Add = (code: ProblemCode, elementId: string | null, words: string) => void
type Entries = ReadonlyMap<string, Record<string, unknown>>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isPlain = (value: unknown): value is Record<string, unknown> => {
  if (!isRecord(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}
/** A spec that has passed every check above is the shape the renderer takes. */
const accepted = (value: unknown): value is SurfaceSpec => isPlain(value)
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string')

/** Visits every key and value below `root`, bounded in depth and count; false when the bound was hit. */
function walk(root: unknown, visit: (key: string | null, value: unknown) => void): boolean {
  const stack: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }]
  let seen = 0
  for (let item = stack.pop(); item; item = stack.pop()) {
    seen += 1
    if (seen > 3000 || item.depth > 8) return false
    const { value, depth } = item
    if (Array.isArray(value)) {
      value.forEach((v: unknown) => {
        visit(null, v)
        stack.push({ value: v, depth: depth + 1 })
      })
    } else if (isPlain(value)) {
      Object.keys(value).forEach((key) => {
        visit(key, value[key])
        stack.push({ value: value[key], depth: depth + 1 })
      })
    }
  }
  return true
}

function checkLeaf(key: string | null, value: unknown, found: Set<ProblemCode>) {
  const lower = key?.toLowerCase() ?? ''
  if (STYLE_KEYS.has(lower)) found.add('prop_style')
  if (URL_KEYS.has(lower)) found.add('prop_url')
  if (typeof value !== 'string') return
  if (HTML.test(value)) found.add('prop_html')
  if (URL_LIKE.test(value)) found.add('prop_url')
}

const WORDS: Partial<Record<ProblemCode, string>> = {
  prop_html: 'A prop holds something that looks like HTML. Props are plain words.',
  prop_style: 'A prop is a style or class name. Looks belong to the component, not the spec.',
  prop_url: 'A prop holds a web address. Props never point at another origin.',
}

function checkContent(id: string, props: Record<string, unknown>, add: Add) {
  const found = new Set<ProblemCode>()
  const inBounds = walk(props, (key, value) => checkLeaf(key, value, found))
  if (!inBounds) add('spec_too_large', id, 'The props are nested too deeply or hold too much.')
  found.forEach((code) => add(code, id, WORDS[code] ?? ''))
}

const hasDollarKey = (value: unknown): boolean => {
  let hit = false
  walk(value, (key) => {
    if (key?.startsWith('$')) hit = true
  })
  return hit
}

/** A bound prop is `{ $bindState: '/path' }` or `{ $state: '/path' }` and nothing else. */
function isBinding(value: unknown): boolean {
  if (!isPlain(value)) return false
  const keys = Object.keys(value)
  const [only] = keys
  return keys.length === 1 && (only === '$bindState' || only === '$state') && BIND_PATH.test(String(value[only]))
}

/**
 * The props with each allowed binding swapped for a literal of the right type, so the schema can judge the rest, and
 * the props whose binding was refused, which the schema leaves alone (the binding problem already says why).
 */
function resolveBindings(id: string, type: string, props: Record<string, unknown>, add: Add) {
  const bindable = Object.hasOwn(BINDABLE, type) ? (BINDABLE[type] ?? {}) : {}
  const out: Record<string, unknown> = { ...props }
  const refused = new Set<string>()
  for (const key of Object.keys(props)) {
    if (!hasDollarKey(props[key])) continue
    if (Object.hasOwn(bindable, key) && isBinding(props[key])) {
      out[key] = bindable[key]
      continue
    }
    refused.add(key)
    add(
      Object.hasOwn(bindable, key) ? 'binding_malformed' : 'binding_not_allowed',
      id,
      Object.hasOwn(bindable, key)
        ? `The prop ${key} is bound in a form that is not allowed.`
        : `The prop ${key} carries meaning, so it must be written out, not bound to state.`,
    )
  }
  return { props: out, refused }
}

function checkSchema(id: string, type: string, props: Record<string, unknown>, refused: ReadonlySet<string>, add: Add) {
  checkProps(type, props)
    .filter((issue) => !refused.has(issue.path.split('.')[0] ?? ''))
    .forEach((issue) => add('prop_invalid', id, `${issue.path || 'props'}: ${issue.words}`))
}

function checkProp(id: string, type: string, rawProps: unknown, add: Add) {
  if (!isPlain(rawProps)) return add('prop_invalid', id, 'Props must be a plain object.')
  checkContent(id, rawProps, add)
  const { props, refused } = resolveBindings(id, type, rawProps, add)
  checkSchema(id, type, props, refused, add)
  return undefined
}

function bindingList(handler: unknown): unknown[] {
  return Array.isArray(handler) ? (handler as unknown[]) : [handler]
}

function checkBinding(id: string, event: string, binding: unknown, add: Add) {
  if (!isPlain(binding) || Object.keys(binding).some((k) => k !== 'action' && k !== 'params')) {
    return add('action_binding_malformed', id, `The handler for ${event} may hold only an action name.`)
  }
  if (!isActionName(binding['action'])) {
    return add('action_unknown', id, `${String(binding['action']).slice(0, 40)} is not an action in the catalog.`)
  }
  if ('params' in binding) {
    add('action_params_not_allowed', id, 'A spec may not pass parameters: an action takes its target from the card.')
  }
  return undefined
}

function checkEvents(id: string, events: readonly string[], on: unknown, add: Add) {
  if (on === undefined) return
  if (!isPlain(on)) return add('element_malformed', id, 'on must be an object of events.')
  for (const event of Object.keys(on)) {
    if (!events.includes(event)) add('event_not_declared', id, `This component has no ${event.slice(0, 40)} event.`)
    bindingList(on[event]).forEach((binding) => checkBinding(id, event, binding, add))
  }
  return undefined
}

/** Every child reference of an element as [slot, childId]; null when the shape is wrong. */
function references(el: Record<string, unknown>): [string, string][] | null {
  const { children, slots } = el
  const out: [string, string][] = []
  if (children !== undefined) {
    if (!isStrings(children)) return null
    children.forEach((c) => out.push(['default', c]))
  }
  if (slots === undefined) return out
  if (!isPlain(slots)) return null
  for (const name of Object.keys(slots)) {
    const list = slots[name]
    if (!isStrings(list)) return null
    list.forEach((c) => out.push([name, c]))
  }
  return out
}

function checkSlots(id: string, declared: readonly string[], el: Record<string, unknown>, add: Add) {
  const refs = references(el)
  if (!refs) return add('element_malformed', id, 'children and slots must be lists of element ids.')
  const bad = new Set(refs.map(([slot]) => slot).filter((slot) => !declared.includes(slot)))
  bad.forEach((slot) => add('slot_not_declared', id, `This component has no ${slot.slice(0, 40)} slot.`))
  return undefined
}

function checkElement(id: string, el: Record<string, unknown>, add: Add) {
  Object.keys(el)
    .filter((key) => !ELEMENT_FIELDS.includes(key))
    .forEach((key) => add('element_field_not_allowed', id, `${key.slice(0, 40)} is not an element field here.`))
  const type = el['type']
  const info = typeof type === 'string' ? componentInfo(type) : null
  if (typeof type !== 'string' || !info) return add('type_unknown', id, 'This component type is not in the catalog.')
  checkProp(id, type, el['props'], add)
  checkSlots(id, info.slots, el, add)
  checkEvents(id, info.events, el['on'], add)
  return undefined
}

const typeOf = (entries: Entries, id: string) => {
  const type = entries.get(id)?.['type']
  return typeof type === 'string' ? type : null
}

function checkSentence(id: string, el: Record<string, unknown>, add: Add) {
  const props = el['props']
  const parts = isPlain(props) ? props['parts'] : null
  if (!Array.isArray(parts)) return
  const total = (parts as unknown[]).reduce<number>((n, p) => {
    const text = isPlain(p) ? p['text'] : null
    return n + (typeof text === 'string' ? text.length : 0)
  }, 0)
  if (total > LIMITS.sentenceCharacters) {
    add('sentence_too_long', id, `The sentence is ${total} characters; the most is ${LIMITS.sentenceCharacters}.`)
  }
}

function checkContainer(id: string, entries: Entries, add: Add) {
  const el = entries.get(id)
  const kids = (el ? (references(el) ?? []) : []).map(([, child]) => typeOf(entries, child))
  const count = (type: string) => kids.filter((k) => k === type).length
  if (count('ScopeLine') === 0) add('scope_line_missing', id, 'Every card and focus view needs a ScopeLine.')
  if (count('PillButton') > LIMITS.pills) add('too_many_pills', id, `A card holds at most ${LIMITS.pills} PillButtons.`)
  if (count('Tile') > LIMITS.tiles) add('too_many_tiles', id, `A card holds at most ${LIMITS.tiles} Tiles.`)
}

/** A child sits in the slot meant for its kind: Tiles as evidence, PillButtons as actions, the rest in the body. */
function checkPlacement(entries: Entries, add: Add) {
  for (const [id, el] of entries) {
    if (!CONTAINERS.has(String(el['type']))) continue
    for (const [slot, child] of references(el) ?? []) {
      const type = typeOf(entries, child)
      const holds = Object.hasOwn(SLOT_HOLDS, slot) ? SLOT_HOLDS[slot] : undefined
      if (type && holds && componentInfo(type) && !CONTAINERS.has(type) && !holds.has(type)) {
        add('child_wrong_slot', child, `A ${type} does not belong in the ${slot} slot of ${id.slice(0, 40)}.`)
      }
    }
  }
}

/** A Card or FocusView is a root, never a child: one card is never inside another. */
function checkNesting(entries: Entries, add: Add) {
  for (const [id, el] of entries) {
    for (const [, child] of references(el) ?? []) {
      const type = typeOf(entries, child)
      if (type && CONTAINERS.has(type))
        add('container_nested', child, `A ${type} cannot sit inside ${id.slice(0, 40)}.`)
    }
  }
}

function checkGraph(entries: Entries, add: Add) {
  const parents = new Map<string, number>()
  for (const [id, el] of entries) {
    for (const [, child] of references(el) ?? []) {
      if (!entries.has(child)) add('child_missing', id, `${child.slice(0, 40)} is used here but not defined.`)
      parents.set(child, (parents.get(child) ?? 0) + 1)
    }
  }
  parents.forEach((n, child) => {
    if (n > 1) add('child_shared', child, 'This element is used in more than one place.')
  })
  findCycles(entries, add)
}

function findCycles(entries: Entries, add: Add) {
  const state = new Map<string, 'open' | 'done'>()
  const visit = (id: string) => {
    state.set(id, 'open')
    for (const [, child] of references(entries.get(id) ?? {}) ?? []) {
      const seen = state.get(child)
      if (seen === 'open') add('cycle', child, 'This element contains itself.')
      else if (!seen && entries.has(child)) visit(child)
    }
    state.set(id, 'done')
  }
  for (const id of entries.keys()) if (!state.has(id)) visit(id)
}

function checkRoot(root: unknown, entries: Entries, add: Add) {
  if (typeof root !== 'string' || !entries.has(root)) return add('root_missing', null, 'The spec has no root element.')
  const type = typeOf(entries, root)
  if (!type || !CONTAINERS.has(type)) {
    add('root_not_container', root, 'The root must be a Card or a FocusView.')
  }
  return undefined
}

function checkEach(entries: Entries, add: Add) {
  for (const [id, el] of entries) {
    checkElement(id, el, add)
    const type = el['type']
    if (type === 'Sentence') checkSentence(id, el, add)
    if (typeof type === 'string' && CONTAINERS.has(type)) checkContainer(id, entries, add)
  }
}

function refuse(add: Add, code: ProblemCode, words: string): null {
  add(code, null, words)
  return null
}

/** The elements as a map, or null when the spec is not the right shape (the problem is added). */
function readEntries(spec: unknown, add: Add): Entries | null {
  if (!isPlain(spec)) return refuse(add, 'spec_malformed', 'A spec is an object with root and elements.')
  const { elements, state } = spec
  const extra = Object.keys(spec).filter((k) => !['root', 'elements', 'state'].includes(k))
  if (!isPlain(elements) || (state !== undefined && !isPlain(state)) || extra.length > 0) {
    return refuse(add, 'spec_malformed', 'A spec holds root, elements and optionally state, as plain objects.')
  }
  const ids = Object.keys(elements)
  if (ids.length > LIMITS.elements) return refuse(add, 'spec_too_large', 'The spec has too many elements.')
  const entries = new Map<string, Record<string, unknown>>()
  for (const id of ids) {
    const el = elements[id]
    if (isPlain(el)) entries.set(id, el)
    else add('element_malformed', id, 'An element is an object with a type and props.')
  }
  return entries
}

function run(spec: unknown): Validation {
  const problems: Problem[] = []
  const add: Add = (code, elementId, words) => {
    if (problems.length < MAX_PROBLEMS) problems.push({ code, elementId, words })
  }
  const entries = readEntries(spec, add)
  if (entries && isPlain(spec)) {
    checkRoot(spec['root'], entries, add)
    checkEach(entries, add)
    checkPlacement(entries, add)
    checkNesting(entries, add)
    checkGraph(entries, add)
  }
  return problems.length === 0 && accepted(spec) ? { ok: true, spec } : { ok: false, problems }
}

/** Judges a spec against the catalog and the rules of contract 04. Never throws. */
export function validateSpec(spec: unknown): Validation {
  try {
    return run(spec)
  } catch {
    return {
      ok: false,
      problems: [{ code: 'spec_unreadable', elementId: null, words: 'The spec could not be read.' }],
    }
  }
}
