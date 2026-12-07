// A report's Markdown on screen (plan §2.8.3), read as its HTML page reads it (html-report-v2, SPEC §4b): one reading
// measure, tables in scroll wrappers, code in plain <pre>, citations as superscript buttons into the Sources tab. A
// citation stays on the line of the word before it, adjacent ones are one group with commas, and one whose source was
// read only in part, as a snippet or not at all is marked and named so, in the report's language (cite-view.ts).
// Everything is rendered as React text from the parsed blocks (markdown.ts); nothing is set as HTML. Headings drop one
// level under the viewer's own title. In the Document tab, a long report lists its sections first (OnThisPage).
import { Fragment, useMemo, useRef } from 'react'
import type { ReportSource } from '@sophia/contracts'
import {
  around,
  bindCites,
  citeLabel,
  flushSides,
  KEPT_WITH_WORD,
  lastGrapheme,
  NOTHING_AROUND,
  weaknessOf,
  type Around,
  type Bound,
  type Cite,
  type Piece,
  type Weakness,
} from './cite-view.ts'
import type { Mark } from './live-version.ts'
import type { Block, Inline, ParsedReport } from './markdown.ts'
import { OnThisPage } from './OnThisPage.tsx'
import { pageIndex } from './page-index.ts'
import { hostOf, sourceTitle } from './report-view.ts'

interface Props {
  /** The parsed report (parseMarkdown): its citation numbers are the Sources tab's. */
  report: ParsedReport
  /** The version's sources, which mark a weak citation; undefined until they are read. */
  sources: readonly ReportSource[] | undefined
  /** The report's language (reportLanguage): a citation is named in it, and the text is marked with it. */
  language: string
  /** Opens a cited source in the Sources tab. */
  onCite: (sourceId: string) => void
  /** The immutable version whose contents the pane can select. */
  versionId?: string
  /** The headings marked as changed since the version that was on screen, by anchor (useLiveVersion); null for none. */
  marks?: ReadonlyMap<string, Mark> | null
  /**
   * A long report lists its sections before it (OnThisPage): the Document tab's. The stage's shown report has its own
   * «Sections» (PresentedReport), so it leaves this out.
   */
  indexed?: boolean
}

/** What every citation needs: where it goes, how much of its source was read, and the words to name it. */
interface Citing {
  open: (sourceId: string) => void
  weakness: (sourceId: string) => Weakness | null
  /** The source's name for its tip: its title and its site; null until the sources are read. */
  named: (sourceId: string) => string | null
  language: string
  marks: ReadonlyMap<string, Mark> | null
}

/** A source as a citation's tip names it: its title, and its site when that says more. */
function nameOf(source: ReportSource | undefined): string | null {
  if (!source) return null
  const title = sourceTitle(source)
  const host = source.url ? hostOf(source.url) : null
  return host && host !== title ? `${title} · ${host}` : title
}

export function MarkdownView({ report, sources, language, onCite, versionId, marks = null, indexed = false }: Props) {
  const citing = useMemo<Citing>(() => {
    const listed = new Map((sources ?? []).map((s) => [s.sourceId, s]))
    return {
      open: onCite,
      weakness: (id) => weaknessOf(listed.get(id)),
      named: (id) => nameOf(listed.get(id)),
      language,
      marks,
    }
  }, [sources, language, onCite, marks])
  const index = useMemo(() => (indexed ? pageIndex(report.blocks) : []), [indexed, report.blocks])
  // Each section heading carries its place in the index, which finds it by that (a repeated heading shares its id).
  const placeOf = new Map(index.map((s, n) => [s.at, n]))
  const column = useRef<HTMLDivElement>(null)
  return (
    <>
      {index.length > 0 && <OnThisPage sections={index} column={column} />}
      <div ref={column} className="md" data-report-version={versionId} lang={language === 'und' ? undefined : language}>
        {report.blocks.map((b, i) => (
          <BlockView key={i} block={b} citing={citing} section={placeOf.get(i)} />
        ))}
      </div>
    </>
  )
}

