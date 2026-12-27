// node edits.mjs <flare|sunburst> <how: mask|words> <task,task,...>: change one area, then measure what moved outside it.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { image, spent } from './lib.mjs'

const src = (d) => `/tmp/oa/pics/flare-medium-low-${d}-0.png`
export const tasks = {
  'C-window': { on: 'C', rects: [[1072, 0, 1490, 810]], say: 'Make the view and light in the window a warm evening sunset.', part: 'the window' },
  'C-plant': { on: 'C', rects: [[8, 222, 385, 560], [8, 560, 325, 870]], say: 'Remove the potted plant and continue the wall and floor behind it.', part: 'the plant' },
  'C-chair': { on: 'C', rects: [[325, 435, 925, 940]], say: 'Make the armchair a muted sage green. Keep its shape and the blanket.', part: 'the armchair' },
  'A-lamp': { on: 'A', rects: [[295, 348, 540, 740]], say: 'Remove the desk lamp and continue the wall and desk behind it.', part: 'the lamp' },
  'A-mug': { on: 'A', rects: [[1092, 622, 1270, 780]], say: 'Make the mug warm terracotta. Keep its shape.', part: 'the mug' },
  'A-window': { on: 'A', rects: [[1062, 0, 1536, 612]], say: 'Make the view in the window a calm blue night with a small moon.', part: 'the window' },
}
const [who, how, which] = process.argv.slice(2)
const names = which === 'all' ? Object.keys(tasks) : which.split(',')
await Promise.all(names.map(async (name) => {
  const t = tasks[name]
  const maskFile = `/tmp/oa/pics/${how}-${name}.png`
  if (how !== 'words') execFileSync('python3', ['/tmp/oa/measure.py', how, maskFile, JSON.stringify(t.rects), src(t.on)])
  const files = { image: { data: readFileSync(src(t.on)), type: 'image/png', name: 'image.png' } }
  if (how !== 'words') files[how === 'markup' ? 'markup' : 'mask'] = { data: readFileSync(maskFile), type: 'image/png', name: 'mask.png' }
  const prompt = how === 'markup' ? `Inside the red outline: ${t.say} Change only that. Keep everything else exactly the same, and leave no red outline in the result.` : `${t.say} Change only ${t.part}. Keep everything else exactly the same.`
  const out = `/tmp/oa/pics/edit-${name}-${who}-${how}.png`
  try {
    const x = await image('edits', { model: `gpt-image-2.6-${who}`, prompt, size: '1536x1024', quality: 'medium', complexity: 'low', output_format: 'png', stream: true, partial_images: 1 }, files, 0.3)
    writeFileSync(out, x.final.data)
    const m = JSON.parse(execFileSync('python3', ['/tmp/oa/measure.py', 'compare', src(t.on), out, JSON.stringify(t.rects), out.replace('.png', '-joined.png')]).toString())
    const row = { name, who, how, look: x.looks[0]?.ms ?? null, final: x.final.ms, usd: +x.usd.toFixed(4), ...m }
    appendFileSync('/tmp/oa/edits.jsonl', JSON.stringify(row) + '\n')
    console.log(JSON.stringify(row))
  } catch (e) {
    console.log(name, who, how, 'failed', String(e).slice(0, 300))
  }
}))
console.log('spent so far', spent().toFixed(3))
