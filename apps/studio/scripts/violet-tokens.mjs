#!/usr/bin/env node
/**
 * Writes the Violet pilot's tokens as CSS custom properties and typed constants from their W3C DTCG source:
 *
 *   pnpm --filter @sophia/studio violet:tokens            writes src/next/theme/violet.css and tokens.ts
 *   pnpm --filter @sophia/studio violet:tokens -- --check exits 1 when the committed files differ from a fresh run
 *
 * Optional `--tokens <file>` and `--out <dir>` point it elsewhere (the test mutates a copy). The output is
 * deterministic: document order, no dates, no environment. It guarantees that every `{alias}` is resolved and that every
 * property sits under `[data-next]` with the `--vn-` prefix; it does not judge a value (contrast is measured in
 * e2e/next-look.spec.ts).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const THEME = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'next', 'theme')
const SOURCE_NAME = 'sophia-violet.tokens.json'
const COLUMNS = 120
const ALIAS = /^\{([^}]+)\}$/

/** @typedef {{ path: string[], type: string, value: unknown }} Token */

/**
 * @param {unknown} node
 * @returns {node is Record<string, unknown>}
 */
const isRecord = (node) => typeof node === 'object' && node !== null && !Array.isArray(node)

/**
 * Every token of a DTCG tree in document order, each with the `$type` of its nearest group.
 * @param {Record<string, unknown>} group
 * @param {string[]} path
 * @param {string} inherited
 * @returns {Token[]}
 */
function collect(group, path = [], inherited = '') {
  const type = typeof group['$type'] === 'string' ? group['$type'] : inherited
  /** @type {Token[]} */
  const found = []
  for (const [key, child] of Object.entries(group)) {
    if (key.startsWith('$') || !isRecord(child)) continue
    if ('$value' in child) {
      const own = typeof child['$type'] === 'string' ? child['$type'] : type
      found.push({ path: [...path, key], type: own, value: child['$value'] })
    } else found.push(...collect(child, [...path, key], type))
  }
  return found
}

/** @param {string} family one font of a stack */
const font = (family) => (/\s/.test(family) ? `'${family}'` : family)

/**
 * A DTCG value as the CSS it stands for. Throws on a shape this generator does not know, rather than guess.
 * @param {unknown} value
 * @param {string} type
 * @returns {string}
 */
function css(value, type) {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (type === 'fontFamily' && Array.isArray(value)) return value.map((f) => font(String(f))).join(', ')
  if (type === 'cubicBezier' && Array.isArray(value)) return `cubic-bezier(${value.join(', ')})`
  if (type === 'shadow' && Array.isArray(value)) return value.map(oneShadow).join(', ')
  throw new Error(`Unsupported ${type} value: ${JSON.stringify(value)}`)
}

/** @param {unknown} layer one DTCG shadow */
function oneShadow(layer) {
  if (!isRecord(layer)) throw new Error(`A shadow layer must be an object: ${JSON.stringify(layer)}`)
  return [layer['offsetX'], layer['offsetY'], layer['blur'], layer['spread'], layer['color']].map(String).join(' ')
}

/** A `{…}` left inside a value (an alias within a shadow layer or a list) would reach the CSS as text: refuse it. */
const whole = (/** @type {[string, string]} */ pair) => {
  if (/\{[^}]*\}/.test(pair[1])) throw new Error(`${pair[0]}: unresolved alias in "${pair[1]}"`)
  return pair
}

/**
 * The tokens as flat `[dotted path, CSS value]` pairs: aliases resolved, a typography token split into its parts.
 * @param {Token[]} tokens
 * @returns {[string, string][]}
 */
function flatten(tokens) {
  const byPath = new Map(tokens.map((t) => [t.path.join('.'), t]))
  /** @type {(value: unknown, type: string, seen: string[]) => string} */
  const resolve = (value, type, seen) => {
    const alias = typeof value === 'string' ? ALIAS.exec(value)?.[1] : undefined
    if (alias === undefined) return css(value, type)
    const target = byPath.get(alias)
    if (!target) throw new Error(`Unknown alias {${alias}}`)
    if (seen.includes(alias)) throw new Error(`Alias cycle through {${alias}}`)
    return resolve(target.value, target.type, [...seen, alias])
  }
  const PARTS = [
    ['fontFamily', 'family', 'fontFamily'],
    ['fontSize', 'size', 'dimension'],
    ['lineHeight', 'line', 'dimension'],
    ['fontWeight', 'weight', 'fontWeight'],
  ]
  return tokens.flatMap((t) => {
    const dotted = t.path.join('.')
    if (t.type !== 'typography') return [whole([dotted, resolve(t.value, t.type, [])])]
    if (!isRecord(t.value)) throw new Error(`${dotted}: a typography token must be an object`)
    const own = t.value
    return PARTS.map(([key, suffix, type]) => whole([`${dotted}.${suffix}`, resolve(own[key], type, [])]))
  })
}

