// Fetches the fonts and icons from npm into an empty folder, as build-fonts.mjs reads them. Nothing in them is run.
//   node parts.mjs <empty folder>      then      node build-fonts.mjs <the same folder>
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
const to = resolve(process.argv[2] ?? '')
if (!process.argv[2]) throw new Error('Say which folder: node parts.mjs <empty folder>')
mkdirSync(to, { recursive: true })
if (readdirSync(to).length > 0) throw new Error(`${to} is not empty`)
const all = readFileSync(join(import.meta.dirname, 'parts.txt'), 'utf8').split('\n').filter(Boolean)
execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', to, ...all], { stdio: ['ignore', 'ignore', 'inherit'] })
for (const file of readdirSync(to)) {
  const name = file.replace(/-\d+\.\d+.*$/, '')
  mkdirSync(join(to, name))
  execFileSync('tar', ['-xzf', join(to, file), '-C', join(to, name), '--strip-components=1'])
  // What build-fonts.mjs looks for lies deeper in there: the Latin letters of a font, and the names icons had before.
  if (name.startsWith('fontsource-')) {
    const files = readdirSync(join(to, name, 'files')).filter((f) => /-latin-(wght|\d+)-(normal|italic)\.woff2$/.test(f))
    for (const f of files) renameSync(join(to, name, 'files', f), join(to, name, f))
  }
  if (name === 'lucide') renameSync(join(to, name, 'dist/esm/iconsAndAliases.mjs'), join(to, name, 'iconsAndAliases.mjs'))
  rmSync(join(to, file))
}
console.log(all.length, 'packages in', to)
