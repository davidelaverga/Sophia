// Builds public/kit3d.js, the 3D parts for lessons, from src/kit3d.mjs, three.js and a clone of github.com/Aaryan1524/Visualize (path in VISUALIZE, folder with three and esbuild in TOOLS).
import { createRequire } from 'node:module'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
const { build } = createRequire(join(resolve(process.env.REPO), 'package.json'))('esbuild')
const here = import.meta.dirname
const engine = join(resolve(process.env.VISUALIZE), 'src/studio/engine-a.ts')
const entry = join(here, 'src/kit3d.build.mjs')
writeFileSync(entry, readFileSync(join(here, 'src/kit3d.mjs'), 'utf8').replace("'ENGINE'", JSON.stringify(engine)))
const about = '/* 3D parts for lessons. Contains three.js (MIT, Copyright 2010-2026 three.js authors, see LICENSE-three) and parts of Visualize (MIT, see LICENSE-visualize). */'
try { await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', nodePaths: [join(resolve(process.env.TOOLS), 'node_modules')], outfile: join(here, 'public/kit3d.js'), banner: { js: about }, legalComments: 'none', logLevel: 'warning' }) } finally { rmSync(entry) }
