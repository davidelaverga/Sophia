// One explanation as text: whole statements, its parts, the lines to say, and what the repo's own reader finds wrong.
import { createParser, mergeStatements, type LibraryJSONSchema } from '@openuidev/lang-core'

export type Step = { part: string; say: string; set: Record<string, unknown> }
/** What Sophia says when the person presses a named thing in a drawing. */
export type BoxLine = { part: string; box: string; say: string }
/** `try` marks a part that is better tried in a small model than read. */
export type Part = { title: string; about: string; try?: boolean }
/** How a page ends: what Sophia offers, and after an overview the parts of the topic. */
export type Next = { say: string; plan: Part[] }

/** Splits what the model wrote so far into whole statements and lines to say. A half-written last line is left for later. */
export function split(text: string, done: boolean): { code: string; steps: Step[]; boxes: BoxLine[]; next: Next | null } {
  const lines = text.split('\n').filter((l) => !l.trim().startsWith('```'))
  if (!done) lines.pop()
  const steps: Step[] = []
  const boxes: BoxLine[] = []
  const code: string[] = []
  let next: Next | null = null
  for (const l of lines) {
    const end = l.trim().match(/^\/\/\s*NEXT\s+(\{.*\})$/)
    if (end) {
      try {
        const n = JSON.parse(end[1]!)
        const plan = (Array.isArray(n.plan) ? n.plan : []).filter((p: Part) => typeof p?.title === 'string' && typeof p.about === 'string').slice(0, 5).map((p: Part) => ({ title: p.title, about: p.about, ...(p.try === true && { try: true }) }))
        if (typeof n.say === 'string') next = { say: n.say, plan }
      } catch { /* without an offer she only asks whether it is clear */ }
      continue
    }
    const press = l.trim().match(/^\/\/\s*BOX\s+(\{.*\})$/)
    if (press) {
      try {
        const b = JSON.parse(press[1]!)
        if ([b.part, b.box, b.say].every((x) => typeof x === 'string')) boxes.push({ part: b.part, box: b.box, say: b.say })
      } catch { /* a press on it is answered from what is seen */ }
      continue
    }
    const at = l.trim().match(/^\/\/\s*SAY\s+(\{.*\})$/)
    // The language finds with three arguments; a fourth, such as "==", would empty the part.
    if (!at) { code.push(l.replace(/(@Find\(\s*\$?\w+\s*,\s*"\w+"\s*,)\s*"=="\s*,/g, '$1')); continue }
    try {
      const s = JSON.parse(at[1]!)
      if (typeof s.say === 'string' && typeof s.part === 'string') steps.push({ part: s.part, say: s.say, set: s.set && typeof s.set === 'object' ? s.set : {} })
    } catch { /* a line that cannot be read is not said */ }
  }
  return { code: code.join('\n'), steps, boxes, next }
}

/** The names root lists, in order. */
export function partsOf(code: string): string[] {
  const m = code.match(/^\s*root\s*=\s*Col\(\s*\[([^\]]*)\]/m)
  return m ? m[1]!.split(',').map((s) => s.trim()).filter((s) => /^[A-Za-z_]\w*$/.test(s)) : []
}

function statements(code: string): Map<string, string> {
  const out = new Map<string, string>()
  let name = ''
  for (const l of code.split('\n')) {
    const m = l.match(/^(\$?[A-Za-z_]\w*)\s*=(?!=)/)
    if (m) { name = m[1]!; out.set(name, l) } else if (name) out.set(name, `${out.get(name)}\n${l}`)
  }
  return out
}

/** The statements of `to` that `from` does not have in the same words. */
export function altered(from: string, to: string): string {
  const [a, b] = [statements(from), statements(to)]
  return [...b].filter(([name, text]) => a.get(name)?.trim() !== text.trim()).map(([, text]) => text).join('\n')
}

/** A part with everything it uses. */
export function closure(code: string, part: string): string {
  const all = statements(code)
  const take = new Set<string>()
  const go = (n: string) => {
    if (take.has(n) || !all.has(n)) return
    take.add(n)
    const bare = all.get(n)!.replace(/"(?:[^"\\]|\\.)*"/g, '""')
    for (const w of bare.match(/\$?[A-Za-z_]\w*/g) ?? []) if (w !== n) go(w)
  }
  go(part)
  return [...take].map((n) => all.get(n)).join('\n')
}

