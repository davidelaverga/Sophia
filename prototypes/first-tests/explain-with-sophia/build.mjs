// Builds page.js, page.css and repo-prompt.txt from this folder and a clone of thesysdev/open-intelligent-ui (path in REPO).
import { createRequire } from 'node:module'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const repo = process.env.REPO
const need = createRequire(join(repo, 'package.json'))
const { build } = need('esbuild')
const here = import.meta.dirname
const r = await build({
  entryPoints: [join(here, 'src/main.tsx')], bundle: true, minify: true, format: 'esm', jsx: 'automatic', target: 'chrome120',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_BASE_PATH': '""', 'process.env': '{}' },
  alias: { '@': join(repo, 'src'), 'modern-screenshot': process.env.SHOT }, nodePaths: [join(repo, 'node_modules')],
  loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'empty' }, outfile: join(here, 'page.js'), logLevel: 'warning', write: true, metafile: true,
})
const css = join(here, 'page.css')
writeFileSync(css, `${readFileSync(css, 'utf8')}\n${readFileSync(join(here, 'src/page.css'), 'utf8')}`)
copyFileSync(join(repo, 'src/generated/system-prompt.txt'), join(here, 'repo-prompt.txt'))
for (const [k, v] of Object.entries(r.metafile.outputs)) console.log(k.split('/').at(-1), Math.round(v.bytes / 1000), 'KB')
