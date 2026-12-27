import { chromium } from '/tmp/vp/apps/studio/node_modules/@playwright/test/index.mjs'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
for (const t of ['architecture','sequence']) { const p = await b.newPage({ viewport: { width: 1240, height: 800 } }); await p.goto(`file:///tmp/dg/out/${t}-design-1.html`); await p.waitForTimeout(400); await p.screenshot({ path: `out/${t}-design-wide.png`, fullPage: true }) }
await b.close()