function Blocks({ blocks, citing }: { blocks: readonly Block[]; citing: Citing }) {
  return blocks.map((b, i) => <BlockView key={i} block={b} citing={citing} />)
}

const HEADINGS = ['h2', 'h3', 'h4', 'h5', 'h6', 'h6'] as const

function BlockView({ block, citing, section }: { block: Block; citing: Citing; section?: number | undefined }) {
  switch (block.kind) {
    case 'heading':
      return <HeadingView block={block} citing={citing} section={section} />
    case 'paragraph':
      return (
        <p>
          <Inlines inline={block.children} citing={citing} />
        </p>
      )
    case 'list':
      return <ListView block={block} citing={citing} />
    case 'quote':
      return (
        <blockquote>
          <Blocks blocks={block.blocks} citing={citing} />
        </blockquote>
      )
    case 'code':
      return (
        <pre data-lang={block.lang ?? undefined}>
          <code>{block.text}</code>
        </pre>
      )
    case 'table':
      return <TableView block={block} citing={citing} />
    case 'rule':
      return <hr />
    default:
      return null
  }
}

/** A heading, one level under the viewer's title, with its mark when its section changed since the last version read. */
function HeadingView(props: {
  block: Extract<Block, { kind: 'heading' }>
  citing: Citing
  section: number | undefined
}) {
  const { block, citing, section } = props
  const H = HEADINGS[block.level - 1] ?? 'h6'
  const mark = citing.marks?.get(block.anchor)
  return (
    // A heading of only punctuation or emoji has an empty anchor: it is named "_" (no slug can be), as Search names
    // its hits, so a hit opens it (4306435438; persistence search.ts EMPTY_SECTION).
    <H id={`md-${block.anchor || '_'}`} data-section={section}>
      <Inlines inline={block.children} citing={citing} />
      {mark && <span className="md-mark">{mark}</span>}
    </H>
  )
}

function ListView({ block, citing }: { block: Extract<Block, { kind: 'list' }>; citing: Citing }) {
  const items = block.items.map((item, i) => (
    <li key={i} data-depth={item.depth || undefined}>
      <Inlines inline={item.children} citing={citing} />
    </li>
  ))
  return block.ordered ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>
}