/** The line of the page a photo belongs to, for whoever chooses it. */
export const lineWith = (code: string, query: string) => code.split('\n').find((l) => l.includes(`SearchImage(${JSON.stringify(query)}`))?.slice(0, 900) ?? ''

/** What the repo's own reader finds wrong: names that do not exist, wrong kinds of values. */
export function reader(schema: LibraryJSONSchema) {
  const parser = createParser(schema)
  return (code: string, part: string): string[] => {
    const own = closure(code, part)
    if (!own) return [`the part ${part} is used but never defined`]
    const { meta } = parser.parse(`root = Col([${part}])\n${own}`)
    return [...meta.unresolved.map((n) => `the name ${n} is used but never defined`), ...meta.errors.map((e) => `${e.component}: ${e.message}`)]
  }
}

/** Names a part uses that have not been written yet. While the page is still arriving that is no fault. */
export function missing(code: string, part: string): boolean {
  const all = statements(code)
  const seen = new Set<string>()
  const go = (n: string): boolean => {
    if (seen.has(n)) return false
    seen.add(n)
    if (!all.has(n)) return true
    const bare = all.get(n)!.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/^\$?\w+\s*=/, '')
    // Lists and arguments hold plain names; keys end in a colon, functions in a bracket, loop names stand in quotes.
    const loops = [...all.get(n)!.matchAll(/@Each\([^"]*"(\w+)"/g)].map((m) => m[1])
    return [...bare.matchAll(/(?<![\w.@$])(\$?[A-Za-z_]\w*)(?!\w*\s*[:(])/g)].some((m) => !['true', 'false', 'null', ...loops].includes(m[1]!) && go(m[1]!))
  }
  return go(part)
}

type Option = { value: unknown; label: string }
/** The controls of a page with the places they can be moved to. */
export function controlsOf(code: string, vars: Record<string, unknown>): Record<string, { now: unknown; options: Option[] }> {
  const out: Record<string, { now: unknown; options: Option[] }> = {}
  const add = (name: string, options: Option[]) => { if (options.length > 1) out[name] = { now: vars[name] ?? code.match(new RegExp(`^\\${name}\\s*=\\s*"?([^"\\n]*)`, 'm'))?.[1], options: options.slice(0, 40) } }
  for (const m of code.matchAll(/\b(?:Select|SegmentedControl|RadioGroup)\(\s*(\$\w+)\s*,\s*(\[[^\]]*\])/g)) {
    try {
      const list = JSON.parse(m[2]!.replace(/([{,]\s*)(\w+)\s*:/g, '$1"$2":')) as (string | { value: string; label: string })[]
      add(m[1]!, list.map((o) => (typeof o === 'string' ? { value: o, label: o } : { value: o.value, label: o.label })))
    } catch { /* options made by a formula are left to the page */ }
  }
  for (const m of code.matchAll(/\bSlider\(\s*(\$\w+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)(?:\s*,\s*([\d.]+))?/g)) {
    const [from, to, step] = [Number(m[2]), Number(m[3]), Number(m[4] ?? 1)]
    const n = Math.min(39, Math.round((to - from) / step))
    add(m[1]!, Array.from({ length: n + 1 }, (_, i) => { const v = Number((from + Math.round(((to - from) / step) * (i / n)) * step).toFixed(6)); return { value: v, label: String(v) } }))
  }
  return out
}

export const patch = (code: string, change: string) => (code ? mergeStatements(code, change) : change)
