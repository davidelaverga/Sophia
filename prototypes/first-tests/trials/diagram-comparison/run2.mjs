import { EnvHttpProxyAgent, fetch, setGlobalDispatcher } from 'undici'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
setGlobalDispatcher(new EnvHttpProxyAgent())
const DD = '/home/user/skills-in/diagram-design/skills/diagram-design', AR = '/home/user/skills-in/archify/archify/bin/archify.mjs'
const rd = (f) => readFileSync(f, 'utf8')
const facts = rd('facts.txt')
const Q = {
  architecture: 'How is Omi built, technically? Draw its architecture: from the wearable to the stored, searchable conversation, with what each part does and which protocol connects them.',
  sequence: 'What happens, message by message, in one live Omi recording: from opening the connection to the finished conversation? Include what happens when the Pusher service is down.',
}
let sum = 0.95
async function ask(messages, max = 14000) {
  if (sum > 1.3) throw new Error('limit')
  const s = performance.now()
  const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer added-by-proxy' }, body: JSON.stringify({ model: 'gpt-6.3-astra', reasoning_effort: 'medium', max_completion_tokens: max, messages }) })
  const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j))
  const u = j.usage, d = u.prompt_tokens_details ?? {}, c = d.cached_tokens ?? 0, w = d.cache_write_tokens ?? 0
  const usd = ((u.prompt_tokens - c - w) * 8 + c * 0.4 + w * 10 + u.completion_tokens * 40) / 1e6; sum += usd
  return { text: j.choices[0].message.content.replace(/^```\w*\n|\n```\s*$/g, ''), s: (performance.now() - s) / 1000, usd, out: u.completion_tokens }
}
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
const log = []
async function html(f, png) { const p = await b.newPage({ viewport: { width: 1000, height: 700 } }); await p.goto('file://' + f); await p.waitForTimeout(500); await p.screenshot({ path: png, fullPage: true }); await p.close() }
async function svg(f, png) { const p = await b.newPage({ viewport: { width: 1000, height: 400 } }); await p.setContent(`<body style="margin:12px">${rd(f).replace(/<\?xml.*?\?>/, '')}<style>svg{width:100%;height:auto}</style>`); await p.waitForTimeout(300); await p.screenshot({ path: png, fullPage: true }); await p.close() }
async function repo(code, png) {
  const p = await b.newPage({ viewport: { width: 1100, height: 900 } })
  await p.route('**/api/**', (r) => r.request().url().endsWith('/write') ? r.fulfill({ body: code.split('\n').map((l) => JSON.stringify({ word: l + '\n' })).join('\n') + '\n{"done":true}\n' }) : r.fulfill({ json: { ok: true, seen: '', problem: null, fix: null, ms: 1 } }))
  await p.goto('http://localhost:4752/'); await p.fill('#words', 'x'); await p.press('#words', 'Enter'); await p.waitForTimeout(2500)
  await p.addStyleTag({ content: '#stage{height:auto!important;overflow:visible!important} body{height:auto}' }); await p.waitForTimeout(300)
  await p.locator('#view').screenshot({ path: png }); await p.close()
}
const img = (png) => ({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + readFileSync(png).toString('base64'), detail: 'high' } })
const task = (t) => `${Q[t]}\n\nUse only these facts:\n${facts}`
const ways = {
  async now(t, o) {
    const sys = rd('/tmp/oa/ex/repo-prompt.txt') + '\n\nThe answer is one technical diagram for a technical reader. root = Col([diagram]); diagram holds a Title, one Svg drawing and nothing else but at most two short captions. No SearchImage, no Table, no Cards beside each other instead of the drawing. In the drawing every label has free room: no line runs through it, arrowheads end just before what they point at.'
    const m = [{ role: 'system', content: sys }, { role: 'user', content: task(t) }]
    const a = await ask(m); writeFileSync(o + '-1.txt', a.text); await repo(a.text, o + '-1.png')
    const r = await ask([...m, { role: 'assistant', content: a.text }, { role: 'user', content: [{ type: 'text', text: 'This is how it looks. If something is unreadable, crossed, cut off, misplaced or wrong, output the whole corrected page. If all is right, output only OK.' }, img(o + '-1.png')] }])
    const fine = r.text.trim() === 'OK'; if (!fine) { writeFileSync(o + '-2.txt', r.text); await repo(r.text, o + '-2.png') }
    return [a, r, { fine }]
  },
  async design(t, o) {
    const sk = rd(DD + '/SKILL.md'); const part = sk.slice(sk.indexOf('## 1. Philosophy'), sk.indexOf('## 11. Importing'))
    const ref = ['style-guide', 'drawing-checklist', 'primitives-core', 'layout-budget', 'type-' + t].map((f) => `# ${f}\n${rd(`${DD}/references/${f}.md`).slice(0, 15000)}`).join('\n\n')
    const sys = `Follow this diagram design skill. Unattended run: keep the default skin with system fonts (no font link), type ${t}, detail balanced (at most 12 nodes here), audience engineer. You cannot run scripts; they are run for you. Output only the finished self-contained HTML file.\n\n${part}\n\n${ref}\n\n# assets/template.html\n${rd(DD + '/assets/template.html')}`
    const m = [{ role: 'system', content: sys }, { role: 'user', content: task(t) }]
    const a = await ask(m); writeFileSync(o + '-1.html', a.text); await html(process.cwd() + '/' + o + '-1.html', o + '-1.png')
    const chk = (f) => ['self_check.py', 'verify_geometry.py'].map((s) => { const r = spawnSync('python3', ['-I', `${DD}/scripts/${s}`, f], { encoding: 'utf8' }); return `${s} (exit ${r.status}):\n${(r.stdout + r.stderr).slice(0, 5000)}` }).join('\n')
    const found = chk(o + '-1.html')
    const r = await ask([...m, { role: 'assistant', content: a.text }, { role: 'user', content: [{ type: 'text', text: `The checks say:\n${found}\n\nThis is how it looks. Fix every finding and every defect you see, and output the whole corrected file. If nothing is wrong, output only OK.` }, img(o + '-1.png')] }])
    const fine = r.text.trim() === 'OK'; let after = ''; if (!fine) { writeFileSync(o + '-2.html', r.text); after = chk(o + '-2.html'); await html(process.cwd() + '/' + o + '-2.html', o + '-2.png') }
    return [a, r, { fine, found, after }]
  },
  async archify(t, o) {
    const guide = execFileSync('node', [AR, 'guide', '--draft', t], { encoding: 'utf8' })
    const m = [{ role: 'system', content: `Write one Archify diagram as JSON. Follow this guide. At most 12 components and 14 connections: merge what always travels together, keep the main path clear. No repository sources, no cards, no meta.repository. Output only the JSON.\n\n${guide}` }, { role: 'user', content: task(t) }]
    const make = (text, n) => { const j = `${o}-${n}.json`, v = `${o}-${n}.svg`; writeFileSync(j, text); if (existsSync(v)) execFileSync('unlink', [v]); const s = performance.now(); const r = spawnSync('node', [AR, 'export-svg', t, j, v, '--theme', 'light', '--json'], { encoding: 'utf8' }); return { v, ok: r.status === 0 && existsSync(v), msg: (r.stdout + r.stderr).slice(0, 6000), ms: Math.round(performance.now() - s) } }
    const a = await ask(m); const all = [a]; let last = make(a.text, 1); const notes = [last]
    if (last.ok) await svg(last.v, o + '-1.png')
    for (let n = 2; n <= 3 && !last.ok; n++) { const r = await ask([...m, { role: 'assistant', content: all.at(-1).text }, { role: 'user', content: `It was refused:\n${last.msg}\n\nOutput the whole corrected JSON.` }]); all.push(r); last = make(r.text, n); notes.push(last); if (last.ok) await svg(last.v, `${o}-${n}.png`) }
    return [...all, { notes: notes.map((n) => ({ ok: n.ok, ms: n.ms, msg: n.ok ? '' : n.msg.slice(0, 1500) })) }]
  },
}
const only = process.argv.slice(2)
await Promise.all(['architecture'].flatMap((t) => Object.entries(ways).filter(([w]) => !only.length || only.includes(w)).map(async ([w, f]) => {
  try { const r = await f(t, `out/${t}-${w}-small`); const c = r.filter((x) => x.s); console.log(t, w, c.map((x) => `${x.s.toFixed(1)} s, ${x.out} tok, $${x.usd.toFixed(3)}`).join(' | ')); console.log(JSON.stringify(r.at(-1)).slice(0, 2500)) } catch (e) { console.log(t, w, 'FAILED', String(e).slice(0, 600)) }
})))
console.log('$' + sum.toFixed(3)); await b.close()
