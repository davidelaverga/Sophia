// The benchmark's two outputs: a table a person reads and the same numbers with the per-request log as JSON. Neither
// holds a context, a prompt or a key; the caller writes them through `writeClean`. The output carries no date and no
// machine name, so two runs of the free adapters give the same bytes.
import { DEADLINE_MS } from '../../../apps/studio/src/next/decide/port.ts'
import { CONSTANT_BASELINE, HAND_RULE } from './adapter.ts'
import { USES } from './cases.ts'
import type { Case, Use } from './cases.ts'
import type { AdapterRun } from './run.ts'
import { MIN_CASES_FOR_BAR, bar, interval, report } from './stats.ts'
import type { AdapterReport, Measures, Rate } from './stats.ts'

const ms = (v: number | null): string => (v === null ? 'in process' : `${v.toFixed(0)} ms`)
const usd = (v: number | null): string => (v === null ? 'n/a' : `$${v.toFixed(4)}`)
const whole = (v: number): string => (v * 100).toFixed(0)

/** A share with its 95% interval and its count: "51.0% (41 to 61, n=100)". */
function pct(r: Rate): string {
  const between = interval(r)
  if (r.rate === null || between === null) return 'n/a'
  return `${(r.rate * 100).toFixed(1)}% (${whole(between[0])} to ${whole(between[1])}, n=${String(r.of)})`
}

const USE_WORDS: Record<Use, string> = {
  order: 'Order beside the lead',
  weight: 'Weight of a version card',
  followup: 'Follow-up after approval',
}

/** The rules adapter is the rules only for the order; for the other two its row is a constant, and says so. */
function nameOf(adapter: string, use: Use): string {
  const constant = CONSTANT_BASELINE[use]
  return adapter === 'rules' && constant !== null ? `no rule exists today; constant baseline (${constant})` : adapter
}

/** The baseline a model is held against: the rules for the order, the plain hand rule where no rule exists. */
const baselineFor = (use: Use): string => (use === 'order' ? 'rules' : HAND_RULE)

function row(r: AdapterReport, use: Use, set: 'all' | 'held out', reports: readonly AdapterReport[]): string {
  const m: Measures = set === 'all' ? r.all[use] : r.heldOut[use]
  const against = reports.find((x) => x.adapter === baselineFor(use))?.heldOut[use]
  const isBaseline = r.adapter === 'rules' || r.adapter === HAND_RULE
  const verdict = set === 'all' || isBaseline ? '' : against === undefined ? 'not measured' : bar(m, against)
  const cells = [
    nameOf(r.adapter, use),
    USE_WORDS[use],
    set,
    String(m.cases),
    pct(m.accuracy),
    pct(m.wrongAction),
    pct(m.withheld),
    pct(m.fallback),
    ms(m.latencyP50),
    ms(m.latencyP95),
    usd(m.costPerThousandUsd),
    verdict,
  ]
  return `| ${cells.join(' | ')} |`
}

const drafts = (set: readonly Case[]): number => set.filter((c) => c.label.status === 'draft').length

function labelLines(cases: readonly Case[]): string[] {
  const perUse = USES.map((use) => `${String(cases.filter((c) => c.use === use).length)} ${use}`).join(', ')
  const held = cases.filter((c) => c.heldOut)
  const tuning = cases.filter((c) => !c.heldOut)
  const heldDrafts = drafts(held)
  const state =
    drafts(cases) === 0
      ? 'Every label is the owner’s.'
      : `${String(heldDrafts)} of the ${String(held.length)} held-out labels and ${String(drafts(tuning))} of the ${String(tuning.length)} tuning labels are still DRAFTS: the output of a script’s rule, not a person’s judgement. Every figure against a draft is a distance from that script and nothing more. The held-out third is labelled blind by the owner; until it is, no row here says how good anything is.`
  return [
    `${String(cases.length)} cases (${perUse}): ${String(tuning.length)} in the tuning set, ${String(held.length)} held out.`,
    '',
    state,
  ]
}

