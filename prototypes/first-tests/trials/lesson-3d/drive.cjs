const { chromium } = require('playwright')
const file = process.argv[2], tag = process.argv[3] ?? 'd'
;(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 760 } })
  p.on('pageerror', (e) => console.log('ERR', String(e.stack).slice(0, 400)))
  const shot = (n) => p.screenshot({ path: `/tmp/${tag}-${n}.jpg`, type: 'jpeg', quality: 80 })
  await p.goto('file://' + file); await p.waitForTimeout(1500)
  const S = () => p.evaluate(() => JSON.stringify(window.model.state()))
  console.log('controls', await p.evaluate(() => JSON.stringify(window.model.controls)))
  console.log('round', await p.evaluate(() => JSON.stringify([window.round.question, window.round.answers, window.round.stage()])))
  const answers = await p.evaluate(() => window.round.answers.map((a) => a.text ?? a))
  const t = Date.now()
  await p.getByText(answers[1], { exact: false }).last().click()
  await p.waitForTimeout(3600); await shot(1)
  await p.waitForFunction(() => !/watch|run/i.test(String(window.round.stage())), null, { timeout: 25000 }).catch(() => console.log('still', 'watching'))
  console.log(Date.now() - t, 'ms', await p.evaluate(() => String(JSON.stringify(window.round.stage()))), await S()); await p.waitForTimeout(800); await shot(2)
  console.log('text', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 1200))
  const next = p.getByRole('button').filter({ hasText: /try|now you|next|continue|your turn|new case/i }).first()
  if (await next.count()) { console.log('press', await next.innerText()); await next.click().catch((e) => console.log(String(e).slice(0, 200))) }
  await p.waitForTimeout(800); await shot(3)
  const cases = [[4.2, 0.6, 'Just send'], [3.7, 0.6, 'Just send'], [2.0, 0.5, 'Just send'], [0.5, 0.1, 'Just send'], [6, 1.5, 'Just send'], [4.2, 0.6, 'Ask me first'], [1.5, 0.3, 'Ask me first']]
  if (process.argv[4] !== 'quick') for (const [s, d, g] of cases) {
    const r = await p.evaluate(async ([s, d, g]) => { const c = window.model.controls.map((x) => x.name); const t0 = performance.now(); await window.model.do(c[0], s); await window.model.do(c[1], d); await window.model.do(c[2], g); await window.model.do(c[3]); return JSON.stringify({ ms: Math.round(performance.now() - t0), ...window.model.state() }) }, [s, d, g])
    const by = [1.6, 2.6, 3.6, 4.6].filter((x) => x < s + d).length
    console.log(`stop ${s} + ${d}, ${g}: by hand ${g === 'Just send' ? by : Math.min(3, by)} done ->`, r.slice(0, 420))
    if (s === 3.7) await shot(4)
    if (s === 4.2 && g !== 'Just send') { await shot(5); console.log('text', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 900)) }
  }
  await b.close()
})()
