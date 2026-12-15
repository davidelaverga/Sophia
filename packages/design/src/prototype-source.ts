import { attr, elements, hasAncestor, inHtml, parseDocument } from './dom.ts'
import { hasOnlyLocalPrototypeResources } from './prototype-entry-policy.ts'

export const PROTOTYPE_SOURCE_PATH = '/workspace/outputs/source.json'
export const PROTOTYPE_SOURCE_MAX_BYTES = 2_097_152
export const PROTOTYPE_EVIDENCE_MAX_BYTES = 24_576
export const PROTOTYPE_COMPONENT_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/u
export const PROTOTYPE_STYLE_SLOT = '<!-- sophia:styles -->'

export type PrototypeSourceProfile = 'standalone-html-v1' | 'html-css-v1'

export interface PrototypeSourceDeclaration {
  profile: PrototypeSourceProfile
  componentIds: string[]
  behaviorContract: string
  testVectors: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function jsonObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text)
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

function evidenceFile(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.isWellFormed() &&
    Buffer.byteLength(value) <= PROTOTYPE_EVIDENCE_MAX_BYTES &&
    jsonObject(value) !== null
  )
}

function validComponentIds(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= 64 &&
    value.every((id: unknown) => typeof id === 'string' && PROTOTYPE_COMPONENT_ID.test(id)) &&
    new Set(value).size === value.length
  )
}

export function parsePrototypeSourceDeclaration(input: unknown): PrototypeSourceDeclaration | null {
  if (!isRecord(input) || Object.keys(input).length !== 4) return null
  const { profile, componentIds, behaviorContract, testVectors } = input
  if (
    (profile !== 'standalone-html-v1' && profile !== 'html-css-v1') ||
    !validComponentIds(componentIds) ||
    !evidenceFile(behaviorContract) ||
    !evidenceFile(testVectors)
  )
    return null
  return { profile, componentIds, behaviorContract, testVectors }
}

function sourceText(bytes: Uint8Array): string | null {
  if (bytes.length < 1 || bytes.length > PROTOTYPE_SOURCE_MAX_BYTES) return null
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    return text.includes('\0') ? null : text
  } catch {
    return null
  }
}

function authoredText(value: unknown): value is string {
  return typeof value === 'string' && value.isWellFormed() && !value.includes('\0')
}

function inlineStyles(text: string): Buffer | null {
  const source = jsonObject(text)
  if (!source || Object.keys(source).length !== 2) return null
  const { html, css } = source
  if (!authoredText(html) || !authoredText(css) || /<\/style/iu.test(css)) return null
  const parts = html.split(PROTOTYPE_STYLE_SLOT)
  if (parts.length !== 2) return null
  return Buffer.from(`${parts[0]}<style>${css}</style>${parts[1]}`)
}

/** The authored HTML is the output for identity. The split profile expands exactly one authored CSS slot. */
export function exportPrototypeSource(bytes: Uint8Array, profile: PrototypeSourceProfile): Buffer | null {
  const text = sourceText(bytes)
  if (text === null) return null
  return profile === 'standalone-html-v1' ? Buffer.from(bytes) : inlineStyles(text)
}

export function validatePrototypeSource(
  source: Uint8Array,
  rendition: Uint8Array,
  { profile, componentIds }: PrototypeSourceDeclaration,
): boolean {
  const compiled = exportPrototypeSource(source, profile)
  if (!compiled?.equals(rendition) || !hasOnlyLocalPrototypeResources(rendition)) return false
  const marked = elements(parseDocument(compiled.toString('utf8'), true)).filter(
    (element) => attr(element, 'data-component-id') !== null,
  )
  return (
    marked.length === componentIds.length &&
    componentIds.every(
      (id) =>
        marked.filter(
          (element) =>
            attr(element, 'data-component-id') === id &&
            !['link', 'meta', 'script', 'style', 'template', 'title'].includes(element.tagName) &&
            // Template content has a fragment parent, so its chain never reaches the actual document body.
            hasAncestor(element, (ancestor) => inHtml(ancestor) && ancestor.tagName === 'body'),
        ).length === 1,
    )
  )
}
