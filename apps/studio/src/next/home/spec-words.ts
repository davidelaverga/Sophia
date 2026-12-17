// The words that go into a SPEC, made safe for the validator (pilot contract 04 sections 2 and 6), pure. A spec's props are
// plain words: the validator refuses HTML-like text and web addresses, and every prop has a limit. Other people's words
// (a project's title, a need's text) can hold both, so the builder neutralises and cuts them here; the plain row keeps the
// candidate's own words. Nothing in this file loosens the validator: a link is said as its host in words, angle brackets
// are dropped, and what is cut ends in an ellipsis at a character boundary.
import { LIMITS } from '../surface/catalog.ts'
import { looksUnsafe } from '../surface/validate.ts'
import { cutText } from './sentence-view.ts'
import type { Candidate } from './candidates.ts'

/** The start of a word, as the validator reads it: the start, a space, or an opening bracket or quote (straight or curly). */
const AT_START = String.raw`(?<=^|[\s(<"'“‘«])`
const SCHEME_LINK = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)\]”’»]*/gi
const SLASH_LINK = new RegExp(`${AT_START}//[^\\s/][^\\s"'<>)\\]”’»]*`, 'gi')
const WWW_LINK = new RegExp(`${AT_START}www\\.[^\\s"'<>)\\]”’»]*`, 'gi')
const MAILTO = new RegExp(`${AT_START}mailto:[^\\s"'<>)\\]”’»]*`, 'gi')
const SCHEME_WORD = new RegExp(`${AT_START}(javascript|data|vbscript|file|blob|tel):`, 'gi')
const HOST = /^(?:[a-z][a-z0-9+.-]*:)?\/\/(?:[^/?#@\s]*@)?([^/?#:\s]+)/i
const WWW_HOST = /^(?:[^/?#\s]*@)?([^/?#:\s]+)/

/** "a link to figma.com" for a web address, or "a link" when its host cannot be read. */
function linkWords(address: string, pattern: RegExp): string {
  const host =
    pattern
      .exec(address)?.[1]
      ?.toLowerCase()
      .replace(/^www\./, '') ?? ''
  return /^[a-z0-9][a-z0-9.-]*$/.test(host) ? `a link to ${host}` : 'a link'
}

/**
 * `text` with what the validator would refuse put into words: angle brackets dropped (a tag is no longer one), a web
 * address (with or without its scheme, `//host`, `www.`) said as "a link to host", `mailto:` as "an email address", and
 * the colon of the other address schemes dropped. Collapses spaces. Whatever still reads as unsafe loses its colons and
 * slashes, so the answer always passes `looksUnsafe`.
 */
export function neutral(text: string): string {
  const out = text
    .replace(/[<>]/g, ' ')
    .replace(SCHEME_LINK, (m) => linkWords(m, HOST))
    .replace(SLASH_LINK, (m) => linkWords(m, HOST))
    .replace(WWW_LINK, (m) => linkWords(m, WWW_HOST))
    .replace(MAILTO, 'an email address')
    .replace(SCHEME_WORD, '$1 ')
    .replace(/\s+/g, ' ')
    .trim()
  return looksUnsafe(out) ? out.replace(/[:/]/g, ' ').replace(/\s+/g, ' ').trim() : out
}

/** Neutral words cut to the limit (an ellipsis when cut), or `fallback` when nothing is left. */
export function fitted(text: string, max: number, fallback: string): string {
  const out = cutText(neutral(text), max)
  return out === '' ? fallback : out
}

type Parts = Candidate['sentence']

/** A sentence's parts made safe and held to the sentence limit in total, never empty. Strong marks are kept. */
export function safeParts(parts: Parts, fallback: string): { text: string; strong?: true }[] {
  const out: { text: string; strong?: true }[] = []
  let left: number = LIMITS.sentenceCharacters
  for (const part of parts) {
    const core = neutral(part.text)
    if (core === '') continue
    // The space a part begins or ends with is the sentence's own ("… asked: " before a quoted title): kept.
    const text = cutText(`${/^\s/.test(part.text) ? ' ' : ''}${core}${/\s$/.test(part.text) ? ' ' : ''}`, left)
    out.push(part.strong ? { text, strong: true } : { text })
    left -= text.length
    if (left <= 0) break
  }
  return out.length > 0 ? out : [{ text: cutText(fallback, LIMITS.sentenceCharacters) }]
}

export const NO_PROJECT_NAME = 'A project'
export const NO_LABEL = 'Open'
export const NO_TILE = 'Evidence'

/** A scope as a spec holds it: the project's title safe and within its limit, the count within the schema's. */
export function safeScope(scope: Candidate['scope']): Candidate['scope'] {
  if (scope.kind === 'private') return scope
  const sharedWith = Number.isInteger(scope.sharedWith) ? Math.min(10_000, Math.max(0, scope.sharedWith)) : 0
  return { kind: 'project', title: fitted(scope.title, LIMITS.scopeTitle, NO_PROJECT_NAME), sharedWith }
}
