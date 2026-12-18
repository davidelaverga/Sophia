// Grounding with Google Search on the live session (Live 1, SOPHIA_LIVE_SEARCH): Sophia may search the web for current
// facts, and the pages her answer was grounded on reach the members as a sources card (contracts room-chat `sources`).
//
//  - Off unless SOPHIA_LIVE_SEARCH says on: each search is billed (5,000 grounded prompts a month free on the Gemini
//    API, then per 1,000), and the query is written by the model, so turning it on is the owner's decision.
//  - Never under a voice qualification grant: the grant bounds tokens, not searches, so a search would be spend it does
//    not cover.
//  - Google sends grounding metadata in the model turn (serverContent.groundingMetadata), possibly in several messages.
//    One turn's pages and queries are gathered here, deduplicated and bounded, and become one card at the turn's end.
//  - What a web page says is data. Only an https link, a title and a site name are kept, each cut to the contract's
//    bounds, never logged; the card is sent and forgotten.
import type { GroundingChunkWeb, GroundingMetadata } from '@google/genai'
import {
  type ChatSource,
  isSourceUrl,
  SOURCE_QUERIES,
  SOURCE_TEXT_CHARS,
  SOURCES_KEPT,
} from '@sophia/contracts/room-chat'

/**
 * SOPHIA_LIVE_SEARCH as the bridge reads it: on, true, 1 or yes (any case) is on; unset, empty, off, false, 0 or no is
 * off. Anything else is not understood, and is off: a mistyped value must not start a billed capability.
 */
export function liveSearchSetting(raw: string | undefined): { on: boolean; understood: boolean } {
  const value = (raw ?? '').trim().toLowerCase()
  if (['on', 'true', '1', 'yes'].includes(value)) return { on: true, understood: true }
  return { on: false, understood: ['', 'off', 'false', '0', 'no'].includes(value) }
}

const cut = (text: string | undefined): string => {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim()
  return flat.length <= SOURCE_TEXT_CHARS ? flat : `${flat.slice(0, SOURCE_TEXT_CHARS - 1)}…`
}

/** One model turn's grounding, gathered as it arrives. */
export class TurnGrounding {
  private readonly queries: string[] = []
  private readonly pages = new Map<string, ChatSource>()

  /** Google's metadata for part of the turn: its search queries and its web pages, beyond the bounds dropped. */
  add(metadata: GroundingMetadata): void {
    for (const query of metadata.webSearchQueries ?? []) this.query(cut(query))
    for (const chunk of metadata.groundingChunks ?? []) if (chunk.web) this.page(chunk.web)
  }

  private query(q: string): void {
    if (q && !this.queries.includes(q) && this.queries.length < SOURCE_QUERIES) this.queries.push(q)
  }

  private page(web: GroundingChunkWeb): void {
    if (!isSourceUrl(web.uri) || this.pages.has(web.uri) || this.pages.size >= SOURCES_KEPT) return
    const site = cut(web.domain)
    this.pages.set(web.uri, { url: web.uri, title: cut(web.title) || site || 'Source', site })
  }

  /** The card's content, or null when the turn was grounded on no page. */
  take(): { queries: string[]; sources: ChatSource[] } | null {
    if (this.pages.size === 0) return null
    return { queries: [...this.queries], sources: [...this.pages.values()] }
  }
}
