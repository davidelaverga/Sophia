#!/usr/bin/env node
// Generate the specialist module from config/specialists.json (SMC-M03 plan §2.2), after validating the registry
// against config/schemas/specialists.schema.json. Each specialist carries its task kind and the route it runs on as the
// runtime unit records it (config/runtime-unit.json model_routes: provider, model, effort, output ceiling, prices), so
// admission can show the priced route before anyone accepts it (WBC-02); a route the unit does not record fails. The same module is written twice: into the dsh bundle, which derives
// its specialist role presets from it (the bundle archive is self-contained), and into this package, where the API
// resolves research admission against it. The registry is the one source: an id, route or tool policy is never restated.
//   node scripts/generate-specialists.ts          write both specialists.generated.ts files
//   node scripts/generate-specialists.ts --check  fail if the registry is invalid or the module is out of date
//   node scripts/generate-specialists.ts --registry <file>  only validate another registry file (tests)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Ajv2020 } from 'ajv/dist/2020.js'

interface Specialist {
  id: string
  family: string
  task_kind: string
  outputs: string[]
  route: string
  native_tools: string[]
  admission_policy?: string
  prompt_sections?: string[]
  skills?: string[]
  references?: string[]
  image_input?: boolean
}

interface RecordedRoute {
  provider: string
  model: string
  reasoningEffort: string | null
  maxTokens: number
  prices: { input: number; cacheRead: number; cacheWrite: number; output: number }
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const alternate = process.argv.indexOf('--registry')
const registryPath = alternate === -1 ? join(root, 'config', 'specialists.json') : (process.argv[alternate + 1] ?? '')
const schemaPath = join(root, 'config', 'schemas', 'specialists.schema.json')
const unitPath = join(root, 'config', 'runtime-unit.json')
const targets = [
  join(root, 'packages', 'dsh-bundle', 'src', 'specialists.generated.ts'),
  join(root, 'packages', 'contracts', 'src', 'specialists.generated.ts'),
]

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8')) as unknown
const quote = (value: string) => `'${value}'`

/** The source reviewer's tools (WBC-02): a source review has exactly these, and no other specialist has any. */
const SOURCE_REVIEW_TOOLS = ['read_review_source', 'submit_source_review', 'report_review_blocker']

/**
 * The registry's problems beyond its schema: duplicate ids, a PDF output without the tool that renders it, the
 * render inspector without the renderer (it reads PDF renders only, S5b), source-review tools outside a source review
 * (WBC-02), and (SDD-01) a role whose tools cross into another family's: a designer never holds research_* or
 * review_* tools, a reviewer only review_* tools.
 */
function problems(specialists: readonly Specialist[]): string[] {
  const found: string[] = []
  const seen = new Set<string>()
  for (const s of specialists) {
    if (seen.has(s.id)) found.push(`${s.id} is registered twice`)
    seen.add(s.id)
    const renders = s.native_tools.includes('research_render_pdf')
    if (s.outputs.includes('pdf') !== renders) {
      found.push(`${s.id}: a PDF output and the research_render_pdf tool go together`)
    }
    if (s.native_tools.includes('research_inspect_output') !== renders) {
      found.push(`${s.id}: the research_inspect_output and research_render_pdf tools go together`)
    }
    const own = s.task_kind === 'design' ? 'design_' : s.task_kind === 'design_review' ? 'review_' : null
    const foreign = own === null ? [] : s.native_tools.filter((t) => !t.startsWith(own))
    if (foreign.length > 0) found.push(`${s.id}: tools of another role (${foreign.join(', ')})`)
    found.push(...sourceReviewProblems(s))
  }
  return found
}

/** A source review has exactly the source reviewer's tools, and no other specialist has any of them (WBC-02). */
function sourceReviewProblems(s: Specialist): string[] {
  const held = s.native_tools.filter((t) => SOURCE_REVIEW_TOOLS.includes(t))
  if (s.task_kind !== 'source_review')
    return held.length > 0 ? [`${s.id}: only a source review has source-review tools`] : []
  return held.length === SOURCE_REVIEW_TOOLS.length && held.length === s.native_tools.length
    ? []
    : [`${s.id}: a source review has exactly the source-review tools (${SOURCE_REVIEW_TOOLS.join(', ')})`]
}

function load(): Specialist[] {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the repository's own schema file; Ajv strict mode checks it
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Record<string, unknown>
  const validate = new Ajv2020({ allErrors: true, strict: true }).compile<{ specialists: Specialist[] }>(schema)
  const registry = readJson(registryPath)
  if (!validate(registry)) {
    const detail = (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`).join('; ')
    throw new Error(`${registryPath} does not match its schema: ${detail}`)
  }
  const { specialists } = registry
  const found = problems(specialists)
  if (found.length > 0) throw new Error(`${registryPath}: ${found.join('; ')}`)
  return specialists
}

/** The route each specialist runs on, as the runtime unit records it; a route the unit does not record is an error. */
function recordedRoutes(specialists: readonly Specialist[]): Map<string, RecordedRoute> {
  const routes = fields(fields(readJson(unitPath))?.model_routes)
  const found = new Map<string, RecordedRoute>()
  for (const s of specialists) {
    const route = routes?.[s.route]
    if (!isRecordedRoute(route))
      throw new Error(`${s.id}: route ${s.route} is not recorded in config/runtime-unit.json model_routes`)
    found.set(s.route, route)
  }
  return found
}

const fields = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? { ...value } : null

function isRecordedRoute(value: unknown): value is RecordedRoute {
  const r = fields(value)
  const prices = fields(r?.prices)
  return (
    r !== null &&
    prices !== null &&
    typeof r.provider === 'string' &&
    typeof r.model === 'string' &&
    (typeof r.reasoningEffort === 'string' || r.reasoningEffort === null) &&
    Number.isInteger(r.maxTokens) &&
    ['input', 'cacheRead', 'cacheWrite', 'output'].every((k) => typeof prices[k] === 'number')
  )
}

const routeLiteral = (r: RecordedRoute): string =>
  `{ provider: ${quote(r.provider)}, model: ${quote(r.model)}, reasoningEffort: ${r.reasoningEffort === null ? 'null' : quote(r.reasoningEffort)}, ` +
  `maxTokens: ${String(r.maxTokens)}, prices: { input: ${String(r.prices.input)}, cacheRead: ${String(r.prices.cacheRead)}, ` +
  `cacheWrite: ${String(r.prices.cacheWrite)}, output: ${String(r.prices.output)} } }`

function generated(specialists: readonly Specialist[]): string {
  const routes = recordedRoutes(specialists)
  const entries = specialists.map((s) =>
    [
      '  {',
      `    id: ${quote(s.id)},`,
      `    family: ${quote(s.family)},`,
      `    taskKind: ${quote(s.task_kind)},`,
      `    outputs: [${s.outputs.map(quote).join(', ')}],`,
      `    route: ${quote(s.route)},`,
      `    routeSpec: ${routeLiteral(routes.get(s.route) ?? missingRoute(s))},`,
      `    nativeTools: [${s.native_tools.map(quote).join(', ')}],`,
      ...(s.admission_policy ? [`    admissionPolicy: ${quote(s.admission_policy)},`] : []),
      // SDD-01's fields, only where the registry sets them.
      ...(s.prompt_sections ? [`    promptSections: [${s.prompt_sections.map(quote).join(', ')}],`] : []),
      ...(s.skills ? [`    skills: [${s.skills.map(quote).join(', ')}],`] : []),
      ...(s.references ? [`    references: [${s.references.map(quote).join(', ')}],`] : []),
      ...(s.image_input === undefined ? [] : [`    imageInput: ${String(s.image_input)},`]),
      '  },',
    ].join('\n'),
  )
  return [
    '// Generated by packages/contracts/scripts/generate-specialists.ts from config/specialists.json; do not edit.',
    '',
    '/** The specialist roles of the registry: what the bundle composes for each (id, route, native tool policy), with the',
    ' * route as the runtime unit records it (USD per million tokens). */',
    'export const SPECIALISTS = [',
    ...entries,
    '] as const',
    '',
    "export type SpecialistId = (typeof SPECIALISTS)[number]['id']",
    '',
  ].join('\n')
}

function missingRoute(s: Specialist): never {
  throw new Error(`${s.id}: route ${s.route} is not recorded`)
}

if (alternate !== -1) {
  load()
  console.log(`${registryPath} is a valid specialist registry`)
  process.exit(0)
}

const expected = generated(load())
const stale = targets.filter((target) => !existsSync(target) || readFileSync(target, 'utf8') !== expected)

if (!process.argv.includes('--check')) {
  for (const target of stale) writeFileSync(target, expected)
  console.log(stale.length > 0 ? `wrote ${stale.join(', ')}` : 'specialist modules up to date')
} else if (stale.length > 0) {
  console.error(`Stale specialist module: ${stale.join(', ')}; run \`pnpm --filter @sophia/contracts generate\``)
  process.exit(1)
} else {
  console.log('Specialist modules match config/specialists.json')
}
