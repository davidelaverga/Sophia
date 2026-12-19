import type { NativeFinchPrecisionMapping } from '@sophia/persistence'
import { createHash } from 'node:crypto'
import { generate, parse as parseCss, type Dimension, type StyleSheet } from 'css-tree'
import { html as htmlSpec, parse as parseHtml, type DefaultTreeAdapterTypes } from 'parse5'

const MAX_MAPPED_BYTES = 64 * 1024
const SCRIPT_SHA256 = '9d079cb27dc89fdd4ce43877996ef826d09396fafeb5ea31bc4d54d2c88ca38b'
const RESPONSIVE_VIEWPORT = '<meta name="viewport" content="width=device-width,initial-scale=1">'
// SHA-256 of the three exact source segments outside the editable margin number and label text.
const RESPONSIVE_PROFILE_SHA256 = '16a7bc829a2f5ac38e58c1152ff79306af4b9e16f504f7ca4e5629fbffe2d7ee'
const LABEL_SELECTOR = 'label[data-component-id="explanation_label"]'
const FINCH_STYLES_BEFORE_MARGIN =
  'body{font:1rem system-ui;max-width:62ch;margin:2rem auto;padding:0 1rem}' +
  'label,textarea{display:block}button,textarea,select{margin:.5rem 0}' +
  'section{border:1px solid;padding:1rem;margin:1rem 0}'
const STATIC_ATTRIBUTES = new Map<string, readonly string[]>([
  ['html', ['lang']],
  ['head', []],
  ['meta', ['charset']],
  ['title', []],
  ['style', []],
  ['body', []],
  ['h1', []],
  ['h2', []],
  ['h3', []],
  ['p', ['id', 'role']],
  ['section', ['id', 'data-component-id']],
  ['div', []],
  ['span', []],
  ['strong', []],
  ['em', []],
  ['label', ['for', 'data-component-id']],
  ['select', ['id']],
  ['option', ['value']],
  ['textarea', ['id']],
  ['button', ['id']],
  ['script', []],
])

type Element = DefaultTreeAdapterTypes.Element
type Location = { startOffset: number; endOffset: number }

function attr(element: Element, name: string) {
  return element.attrs.find((attribute) => attribute.name === name)?.value
}

function hasTag(node: DefaultTreeAdapterTypes.Node | undefined | null, tag: string): node is Element {
  return node !== null && node !== undefined && 'tagName' in node && node.tagName === tag
}

function elements(root: DefaultTreeAdapterTypes.Document) {
  const result: Element[] = []
  const pending = [...root.childNodes]
  while (pending.length) {
    const node = pending.pop()
    if (node && 'tagName' in node) {
      result.push(node)
      for (const child of node.childNodes) pending.push(child)
    }
  }
  return result
}

function elementsById(nodes: readonly Element[]) {
  const ids = new Map<string, Element>()
  for (const node of nodes) {
    const id = attr(node, 'id')
    if (id === undefined) continue
    if (ids.has(id)) return null
    ids.set(id, node)
  }
  return ids
}

function unrenderedSeparator(node: DefaultTreeAdapterTypes.ChildNode): boolean {
  // Comments render no box. ASCII whitespace collapses here under the reviewed stylesheet.
  return (
    node.nodeName === '#comment' || (node.nodeName === '#text' && 'value' in node && !/[^ \t\n\f\r]/u.test(node.value))
  )
}

function linkedExplanation(label: Element, vessel: Element, control: Element | undefined): boolean {
  if (
    !hasTag(control, 'textarea') ||
    control.childNodes.length !== 0 ||
    control.parentNode !== vessel ||
    label.parentNode !== vessel ||
    attr(label, 'for') !== 'explanation'
  )
    return false

  const labelIndex = vessel.childNodes.indexOf(label)
  const controlIndex = vessel.childNodes.indexOf(control)
  return controlIndex > labelIndex && vessel.childNodes.slice(labelIndex + 1, controlIndex).every(unrenderedSeparator)
}

