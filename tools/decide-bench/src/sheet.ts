// The labelling sheets: each case in words a person can judge, and the way back from a filled sheet to the owner's
// labels. The BLIND sheet is the primary one: it shows no draft and no reason, and it lists what can be ordered in no
// meaningful order, so nothing anchors the label. The drafts sheet (tuning set) shows the script's guess beside each
// case for review. Pure: text in, text out. An entry that cannot be read is reported with its case id and changes nothing.
import { orderCandidates } from '../../../apps/studio/src/next/decide/rules.ts'
import { WEIGHTS } from './cases.ts'
import type { Case, OrderCase, Signals } from './cases.ts'
import { NOW, besideLead, movable, toCandidate } from './play.ts'

export const BLIND_HEADER = ['id', 'use', 'what the person has in front of them', 'options', 'your label']
export const DRAFTS_HEADER = [
  'id',
  'use',
  'what the person has in front of them',
  'options',
  'draft (a script’s guess)',
  'why the script says so',
  'your correction',
]
/** What the owner writes when a draft is right. Not accepted on a held-out case: those are labelled blind. */
export const AGREED = 'ok'
const THEN = ' > '
const LETTERS = 'ABCDEFGHIJKL'

const span = (minutes: number): string => {
  const m = Math.abs(minutes)
  if (m < 60) return `${String(m)} min`
  return m < 2880 ? `${String(Math.round(m / 60))} h` : `${String(Math.round(m / 1440))} d`
}

/** One item in words, without its id: the id means nothing to a person. */
function signalsInWords(s: Signals): string {
  const parts: string[] = []
  if (s.expiresInMin !== null)
    parts.push(s.expiresInMin < 0 ? `expired ${span(s.expiresInMin)} ago` : `expires in ${span(s.expiresInMin)}`)
  if (s.waitingMin !== null) parts.push(`waited ${span(s.waitingMin)}`)
  if (s.blocksOthers) parts.push('blocks others')
  if (s.mine) parts.push('their own')
  parts.push(`${String(s.activity)} events today`)
  return `${s.kind} (${parts.join(', ')})`
}

/** The items a person may order, lettered in the order the case holds them (shuffled, so it says nothing). */
export function lettered(c: OrderCase): { letter: string; signals: Signals }[] {
  const free = new Set(movable(c).ids)
  return c.input.candidates.filter((s) => free.has(s.id)).map((signals, i) => ({ letter: LETTERS[i] ?? '?', signals }))
}

function describeOrder(c: OrderCase): { what: string; options: string } {
  const byId = new Map(c.input.candidates.map((s) => [s.id, s]))
  const letters = lettered(c)
  const free = new Set(letters.map((l) => l.signals.id))
  const fixed = orderCandidates(c.input.candidates.map(toCandidate), NOW)
    .filter((x) => !free.has(x.id))
    .flatMap((x) => byId.get(x.id) ?? [])
  const [lead, ...held] = fixed
  const then = held.length === 0 ? '' : ` Also fixed ahead by the hard rules: ${held.map(signalsInWords).join('; ')}.`
  const yours = letters.map((l) => `${l.letter} = ${signalsInWords(l.signals)}`).join('; ')
  const places = movable(c).places
  return {
    what: `Lead card (fixed): ${lead ? signalsInWords(lead) : 'none'}.${then} Yours to order, listed in no particular order: ${yours}`,
    options: `${String(places)} letter${places === 1 ? '' : 's'} for the free places beside the lead, first to last, joined by "${THEN.trim()}"`,
  }
}

/** A label's ids as the letters the sheet uses. */
function asLetters(c: OrderCase, ids: readonly string[]): string {
  const byId = new Map(lettered(c).map((l) => [l.signals.id, l.letter]))
  return ids.flatMap((id) => byId.get(id) ?? []).join(THEN)
}

const yes = (v: boolean): string => (v ? 'yes' : 'no')

function describe(c: Case): { what: string; options: string; draft: string } {
  if (c.use === 'order') return { ...describeOrder(c), draft: asLetters(c, c.label.value) }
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

/** The blind sheet: every case in words and an empty last column. No draft, no reason. */
export function toBlindSheet(cases: readonly Case[]): string {
  const rows = cases.map((c) => {
    const d = describe(c)
    return [c.id, c.use, d.what, d.options, '']
  })
  return `${[BLIND_HEADER, ...rows].map(line).join('\n')}\n`
}

/** The drafts sheet: the script's guess and its reason beside each case, and an empty last column. */
export function toDraftsSheet(cases: readonly Case[]): string {
  const rows = cases.map((c) => {
    const d = describe(c)
    return [c.id, c.use, d.what, d.options, d.draft, c.label.reason, '']
  })
  return `${[DRAFTS_HEADER, ...rows].map(line).join('\n')}\n`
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

const CORRECTED = 'Labelled by the owner.'

/** The same case with its draft confirmed as the owner's. */
function confirmed(c: Case): Case {
  if (c.heldOut) throw new CorrectionError(c.id, 'a held-out case is labelled blind: write the label itself, not "ok"')
  if (c.use === 'order') return { ...c, label: { ...c.label, status: 'corrected' } }
  if (c.use === 'weight') return { ...c, label: { ...c.label, status: 'corrected' } }
  return { ...c, label: { ...c.label, status: 'corrected' } }
}

function orderFrom(c: OrderCase, words: string): Case {
  const byLetter = new Map(lettered(c).map((l) => [l.letter, l.signals.id]))
  const letters = words.split('>').map((w) => w.trim().toUpperCase())
  const wanted = movable(c).places
  const picks = letters.flatMap((l) => byLetter.get(l) ?? [])
  if (letters.length !== wanted || picks.length !== wanted || new Set(picks).size !== wanted)
    throw new CorrectionError(c.id, `write ${String(wanted)} of this case's letters, each once, joined by ">"`)
  return { ...c, label: { value: besideLead(c, picks), status: 'corrected', reason: CORRECTED } }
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
  return orderFrom(c, words)
}

/**
 * The cases with every filled entry applied: the last column of either sheet. A row left empty leaves its case as it
 * is. Throws for a sheet whose header is neither of the two.
 */
export function applySheet(cases: readonly Case[], sheet: string): { cases: Case[]; changed: number } {
  const [header, ...rows] = parseCsv(sheet)
  const last = (header?.length ?? 0) - 1
  if (last !== BLIND_HEADER.length - 1 && last !== DRAFTS_HEADER.length - 1)
    throw new CorrectionError('the sheet', 'its header is not one this benchmark writes')
  const given = new Map<string, string>()
  for (const row of rows) {
    const id = row[0] ?? ''
    const words = (row[last] ?? '').trim().toLowerCase()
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
