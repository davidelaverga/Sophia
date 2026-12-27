import { H, charge, fetch, guard, spent } from './lib.mjs'
import { core } from './try/core.mjs'
import { writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const c = core({ key: H.authorization.slice(7), fetch, charge, guard: () => guard(0.03) })
const D = (a, b, d) => ({ A: { idea: 'a tidy desk', status: a }, B: { idea: 'a quiet beach', status: b }, C: { idea: 'an armchair by a window', status: d } })
const empty = { drafts: {}, onThePage: null, selectedPart: null, version: 'B2' }
const busy = { ...empty, drafts: D('being drawn', 'being drawn', 'being drawn') }
const ready = { ...empty, drafts: D('ready', 'dropped', 'ready') }
const on = { ...ready, onThePage: 'C' }
const sel = { ...on, selectedPart: 'the window' }
const cases = [
  [empty, 'Person: This page needs a picture. Something calm, about taking time off.', 'draw_drafts'],
  [busy, 'Sophia: I have started three. Is it more about a holiday, or about rest?\nPerson: Rest. And please, no beach.', 'drop_drafts:B'],
  [busy, 'Person: Not the desk, it feels like work.', 'drop_drafts:A'],
  [busy, 'Person: How long will it take?', 'nothing_to_do'],
  [ready, 'Sophia: Two are ready.\nPerson: I like the one with the armchair. Put that on the page.', 'put_on_page:C'],
  [ready, 'Person: The other one. Not the desk.', 'put_on_page:C'],
  [sel, 'Person: Could you make this part warmer? Like evening light.', 'change_part'],
  [on, 'Person: Could you make this part warmer?', 'nothing_to_do'],
  [sel, 'Person: Actually make it look like it is raining outside.', 'change_part'],
  [sel, 'Person: Do you think the page feels calm enough?', 'nothing_to_do'],
  [on, 'Person: Lovely, keep it. I have to go now.', 'save_version'],
  [on, 'Person: None of these. Show me three with a garden.', 'draw_drafts'],
]
const rows = (await Promise.all([0, 1].flatMap(() => cases.map(async ([page, talk, want]) => {
  const r = await c.decide(talk, page)
  const got = r.actions.map((a) => a.name + (a.args.letters ? ':' + a.args.letters.join('') : a.args.letter ? ':' + a.args.letter : ''))
  return { want, got, ok: got.length === 1 && got[0] === want, ms: r.ms, said: talk.split('\n').at(-1), args: r.actions[0]?.args }
}))))
writeFileSync('acts.json', JSON.stringify(rows, null, 1))
const ms = rows.map((r) => r.ms).sort((a, b) => a - b)
console.log('right', rows.filter((r) => r.ok).length, 'of', rows.length, 'median', ms[12], 'slowest', ms.at(-1))
rows.filter((r) => !r.ok).forEach((r) => console.log(r.want, '<>', r.got.join(' + '), '|', r.said))
const url = (f) => 'data:image/jpeg;base64,' + readFileSync(f).toString('base64')
for (const d of 'AC') {
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").resize((768,512)).save(sys.argv[2])', `pics/flare-medium-low-${d}-0.png`, `${d}.jpg`])
  const p = await c.parts(url(`${d}.jpg`))
  writeFileSync(`parts-${d}.json`, JSON.stringify(p))
  console.log(d, p.ms, 'ms', p.parts.map((x) => `${x.name} [${x.changes.join(' / ')}]`).join('; '))
}
console.log('spent', spent().toFixed(3))
