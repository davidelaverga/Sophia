// The benchmark's two outputs: a table a person reads and the same numbers with the per-call log as JSON. Neither
// holds a context, a prompt or a key; the caller writes them through `writeClean`. The output carries no date and no
// machine name, so two runs of the rules adapter give the same bytes.
import { USES } from './cases.ts'
import type { Case, Use } from './cases.ts'
import type { AdapterRun } from './run.ts'
import { bar, report } from './stats.ts'
import type { AdapterReport, Measures } from './stats.ts'

const pct = (v: number | null): string => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`)
const ms = (v: number | null): string => (v === null ? 'in process' : `${v.toFixed(0)} ms`)
const usd = (v: number | null): string => (v === null ? 'n/a' : `$${v.toFixed(4)}`)

const USE_WORDS: Record<Use | 'total', string> = {
  order: 'Order beside the lead',
  weight: 'Weight of a version card',
  followup: 'Follow-up after approval',
  total: 'All three',
}

function row(r: AdapterReport, use: Use | 'total', set: 'all' | 'held out', rules: AdapterReport | undefined): string {
  const m: Measures = set === 'all' ? r.all[use] : r.heldOut[use]
  const against = rules?.heldOut[use]
  const verdict =
    set === 'all' || r.adapter === 'rules' || against === undefined || use === 'total' ? '' : bar(m, against)
  const cells = [
    r.adapter,
    USE_WORDS[use],
    set,
    String(m.cases),
    String(m.decisions),
    pct(m.accuracy),
    pct(m.wrongActionRate),
    pct(m.fallbackRate),
    ms(m.latencyP50),
    ms(m.latencyP95),
    usd(m.costPerThousandUsd),
    verdict,
  ]
  return `| ${cells.join(' | ')} |`
}

function labelLine(cases: readonly Case[]): string {
  const drafts = cases.filter((c) => c.label.status === 'draft').length
  const perUse = USES.map((use) => `${String(cases.filter((c) => c.use === use).length)} ${use}`).join(', ')
  const held = cases.filter((c) => c.heldOut).length
  const state =
    drafts === 0
      ? 'Every label has been corrected by the owner.'
      : `${String(drafts)} of ${String(cases.length)} labels are drafts the owner has not corrected: until they are, accuracy says how far an adapter is from the drafts, not from what a careful person wants.`
  return `${String(cases.length)} cases (${perUse}), ${String(held)} held out. ${state}`
}

function notes(reports: readonly AdapterReport[]): string[] {
  const out: string[] = []
  for (const r of reports) {
    if (r.stoppedAtCeiling) out.push(`- ${r.adapter} stopped at the spend ceiling; its rows cover only the cases run.`)
    if (r.spentUsd > 0) out.push(`- ${r.adapter} was charged ${usd(r.spentUsd)} in this run.`)
    for (const e of r.errors) out.push(`- ${r.adapter} failed a call: ${e}`)
  }
  return out
}

/** The table, as Markdown. */
export function toMarkdown(runs: readonly AdapterRun[], cases: readonly Case[]): string {
  const reports = runs.map(report)
  const rules = reports.find((r) => r.adapter === 'rules')
  const lines = [
    '# Decision benchmark',
    '',
    labelLine(cases),
    '',
    'Wrong action: the item labelled first is pushed out of the visible set, or a follow-up is offered that the label says not to offer. Fallback: the rules would have answered instead (an error, an answer outside what was offered, or more than 400 ms). The bar is read on the held-out cases only (acceptance 07 §3).',
    '',
    '| Adapter | Use | Set | Cases | Decisions | Accuracy | Wrong action | Fallback | Median | 95th | Cost per 1,000 | Bar |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ]
  for (const r of reports) {
    for (const use of [...USES, 'total'] as const) {
      lines.push(row(r, use, 'all', rules), row(r, use, 'held out', rules))
    }
  }
  const extra = notes(reports)
  return [...lines, ...(extra.length > 0 ? ['', ...extra] : []), ''].join('\n')
}

/** The same numbers and the per-call log, as JSON text. */
export function toJson(runs: readonly AdapterRun[], cases: readonly Case[]): string {
  const body = {
    cases: cases.length,
    draftLabels: cases.filter((c) => c.label.status === 'draft').length,
    adapters: runs.map((run) => ({ ...report(run), outcomes: run.outcomes, calls: run.calls })),
  }
  return `${JSON.stringify(body, null, 2)}\n`
}
