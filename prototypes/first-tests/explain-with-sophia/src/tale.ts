// One explanation as text: whole statements, its parts, the lines to say, and what the repo's own reader finds wrong.
import { createParser, mergeStatements, type LibraryJSONSchema } from '@openuidev/lang-core'

export type Step = { part: string; say: string; set: Record<string, unknown> }

/** Splits what the model wrote so far into whole statements and lines to say. A half-written last line is left for later. */
export function split(text: string, done: boolean): { code: string; steps: Step[] } {
  const lines = text.split('\n').filter((l) => !l.trim().startsWith('```'))
  if (!done) lines.pop()
  const steps: Step[] = []
  const code: string[] = []
  for (const l of lines) {
    const at = l.trim().match(/^\/\/\s*SAY\s+(\{.*\})$/)
    if (!at) { code.push(l); continue }
    try {
      const s = JSON.parse(at[1]!)
      if (typeof s.say === 'string' && typeof s.part === 'string') steps.push({ part: s.part, say: s.say, set: s.set && typeof s.set === 'object' ? s.set : {} })
    } catch { /* a line that cannot be read is not said */ }
  }
  return { code: code.join('\n'), steps }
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

export const patch = (code: string, change: string) => (code ? mergeStatements(code, change) : change)
