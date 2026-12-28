import assert from 'node:assert/strict'
import { containsExhibit, digest, expand, noteLimit, validate } from './outline.ts'
import type { Facts, Page, Snapshot } from './outline.ts'

// Service inputs. The proposal contributes pages only. One local six-page experiment.
export type Goal = {
  revision: number
  request: { brief: string; conditions: unknown; facts: Facts; styleReferences: string[] }
}
export type Observation = {
  sha: string
  pages: { title: string; lead: string; notes: string }[]
  table: string[][]
  dataPage: number
  chartPage?: number
  categories: string[]
  values: number[]
  workbook: (string | number)[][]
}
export type Ports = {
  currentGoal: () => Goal
  policy: (snapshot: unknown) => { work: string; focus: string; attention: string }
  inspect: (bytes: Buffer) => Observation
}
type Finding = { page: number; raw: number; expanded: number }
export function investigate(goal: Goal, pages: Page[]) {
  assert(Number.isSafeInteger(goal.revision) && goal.revision > 0 && goal.request.brief.trim())
  const original = { slides: pages, facts: goal.request.facts, offsets: {} }
  const evidence: Finding[] = []
  const claim = {
    goal: digest(goal),
    revision: goal.revision,
    proposal: digest(pages),
    statement: 'All six pages meet the native contract before and after fact expansion.',
    limit: noteLimit,
    evidence,
  }
  try {
    assert(Array.isArray(pages) && pages.length === 6 && Buffer.byteLength(JSON.stringify(pages)) <= 15000)
    const probe = structuredClone(original)
    for (const [i, p] of probe.slides.entries()) {
      const raw = p.notes,
        expanded = expand(probe.facts, raw)
      assert(raw.trim() && expanded.trim() && !/\p{Cc}/u.test(raw) && !/[{}]/.test(expanded))
      if (Math.max(raw.length, expanded.length) > noteLimit) {
        evidence.push({ page: i + 1, raw: raw.length, expanded: expanded.length })
        // Diagnostic isolation only. Never rendered or offered as replacement copy.
        p.notes = 'probe'
      }
    }
    validate(probe)
    if (evidence.length) return { ...claim, objection: 'notes-over-limit', next: 'revise-flagged-notes-only' }
    return { ...claim, objection: 'none', next: 'park' }
  } catch {
    return { ...claim, objection: 'outside-isolated-note-repair', next: 'park' }
  }
}
export type Research = {
  goal: Goal
  pages: Page[]
  claim: ReturnType<typeof investigate>
  ticket?: string
  revisionPages?: Page[]
  response?: string
  result?: ReturnType<typeof checkFile>
  failure?: string
}
export function corrected(r: Research, pages: Page[]) {
  assert.equal(r.claim.next, 'revise-flagged-notes-only')
  assert(Buffer.byteLength(JSON.stringify(pages)) <= 15000)
  const expected = structuredClone(r.pages)
  for (const { page } of r.claim.evidence) {
    const from = pages[page - 1],
      to = expected[page - 1]
    assert(from && to)
    to.notes = from.notes
  }
  assert.deepEqual(pages, expected, 'unrelated change')
  return validate({ slides: pages, facts: r.goal.request.facts, offsets: {} })
}

// Compare observations from a separate package reader. Never consume a designer verdict.
export function checkFile(input: Snapshot, sha: string, observation: Observation) {
  const { facts: f, slides } = input
  const rows = f.rows.map((r) => r.cells)
  const dataPage = slides.findIndex((p) => containsExhibit(p, 'table')) + 1
  const chartPage = slides.findIndex((p) => containsExhibit(p, 'chart')) + 1
  const expected = {
    sha,
    pages: slides.map((p) => ({
      title: expand(f, p.title),
      lead: expand(f, p.lead),
      notes: expand(f, p.notes) + '\n\nSource: ' + f.source,
    })),
    dataPage,
    ...(chartPage === dataPage ? {} : { chartPage }),
    table: [f.headers, ...rows].map((row) => row.slice(0, f.visible ?? row.length).map(String)),
    categories: rows.map((row) => row[0]),
    values: rows.map((row) => row[f.series]),
    workbook: [['', f.headers[f.series]], ...rows.map((row) => [row[0], row[f.series]])],
  }
  assert.deepEqual(observation, expected, 'independent package mismatch')
  return {
    sha,
    readback: digest(observation),
    pages: slides.length,
    rows: rows.length,
    verified: [
      'ordered titles and leads',
      'expanded notes and source',
      'native table',
      'chart categories and values',
      'linked workbook cells',
    ],
    open: [
      'teaching sequence and visual quality',
      'scientific meaning of prose',
      'desktop PowerPoint save and reopen',
      'Davide judgment',
    ],
  }
}