function reviewedRole(nodes: readonly Element[], role: Element | undefined) {
  if (!hasTag(role, 'select')) return false
  const options = role.childNodes.filter((node) => 'tagName' in node)
  const roleLabel = nodes.find((node) => node.tagName === 'label' && attr(node, 'for') === 'role')
  return (
    nodes.filter((node) => node.tagName === 'label').length === 2 &&
    roleLabel !== undefined &&
    options.length === 3 &&
    nodes.filter((node) => node.tagName === 'option').length === options.length &&
    ['chief_engineer', 'vessel_member', 'shore_analyst'].every(
      (value, index) => hasTag(options[index], 'option') && attr(options[index], 'value') === value,
    )
  )
}

function reviewedControls(nodes: readonly Element[], label: Element, vessel: Element) {
  const ids = elementsById(nodes)
  if (!ids || !linkedExplanation(label, vessel, ids.get('explanation')) || !reviewedRole(nodes, ids.get('role'))) {
    return false
  }
  const submit = ids.get('submit-explanation')
  return (
    hasTag(submit, 'button') &&
    submit.parentNode === vessel &&
    hasTag(ids.get('assign'), 'button') &&
    hasTag(ids.get('retained-explanation'), 'p') &&
    hasTag(ids.get('state'), 'p') &&
    nodes.filter((node) => node.tagName === 'select' || node.tagName === 'textarea').length === 2 &&
    nodes.filter((node) => node.tagName === 'button').length === 2
  )
}

function span(source: string, { startOffset, endOffset }: Location) {
  const raw = source.slice(startOffset, endOffset)
  const start = Buffer.byteLength(source.slice(0, startOffset), 'utf8')
  return { start, end: start + Buffer.byteLength(raw, 'utf8'), sha256: createHash('sha256').update(raw).digest('hex') }
}

function stylesheetOf(css: string) {
  const errors: Error[] = []
  try {
    const stylesheet = parseCss(css, {
      positions: true,
      onParseError: (error) => {
        errors.push(error)
      },
    })
    return errors.length === 0 && stylesheet.type === 'StyleSheet' ? stylesheet : null
  } catch {
    return null
  }
}

function sheetMargin(stylesheet: StyleSheet): Dimension | null {
  const rule = stylesheet.children
    .toArray()
    .find((node) => node.type === 'Rule' && generate(node.prelude) === LABEL_SELECTOR)
  if (rule?.type !== 'Rule') return null
  const declaration = rule.block.children.first
  if (declaration?.type !== 'Declaration' || declaration.property !== 'margin-block-end') return null
  const margin = declaration.value.type === 'Value' ? declaration.value.children.first : null
  if (margin?.type !== 'Dimension' || !/^(?:[0-9]|[1-5][0-9]|6[0-4])px$/u.test(margin.value + margin.unit)) return null

  return margin
}

function reviewedMargin(css: string, responsive: boolean): Dimension | null {
  const stylesheet = stylesheetOf(css)
  if (!stylesheet) return null
  const margin = sheetMargin(stylesheet)
  if (!margin) return null
  // The responsive stylesheet is checked byte for byte as part of the full source profile.
  if (responsive) return margin
  // Keep the reviewed cascade and paired textarea rule. Other styles stay viewable under ordinary source policy.
  const layout =
    FINCH_STYLES_BEFORE_MARGIN +
    `${LABEL_SELECTOR}{margin-block-end:${margin.value}px}` +
    `${LABEL_SELECTOR}+textarea#explanation{margin-block-start:0}`
  return generate(stylesheet) === layout ? margin : null
}

function reviewedElements(source: string) {
  const errors: unknown[] = []
  const document = parseHtml(source, {
    scriptingEnabled: true,
    sourceCodeLocationInfo: true,
    onParseError: (error) => {
      errors.push(error)
    },
  })
  if (errors.length) return null
  const nodes = elements(document)
  const viewport = nodes.find((node) => node.tagName === 'meta' && attr(node, 'name') === 'viewport')
  const staticElement = (node: Element) => {
    if (node.namespaceURI !== htmlSpec.NS.HTML) return false
    if (node === viewport) {
      const location = node.sourceCodeLocation
      return (
        hasTag(node.parentNode, 'head') &&
        Boolean(location && source.slice(location.startOffset, location.endOffset) === RESPONSIVE_VIEWPORT)
      )
    }
    const attributes = STATIC_ATTRIBUTES.get(node.tagName)
    return attributes && node.attrs.every(({ name }) => attributes.includes(name))
  }
  return nodes.every(staticElement) ? { nodes, responsive: viewport !== undefined } : null
}

