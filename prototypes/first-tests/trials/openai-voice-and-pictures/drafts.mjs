// node drafts.mjs <model> <quality> <complexity> <rounds>: three drafts at once, as in the session.
import { appendFileSync, writeFileSync } from 'node:fs'
import { image, spent } from './lib.mjs'

const [model, quality, complexity, rounds] = process.argv.slice(2)
const style = 'Calm flat illustration for the top of a time-off request page. Soft violet, cream and muted green. Simple shapes, gentle light, lots of empty wall. No people, no text, no letters.'
const prompts = {
  A: `${style} A tidy work desk by a window with a closed laptop, a small lamp and a mug, at the end of the day.`,
  B: `${style} A quiet beach with one empty deck chair and a parasol, low sea.`,
  C: `${style} An empty armchair with a folded blanket beside a tall window, with one potted plant.`,
}
const tag = `${model.split('-').pop()}-${quality}-${complexity}`
for (let r = 0; r < +rounds; r++) {
  const got = await Promise.allSettled(Object.entries(prompts).map(async ([d, prompt]) => {
    const x = await image('generations', { model, prompt, size: '1536x1024', quality, complexity, output_format: 'png', stream: true, partial_images: 2 }, {}, 0.3)
    writeFileSync(`/tmp/oa/pics/${tag}-${d}-${r}.png`, x.final.data)
    x.looks.forEach((l, i) => writeFileSync(`/tmp/oa/pics/${tag}-${d}-${r}-look${i}.png`, l.data))
    return { tag, draft: d, round: r, looks: x.looks.map((l) => l.ms), final: x.final.ms, usd: +x.usd.toFixed(4) }
  }))
  for (const g of got) {
    const row = g.status === 'fulfilled' ? g.value : { tag, round: r, error: String(g.reason).slice(0, 300) }
    appendFileSync('/tmp/oa/drafts.jsonl', JSON.stringify(row) + '\n')
    console.log(JSON.stringify(row))
  }
}
console.log('spent so far', spent().toFixed(3))