/** @param {string} dotted `color.ink.primary` → `--vn-color-ink-primary` */
const variable = (dotted) =>
  `--vn-${dotted
    .split('.')
    .map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase())
    .join('-')}`

const HEADER = `Generated by scripts/violet-tokens.mjs from src/next/theme/${SOURCE_NAME}. Do not edit by hand: change the tokens file and run \`pnpm --filter @sophia/studio violet:tokens\`.`

/** One declaration, on two lines when it is longer than the repository's 120 columns, as its formatter writes it. */
const declared = (name, value) => {
  const line = `  ${name}: ${value};`
  return line.length > 120 ? `  ${name}:\n    ${value};\n` : `${line}\n`
}

/** @param {[string, string][]} pairs */
const renderCss = (pairs) =>
  `/* ${HEADER} */\n:root[data-next-room],\n[data-next] {\n${pairs.map(([dotted, value]) => declared(variable(dotted), value)).join('')}}\n`

/** @param {string} text a string literal as Prettier writes it: single quotes unless the text holds one */
const quote = (text) => (text.includes("'") ? `"${text}"` : `'${text}'`)

/**
 * One `'key': 'value',` entry, broken after the colon when Prettier would.
 * @param {string} key
 * @param {string} value
 */
function entry(key, value) {
  const line = `  ${quote(key)}: ${quote(value)},`
  return line.length <= COLUMNS ? `${line}\n` : `  ${quote(key)}:\n    ${quote(value)},\n`
}

/** @param {[string, string][]} pairs */
const renderTs = (pairs) =>
  [
    `// ${HEADER}`,
    '',
    '/** Every token as the CSS value violet.css gives it, by its dotted path in the tokens file. */',
    'export const tokens = {',
    ...pairs.map(([dotted, value]) => entry(dotted, value).trimEnd()),
    '} as const',
    '',
    '/** The custom property each token is written to under `[data-next]`. */',
    'export const tokenVariables = {',
    ...pairs.map(([dotted]) => entry(dotted, variable(dotted)).trimEnd()),
    '} as const',
    '',
    'export type TokenPath = keyof typeof tokens',
    '',
  ].join('\n')

/**
 * The two generated files for a tokens file.
 * @param {string} tokensFile
 * @returns {{ 'violet.css': string, 'tokens.ts': string }}
 */
export function generate(tokensFile) {
  /** @type {unknown} */
  const parsed = JSON.parse(readFileSync(tokensFile, 'utf8'))
  if (!isRecord(parsed)) throw new Error(`${tokensFile} must hold a DTCG group`)
  const pairs = flatten(collect(parsed))
  return { 'violet.css': renderCss(pairs), 'tokens.ts': renderTs(pairs) }
}

/** @param {string[]} argv @param {string} flag */
const valueOf = (argv, flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined)

/** @param {string[]} argv */
function main(argv) {
  const out = valueOf(argv, '--out') ?? THEME
  const files = generate(valueOf(argv, '--tokens') ?? join(THEME, SOURCE_NAME))
  /** @type {('violet.css' | 'tokens.ts')[]} */
  const names = ['violet.css', 'tokens.ts']
  if (!argv.includes('--check')) {
    for (const name of names) writeFileSync(join(out, name), files[name])
    return 0
  }
  const stale = names.filter((name) => {
    try {
      return readFileSync(join(out, name), 'utf8') !== files[name]
    } catch {
      return true
    }
  })
  if (stale.length > 0)
    console.error(`Out of date: ${stale.join(', ')}. Run: pnpm --filter @sophia/studio violet:tokens`)
  return stale.length > 0 ? 1 : 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2))