function explanationText(source: string, label: Element): Location | null {
  const [text] = label.childNodes
  const location = text?.sourceCodeLocation
  if (text?.nodeName !== '#text' || !('value' in text) || label.childNodes.length !== 1 || !location) return null
  return source.slice(location.startOffset, location.endOffset) === text.value &&
    text.value.trim() &&
    Array.from(text.value).length <= 120 &&
    !/[\p{Cc}\u2028\u2029]/u.test(text.value)
    ? location
    : null
}

function explanationSpacing(source: string, nodes: readonly Element[], responsive: boolean): Location | null {
  const styles = nodes.filter((node) => node.tagName === 'style')
  const style = styles[0]
  const location = style?.sourceCodeLocation
  if (styles.length !== 1 || !location?.startTag || !location.endTag || !hasTag(style?.parentNode, 'head')) return null
  const cssStart = location.startTag.endOffset
  const css = source.slice(cssStart, location.endTag.startOffset)
  const margin = reviewedMargin(css, responsive)
  if (!margin?.loc || css.slice(margin.loc.start.offset, margin.loc.end.offset) !== `${margin.value}px`) return null
  const startOffset = cssStart + margin.loc.start.offset
  return { startOffset, endOffset: startOffset + margin.value.length }
}

function reviewedScript(source: string, nodes: readonly Element[]) {
  const scripts = nodes.filter((node) => node.tagName === 'script')
  const script = scripts[0]
  const location = script?.sourceCodeLocation
  if (scripts.length !== 1 || !location?.endTag || !hasTag(script?.parentNode, 'body')) return null
  if (nodes.some((node) => (node.sourceCodeLocation?.startOffset ?? 0) > location.startOffset)) return null
  const range = span(source, location)
  return range.sha256 === SCRIPT_SHA256 ? range : null
}

function matchesResponsiveProfile(source: string, spacing: Location, text: Location): boolean {
  if (spacing.endOffset > text.startOffset) return false
  // Encode the segment boundaries so bytes outside the fields cannot move across either span.
  const segments = [
    source.slice(0, spacing.startOffset),
    source.slice(spacing.endOffset, text.startOffset),
    source.slice(text.endOffset),
  ]
  return createHash('sha256').update(JSON.stringify(segments)).digest('hex') === RESPONSIVE_PROFILE_SHA256
}

/** Qualify two source spans within an already validated standalone native Finch child. */
export function qualifyFinchPrecision(
  source: string,
  componentIds: readonly string[],
): NativeFinchPrecisionMapping | null {
  if (
    Buffer.byteLength(source) > MAX_MAPPED_BYTES ||
    !['explanation_label', 'vessel_response'].every((id) => componentIds.includes(id))
  )
    return null
  const reviewed = reviewedElements(source)
  if (!reviewed) return null
  const { nodes, responsive } = reviewed

  const label = nodes.find((node) => attr(node, 'data-component-id') === 'explanation_label')
  const vessel = nodes.find((node) => attr(node, 'data-component-id') === 'vessel_response')
  if (!hasTag(label, 'label') || !hasTag(vessel, 'section') || !reviewedControls(nodes, label, vessel)) return null
  const text = explanationText(source, label)
  const spacing = explanationSpacing(source, nodes, responsive)
  const script = reviewedScript(source, nodes)
  if (!text || !spacing || !script) return null
  if (responsive && !matchesResponsiveProfile(source, spacing, text)) return null

  return {
    componentId: 'explanation_label',
    ownerComponentId: 'vessel_response',
    controlId: 'explanation',
    mappingRevision: 'finch-explanation-label.v1',
    properties: { text: span(source, text), spacingPx: span(source, spacing) },
    script,
  }
}
