// The paths the Studio builds, against those the API serves: whatever isn't served is named in FRONT_TO_BACK.md, so that whoever connects the
// two knows what is left, and nothing served by now is still named there. Both are read from the code itself (its syntax, not its text), so
// a path made in parts, by a helper or in another file is found too.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DOC = 'docs/coordination/VIOLET-PILOT/FRONT_TO_BACK.md'
const START = '/api/v1/'
/** A part of a path that is another each time. */
const ANY = ':x'
/** Only ever the beginning of others, and asked for by nobody. */
const BEGINNINGS = new Set([
  '/api/v1/conversations/:x',
  '/api/v1/projects/:x/contributions/:x',
  '/api/v1/projects/:x/explore/sessions/:x/handoff/:x/exports/:x',
])

const isSource = (name) => /\.tsx?$/u.test(name) && !/\.(?:test|spec|d)\.tsx?$/u.test(name)
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return ['node_modules', 'dist', 'fixtures'].includes(e.name) ? [] : files(join(dir, e.name))
    return isSource(e.name) ? [join(dir, e.name)] : []
  })

const known = new Map()
/** A file's syntax, and what each of its names stands for: here, or in the file it is imported from. */
function read(file) {
  const had = known.get(file)
  if (had) return had
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, kind)
  const names = new Map()
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) names.set(n.name.text, n.initializer)
    if (ts.isFunctionDeclaration(n) && n.name) names.set(n.name.text, n)
    const bindings = ts.isImportDeclaration(n) ? n.importClause?.namedBindings : undefined
    if (bindings && ts.isNamedImports(bindings) && /^\..*\.tsx?$/u.test(n.moduleSpecifier.text))
      for (const e of bindings.elements)
        names.set(e.name.text, {
          from: resolve(dirname(file), n.moduleSpecifier.text),
          name: (e.propertyName ?? e.name).text,
        })
    ts.forEachChild(n, visit)
  }
  visit(tree)
  const is = { tree, names }
  known.set(file, is)
  return is
}
/** What a name stands for, wherever that is written. */
function meant(name, file) {
  let [is, at] = [read(file).names.get(name), file]
  for (let i = 0; is?.from && i < 4; i += 1) {
    at = is.from
    is = read(at).names.get(is.name)
  }
  return is && !is.from ? { is, at } : null
}
const given = (f) =>
  ts.isArrowFunction(f) && !ts.isBlock(f.body) ? f.body : (f.body?.statements?.find(ts.isReturnStatement)?.expression ?? null)

const within = (n) =>
  ts.isAsExpression(n) || ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n)
/** All it can say; null for what isn't known until it runs. */
function texts(n, file, deep = 0) {
  if (!n || deep > 8) return [null]
  const inside = (one) => texts(one, file, deep + 1)
  if (ts.isStringLiteralLike(n)) return [n.text]
  if (within(n)) return inside(n.expression)
  if (ts.isConditionalExpression(n)) return [...inside(n.whenTrue), ...inside(n.whenFalse)]
  if (ts.isTemplateExpression(n))
    return n.templateSpans.reduce(
      (all, span) => all.flatMap((a) => inside(span.expression).map((t) => a + (t ?? ANY) + span.literal.text)),
      [n.head.text],
    )
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)
    return inside(n.left).flatMap((a) => inside(n.right).map((b) => (a ?? ANY) + (b ?? ANY)))
  const isCall = ts.isCallExpression(n)
  const name = isCall ? n.expression : n
  const found = ts.isIdentifier(name) ? meant(name.text, file) : null
  if (!found || ts.isFunctionLike(found.is) !== isCall) return [null]
  return texts(isCall ? given(found.is) : found.is, found.at, deep + 1)
}

/** Without what is asked of it, and with every part that changes alike. */
const plain = (path) =>
  path
    .split(/[?#]/u)[0]
    .replaceAll(/:[A-Za-z_]\w*|\{[^}]*\}/gu, ANY)
    // What is only added to the end of a name is what is asked: `messages${query}`.
    .replaceAll(/([a-z-]):x(?=$|\/)/gu, '$1')
    .replace(/\/+$/u, '')

/** Every path that is written there, with the files it is in. */
function paths(dir) {
  const all = new Map()
  for (const file of files(join(ROOT, dir))) {
    const visit = (n) => {
      if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || ts.isBinaryExpression(n))
        for (const text of texts(n, file))
          if (text?.startsWith(START)) all.set(plain(text), [...(all.get(plain(text)) ?? []), file])
      ts.forEachChild(n, visit)
    }
    visit(read(file).tree)
  }
  return all
}
const isSame = (a, b) => {
  const [one, other] = [a.split('/'), b.split('/')]
  return one.length === other.length && one.every((part, i) => part === other[i] || part === ANY || other[i] === ANY)
}

const [studio, api] = [paths('apps/studio/src'), [...paths('apps/api/src').keys()]]
const isServed = (path) => api.some((one) => isSame(path, one))
const doc = readFileSync(join(ROOT, DOC), 'utf8')
const part = doc.slice(doc.indexOf('## Path ready, not served'), doc.indexOf('## No path yet'))
const named = [...part.matchAll(/^\| `[A-Z]+ (\/api\/v1\/[^`]+)`/gmu)].map(([, path]) => plain(path))

describe('the paths between the Studio and the API', () => {
  it('are found, on both sides and in what is written of them', () => {
    // Were nothing read, nothing would be missing.
    assert.ok(studio.size > 150, `only ${String(studio.size)} in the Studio`)
    assert.ok(api.length > 150, `only ${String(api.length)} in the API`)
    assert.ok(named.length > 0 || !part.includes('| Path |'), `none read in ${DOC}`)
    assert.ok(studio.has('/api/v1/projects/:x/makings/:x/start'), 'a path made in parts isn’t found')
  })
  it('that aren’t served are all written down, with what they are for', () => {
    const left = [...studio.keys()].filter((path) => !isServed(path) && !BEGINNINGS.has(path) && !named.includes(path))
    assert.deepEqual(left, [], `The Studio asks for these and the API doesn’t serve them. Say so in ${DOC}.`)
  })
  it('that are served by now aren’t said to be missing', () => {
    assert.deepEqual(named.filter(isServed), [], `These are served now. Take them out of ${DOC}: they are connected.`)
  })
  it('that are said to be missing are asked for by the Studio', () => {
    assert.deepEqual(
      named.filter((path) => !studio.has(path)),
      [],
      `Nothing in the Studio asks for these. Take them out of ${DOC}.`,
    )
  })
})