const explained = (deadlineMs: number): string[] => [
  'One request per case, so a latency and a cost are those of one decision. Each rate shows its 95% interval and its count.',
  `Wrong action: for the order, the item labelled first is not among the visible four; for the follow-up, an offer the label does not want. Withheld: an offer the label wants that was not made. Fallback: the baseline answered instead (an error, an answer outside what was offered, or more than ${String(deadlineMs)} ms).${deadlineMs > DEADLINE_MS ? ` This run let an answer take longer than the product's ${String(DEADLINE_MS)} ms, to read what the model answers; the bar still holds its 95th percentile to ${String(DEADLINE_MS)} ms.` : ''}`,
  `The bar (acceptance 07 §3) is read on the held-out cases only, against the rules for the order and against the plain hand rule for the two questions that have no rule; both sides of the follow-up error must be no worse. Under ${String(MIN_CASES_FOR_BAR)} cases it reads "too few cases".`,
  'Only the order has a rule today (04 §4). The weight and the follow-up have none: their "rules" rows are a constant, shown for scale, and the plain hand rule is a proposal for the owner to confirm or replace.',
]

const STOPPED = {
  ceiling: 'stopped at the spend ceiling',
  'usage-unknown':
    'stopped: its replies did not report usage in a form the adapter reads, so its cost would be a guess',
  errors: 'stopped after five failed calls in a row',
} as const

const said = (v: number | null): string => (v === null ? 'none stated' : v.toFixed(2))

function confidenceNote(r: AdapterReport): string | null {
  const { confidenceRight: right, confidenceWrong: wrong } = r.all.total
  if (right === null && wrong === null) return null
  return `- ${r.adapter} stated confidence: mean ${said(right)} on cases it got right, ${said(wrong)} on cases it got wrong. Reported only; never used as a threshold.`
}

function notes(reports: readonly AdapterReport[]): string[] {
  const out: string[] = []
  for (const r of reports) {
    if (r.stopped !== null) out.push(`- ${r.adapter} ${STOPPED[r.stopped]}; its rows cover only the cases run.`)
    if (r.reservedUsd > 0)
      out.push(
        `- ${r.adapter}: ${usd(r.reservedUsd)} was counted against the ceiling (worst case for every failed or unreadable call); the usage it reported comes to ${usd(r.billedUsd)}.`,
      )
    if (!r.outputCapped)
      out.push(
        `- ${r.adapter} has no output limit to send, so the ceiling holds to "ceiling plus one call", not to the ceiling.`,
      )
    const reasons = Object.entries(r.all.total.fallbackReasons)
    if (reasons.length > 0)
      out.push(`- ${r.adapter} fell back: ${reasons.map(([why, n]) => `${why} ${String(n)}`).join(', ')}.`)
    const confidence = confidenceNote(r)
    if (confidence !== null) out.push(confidence)
    for (const e of r.errors) out.push(`- ${r.adapter} failed a call: ${e}`)
  }
  return out
}

/** The table, as Markdown. */
export function toMarkdown(runs: readonly AdapterRun[], cases: readonly Case[], deadlineMs = DEADLINE_MS): string {
  const reports = runs.map(report)
  const lines = [
    '# Decision benchmark',
    '',
    ...labelLines(cases),
    '',
    ...explained(deadlineMs).flatMap((line) => [line, '']),
    '| Adapter | Use | Set | Cases | Accuracy | Wrong action | Withheld | Fallback | Median | 95th | Cost per 1,000 | Bar |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ]
  for (const use of USES) {
    for (const r of reports) {
      if (r.all[use].cases === 0) continue
      lines.push(row(r, use, 'all', reports), row(r, use, 'held out', reports))
    }
  }
  const extra = notes(reports)
  return [...lines, ...(extra.length > 0 ? ['', ...extra] : []), ''].join('\n')
}

/** The same numbers and the per-request log, as JSON text. */
export function toJson(runs: readonly AdapterRun[], cases: readonly Case[]): string {
  const body = {
    cases: cases.length,
    heldOut: cases.filter((c) => c.heldOut).length,
    draftLabels: cases.filter((c) => c.label.status === 'draft').length,
    adapters: runs.map((run) => ({ ...report(run), outcomes: run.outcomes, calls: run.calls })),
  }
  return `${JSON.stringify(body, null, 2)}\n`
}
