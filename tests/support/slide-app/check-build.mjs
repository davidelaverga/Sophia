// Confirm a production build strips the rehearsal even with both local flags set.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../apps/studio/', import.meta.url))
const { build } = await import(createRequire(join(root, 'package.json')).resolve('vite'))
process.env.VITE_SC1_LOCAL_SLIDES = '1'
process.env.VITE_SC1_SLIDE_PROVIDER = 'live'
const output = await build({ root, envDir: false, mode: 'production', build: { write: false } })
const chunks = [output].flat().flatMap((bundle) => bundle.output.filter((item) => item.type === 'chunk'))
assert(chunks.length > 0)
for (const chunk of chunks) {
  assert.doesNotMatch(chunk.code, /__local_slides|X-Local-Slides|Save and ask slide specialist/, chunk.fileName)
}
console.log('Production chunks without local slide dispatch', chunks.length)
