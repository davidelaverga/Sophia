import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire, isBuiltin } from 'node:module'
import { dirname, posix, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = fileURLToPath(new URL('../..', import.meta.url))
const require = createRequire(import.meta.url)
// Use the bundler already pinned by Vite. Only the emitted function is placed in the deploy project.
const vite = createRequire(new URL('../../apps/studio/package.json', import.meta.url)).resolve('vite')
const rolldown = createRequire(vite).resolve('rolldown')
interface BundleOptions {
  input: string
  platform: 'node'
  write: false
  external: (id: string) => boolean
  plugins: Array<{
    name: string
    resolveId: (source: string, importer?: string) => string | { id: string; external: true } | null
    load: (id: string) => { code: string; moduleType: 'ts' } | null
  }>
  output: { format: 'esm'; codeSplitting: false; entryFileNames: string; banner: string }
}
type OutputFile = { type: 'asset' } | { type: 'chunk'; code: string; imports: string[]; moduleIds: string[] }

function hasBuild(value: unknown): value is { build: (options: BundleOptions) => Promise<{ output: OutputFile[] }> } {
  return typeof value === 'object' && value !== null && 'build' in value && typeof value.build === 'function'
}
const bundler: unknown = await import(pathToFileURL(rolldown).href)
if (!hasBuild(bundler)) throw new Error('Rolldown build export unavailable')

const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
const [revision = '', destination, packaging = git('rev-parse', 'HEAD').trim()] = process.argv.slice(2)
if (!/^[0-9a-f]{40}$/u.test(revision) || !/^[0-9a-f]{40}$/u.test(packaging) || !destination) {
  throw new Error('Supply an exact 01I or joined commit, a fresh output directory and optionally the packaging commit')
}
const entry = 'viewer-function.ts'
const tracked = new Map(
  [
    'apps/api/src/prototype-preview-transport.ts',
    'apps/api/src/routes/prototype-preview-content.ts',
    'apps/api/src/routes/prototype-preview-fixed.ts',
    'apps/api/src/routes/prototype-preview-presentation.ts',
    'packages/design/src/dom.ts',
    'packages/design/src/prototype-entry-policy.ts',
    'packages/design/src/prototype-manifest.ts',
  ].map((file) => [file, git('show', `${revision}:${file}`)]),
)
const authority = 'deploy/creative-flow-viewer/authority.ts'
for (const file of ['deploy/creative-flow-viewer/index.ts', authority]) {
  tracked.set(file, git('show', `${packaging}:${file}`))
}
const privateMembership = 'packages/persistence/src/creative-flow-private-membership.ts'
if (tracked.get(authority)?.includes(`../../${privateMembership}`)) {
  tracked.set(privateMembership, git('show', `${packaging}:${privateMembership}`))
}
const sessionCa = git('show', `${packaging}:deploy/supabase/prod-ca-2021.crt`)
tracked.set(
  entry,
  `import { viewerEntry } from './deploy/creative-flow-viewer/index.ts';
   import { createFixedPrototypePreviewHandler } from './apps/api/src/routes/prototype-preview-fixed.ts';
   import { FIXED_PREVIEW_ENTRY as entry, FIXED_PREVIEW_SHELL as shell, FIXED_PREVIEW_DOCUMENT as document }
     from './apps/api/src/prototype-preview-transport.ts';
   export default viewerEntry(createFixedPrototypePreviewHandler, {entry, shell, document}, ${JSON.stringify(sessionCa)});`,
)
const design = 'packages/design/viewer-exports.ts'
tracked.set(
  design,
  `export { hasOnlyLocalPrototypeResources, prototypeBootstrapOffset } from './src/prototype-entry-policy.ts';
   export { isPrototypeSha256, prototypeEntrySha256, PROTOTYPE_ENTRY_MAX_BYTES } from './src/prototype-manifest.ts';`,
)
const apiRequire = createRequire(new URL('../../apps/api/package.json', import.meta.url))
const bundled = {
  pg: require.resolve('pg'),
  'css-tree': apiRequire.resolve('css-tree'),
  parse5: apiRequire.resolve('parse5'),
}
const externalOptional = new Set(['pg-native', 'pg-cloudflare'])
const selected = 'viewer-source:'
const output = resolve(destination)

const { output: chunks } = await bundler.build({
  input: `${selected}${entry}`,
  platform: 'node',
  write: false,
  external: (id) => isBuiltin(id) || externalOptional.has(id),
  plugins: [
    {
      name: 'selected-viewer-source',
      resolveId(source, importer) {
        if (source === `${selected}${entry}` && !importer) return source
        if (!importer) return null
        if (!importer.startsWith(selected)) return null
        if (isBuiltin(source)) return { id: source, external: true }
        if (source === 'pg' || source === 'css-tree' || source === 'parse5') return bundled[source]
        if (source === '@sophia/design') return `${selected}${design}`
        const path = posix.join(posix.dirname(importer.slice(selected.length)), source)
        if (tracked.has(path)) return `${selected}${path}`
        throw new Error(`Unexpected dependency of selected viewer files ${source}`)
      },
      load(id) {
        if (!id.startsWith(selected)) return null
        const path = id.slice(selected.length)
        const code = tracked.get(path)
        if (code !== undefined) return { code, moduleType: 'ts' }
        throw new Error(`Unexpected viewer source ${path}`)
      },
    },
  ],
  output: {
    format: 'esm',
    codeSplitting: false,
    entryFileNames: 'index.mjs',
    banner: `import { createRequire as __viewerCreateRequire } from 'node:module'; const require = __viewerCreateRequire(import.meta.url);`,
  },
})

const [chunk] = chunks
const dependencyRoot = `${resolve(repo, 'node_modules/.pnpm')}${sep}`
if (
  chunks.length !== 1 ||
  chunk === undefined ||
  chunk.type !== 'chunk' ||
  chunk.imports.some((id) => !isBuiltin(id)) ||
  chunk.moduleIds.some(
    (id) => !id.startsWith(selected) && !id.startsWith(dependencyRoot) && id !== '\0rolldown/runtime.js',
  )
) {
  throw new Error('Viewer artifact must contain one self-contained Node function')
}
const bundle = '.vercel/output'
const functionDir = `${bundle}/functions/preview.func`
const files = {
  [`${bundle}/config.json`]: JSON.stringify({
    version: 3,
    routes: [
      { src: '^/preview/(entry|shell|document)$', dest: '/preview' },
      { src: '^/.*$', status: 404 },
    ],
  }),
  [`${functionDir}/.vc-config.json`]: JSON.stringify({
    runtime: 'nodejs24.x',
    handler: 'index.mjs',
    launcherType: 'Nodejs',
    shouldAddHelpers: false,
  }),
  [`${functionDir}/index.mjs`]: chunk.code,
}

await mkdir(output)
for (const [file, contents] of Object.entries(files)) {
  const path = resolve(output, file)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, contents, { flag: 'wx' })
}
