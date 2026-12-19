// The review sheet: each case in words a person can judge, with the draft label, its reason and an empty column for the
// owner's correction; and the way back, from a filled sheet to corrected labels. Pure: text in, text out. A correction
// that cannot be read is reported with its case id and changes nothing.
import { orderCandidates } from '../../../apps/studio/src/next/decide/rules.ts'
import { WEIGHTS } from './cases.ts'
import type { Case, OrderCase, Signals } from './cases.ts'
import { NOW, besideLead, toCandidate } from './play.ts'

export const HEADER = [
  'id',
  'use',
  'what the person has in front of them',
  'options',
  'draft label',
  'why',
  'your correction',
]
/** What the owner writes when the draft is right. */
export const AGREED = 'ok'
const THEN = ' > '

const span = (minutes: number): string => {
  const m = Math.abs(minutes)
  if (m < 60) return `${String(m)} min`
  return m < 2880 ? `${String(Math.round(m / 60))} h` : `${String(Math.round(m / 1440))} d`
}

function signalsInWords(s: Signals): string {
  const parts: string[] = []
  if (s.expiresInMin !== null)
    parts.push(s.expiresInMin < 0 ? `expired ${span(s.expiresInMin)} ago` : `expires in ${span(s.expiresInMin)}`)
  if (s.waitingMin !== null) parts.push(`waited ${span(s.waitingMin)}`)
  if (s.blocksOthers) parts.push('blocks others')
  if (s.mine) parts.push('their own')
  parts.push(`${String(s.activity)} events today`)
  return `${s.id} (${parts.join(', ')})`
}

function describeOrder(c: OrderCase): { what: string; options: string } {
  const byId = new Map(c.input.candidates.map((s) => [s.id, s]))
  const ordered = orderCandidates(c.input.candidates.map(toCandidate), NOW).map((x) => byId.get(x.id))
  const [lead, ...rest] = ordered.flatMap((s) => (s ? [s] : []))
  const words = rest.map(signalsInWords).join('; ')
  return {
    what: `Lead: ${lead ? signalsInWords(lead) : 'none'}. Waiting, in the rules order: ${words}`,
    options: `up to four ids, first to last, joined by "${THEN.trim()}"`,
  }
}

const yes = (v: boolean): string => (v ? 'yes' : 'no')

function describe(c: Case): { what: string; options: string; draft: string } {
  if (c.use === 'order') return { ...describeOrder(c), draft: c.label.value.join(THEN) }
  if (c.use === 'weight') {
    const i = c.input
    return {
      what: `Preview: ${yes(i.hasPreview)}; elements changed: ${String(i.changedElements)}; first version: ${yes(i.firstVersion)}; other cards on screen: ${String(i.beside)}; on a phone: ${yes(i.phone)}`,
      options: WEIGHTS.join(' | '),
      draft: c.label.value,
    }
  }
  const i = c.input
  const quota = i.quotaLeft === null ? 'not known' : `${String(i.quotaLeft)}% left`
  return {
    what: `Newest version: ${yes(i.latest)}; open comments: ${String(i.openPins)}; Build running: ${yes(i.buildRunning)}; approved by this person: ${yes(i.mine)}; approved ${span(i.minutesSince)} ago; quota: ${quota}`,
    options: 'offer | no offer',
    draft: c.label.value ? 'offer' : 'no offer',
  }
}

const cell = (v: string): string => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)
const line = (cells: readonly string[]): string => cells.map(cell).join(',')

/** The sheet as CSV. With `blind`, the draft and its reason are left out: the second pass must not see them. */
export function toSheet(cases: readonly Case[], blind = false): string {
  const rows = cases.map((c) => {
    const d = describe(c)
    return [c.id, c.use, d.what, d.options, blind ? '' : d.draft, blind ? '' : c.label.reason, '']
  })
  return `${[HEADER, ...rows].map(line).join('\n')}\n`
}

interface Reader {
  rows: string[][]
  row: string[]
  value: string
  quoted: boolean
}

/** One character inside a quoted cell. Returns 1 when it was the first of a doubled quote, which takes two. */
function insideQuotes(r: Reader, ch: string, next: string | undefined): number {
  if (ch !== '"') r.value += ch
  else if (next === '"') {
    r.value += '"'
    return 1
  } else r.quoted = false
  return 0
}

function outsideQuotes(r: Reader, ch: string): void {
  if (ch === '"') r.quoted = true
  else if (ch === ',') {
    r.row.push(r.value)
    r.value = ''
  } else if (ch === '\n') {
    r.rows.push([...r.row, r.value])
    r.row = []
    r.value = ''
  } else if (ch !== '\r') r.value += ch
}

/** CSV text as rows of cells: quoted cells, doubled quotes and line breaks inside quotes are read. */
export function parseCsv(text: string): string[][] {
  const r: Reader = { rows: [], row: [], value: '', quoted: false }
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? ''
    if (r.quoted) i += insideQuotes(r, ch, text[i + 1])
    else outsideQuotes(r, ch)
  }
  if (r.value !== '' || r.row.length > 0) r.rows.push([...r.row, r.value])
  return r.rows
}

export class CorrectionError extends Error {
  constructor(caseId: string, detail: string) {
    super(`correction for ${caseId}: ${detail}`)
    this.name = 'CorrectionError'
  }
}

const CORRECTED = 'Corrected by the owner.'

/** The same case with its draft confirmed as the owner's. */
function confirmed(c: Case): Case {
  if (c.use === 'order') return { ...c, label: { ...c.label, status: 'corrected' } }
  if (c.use === 'weight') return { ...c, label: { ...c.label, status: 'corrected' } }
  return { ...c, label: { ...c.label, status: 'corrected' } }
}

function corrected(c: Case, words: string): Case {
  if (words === AGREED) return confirmed(c)
  if (c.use === 'weight') {
    const value = WEIGHTS.find((w) => w === words)
    if (value === undefined) throw new CorrectionError(c.id, `write ${WEIGHTS.join(' or ')}`)
    return { ...c, label: { value, status: 'corrected', reason: CORRECTED } }
  }
  if (c.use === 'followup') {
    if (words !== 'offer' && words !== 'no offer') throw new CorrectionError(c.id, 'write offer or no offer')
    return { ...c, label: { value: words === 'offer', status: 'corrected', reason: CORRECTED } }
  }
  const value = words.split('>').map((id) => id.trim())
  const known = new Set(c.input.candidates.map((s) => s.id))
  const wanted = besideLead(c, []).length
  if (value.length !== wanted || new Set(value).size !== value.length || value.some((id) => !known.has(id)))
    throw new CorrectionError(c.id, `write ${String(wanted)} of this case's ids, each once`)
  return { ...c, label: { value, status: 'corrected', reason: CORRECTED } }
}

/** The cases with every filled correction applied. A row with an empty correction leaves its case as it is. */
export function applySheet(cases: readonly Case[], sheet: string): { cases: Case[]; changed: number } {
  const [, ...rows] = parseCsv(sheet)
  const given = new Map<string, string>()
  for (const row of rows) {
    const id = row[0] ?? ''
    const words = (row[6] ?? '').trim().toLowerCase()
    if (id !== '' && words !== '') given.set(id, words)
  }
  const out = cases.map((c) => {
    const words = given.get(c.id)
    return words === undefined ? c : corrected(c, words)
  })
  for (const id of given.keys()) {
    if (!cases.some((c) => c.id === id)) throw new CorrectionError(id, 'no case has this id')
  }
  return { cases: out, changed: given.size }
}