function TableView({ block, citing }: { block: Extract<Block, { kind: 'table' }>; citing: Citing }) {
  const align = (k: number) => block.align[k] ?? undefined
  return (
    <div className="md-table" tabIndex={0} role="region" aria-label="Table">
      <table>
        <thead>
          <tr>
            {block.head.map((cell, k) => (
              <th key={k} style={{ textAlign: align(k) }}>
                <Inlines inline={cell} citing={citing} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, k) => (
                <td key={k} style={{ textAlign: align(k) }}>
                  <Inlines inline={cell} citing={citing} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A run of inline nodes, its citations bound; `outer` is what lies beyond a run inside bold or emphasis (flushSides). */
function Inlines({ inline, citing, outer }: { inline: readonly Inline[]; citing: Citing; outer?: Around }) {
  const pieces = bindCites(inline)
  return pieces.map((piece, i) =>
    piece.kind === 'bound' ? (
      <BoundCites key={i} bound={piece} citing={citing} flush={flushSides(pieces, i, outer)} />
    ) : (
      <PieceView key={i} piece={piece} citing={citing} outer={around(pieces, i, outer ?? NOTHING_AROUND)} />
    ),
  )
}

function PieceView({ piece, citing, outer }: { piece: Exclude<Piece, Bound>; citing: Citing; outer: Around }) {
  switch (piece.kind) {
    case 'text':
      return <Fragment>{piece.text}</Fragment>
    case 'strong':
      return (
        <strong>
          <Inlines inline={piece.children} citing={citing} outer={outer} />
        </strong>
      )
    case 'em':
      return (
        <em>
          <Inlines inline={piece.children} citing={citing} outer={outer} />
        </em>
      )
    case 'code':
      return <code>{piece.text}</code>
    case 'link':
      return (
        <a href={piece.href} target="_blank" rel="noopener noreferrer">
          <Inlines inline={piece.children} citing={citing} />
        </a>
      )
    case 'break':
      return <br />
    default:
      return null
  }
}

/**
 * The word before a group of citations and the group's first numbers, on one line, the numbers joined by commas. A
 * longer group goes on after a comma, each further number with the comma after it, so it may wrap but never starts a
 * line with a comma.
 */
function BoundCites({
  bound,
  citing,
  flush,
}: {
  bound: Bound
  citing: Citing
  flush: { start: boolean; end: boolean }
}) {
  const more = bound.cites.slice(KEPT_WITH_WORD)
  return (
    // Where the group's touch targets stop at their numerals (flushSides, artifacts.css): beside a link, or no word.
    <span
      className="cite-bound"
      data-flush-start={flush.start ? '' : undefined}
      data-flush-end={flush.end ? '' : undefined}
    >
      <BoundWord nodes={bound.word} citing={citing} />
      <sup className="cite">
        {bound.cites.slice(0, KEPT_WITH_WORD).map((cite, k) => (
          <Fragment key={k}>
            {k > 0 && <Sep />}
            <CiteButton cite={cite} citing={citing} />
          </Fragment>
        ))}
        {more.length > 0 && (
          <span className="cite-more">
            <Sep />
            {more.map((cite, k) => (
              <span key={k}>
                <CiteButton cite={cite} citing={citing} />
                {k < more.length - 1 && <Sep />}
              </span>
            ))}
          </span>
        )}
      </sup>
    </span>
  )
}

/**
 * A bound word with all but its last character free to wrap (`cite-wrap`), so a long link, an address or emoji never
 * runs past the column (M75-RF-0005); the last character stays in the piece with the numbers. The cut goes into the
 * word's last node, so a link or a mark stays one element.
 */
function BoundWord({ nodes, citing }: { nodes: readonly Inline[]; citing: Citing }) {
  const last = nodes.at(-1)
  if (!last) return null
  const lead = nodes.slice(0, -1)
  const before = lead.length > 0 && (
    <span className="cite-wrap">
      <Inlines inline={lead} citing={citing} />
    </span>
  )
  return (
    <>
      {before}
      <WordEnd node={last} citing={citing} />
    </>
  )
}

/** The word's last node, its own last character kept out of the wrapping span. */
function WordEnd({ node, citing }: { node: Inline; citing: Citing }) {
  if (node.kind === 'text' || node.kind === 'code') {
    const [rest, end] = lastGrapheme(node.text)
    const text = (
      <>
        {rest && <span className="cite-wrap">{rest}</span>}
        {end}
      </>
    )
    return node.kind === 'code' ? <code>{text}</code> : text
  }
  if (node.kind === 'strong' || node.kind === 'em' || node.kind === 'link') {
    const inner = <BoundWord nodes={node.children} citing={citing} />
    if (node.kind === 'strong') return <strong>{inner}</strong>
    if (node.kind === 'em') return <em>{inner}</em>
    return (
      <a href={node.href} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    )
  }
  return <Inlines inline={[node]} citing={citing} />
}

function Sep() {
  return <span className="sep">,</span>
}

function CiteButton({ cite, citing }: { cite: Cite; citing: Citing }) {
  const weak = citing.weakness(cite.sourceId)
  const named = citing.named(cite.sourceId)
  return (
    <button
      type="button"
      // Its source, on hover and focus (artifacts.css): drawn from the attribute, so it adds no text and takes no room.
      data-tip={named ?? undefined}
      data-weak={weak ?? undefined}
      onClick={() => citing.open(cite.sourceId)}
      aria-label={citeLabel(cite.n, weak, citing.language)}
    >
      {cite.n}
    </button>
  )
}
