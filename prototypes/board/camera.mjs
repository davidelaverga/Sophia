// Opens pages in a Chrome of its own: a new empty profile each time, no sign-ins, no extensions, no key, nothing kept.
// Two jobs: look at a website as a visitor would, and look at a screen that a model has written.
// The pipe to Chrome, the list of browsers, the scrolling and most of DIGEST come from measure.mjs in
// https://github.com/ibelick/skills (MIT, (c) 2026 Julien Thibeaut), changed: it never presses a consent button, and
// it refuses every address that is not on the public internet.
import { spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { isIP } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const within = (p, ms) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms) })]).finally(() => clearTimeout(t)) }

export function findChrome() {
  const home = homedir()
  const mac = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser', 'Google Chrome Canary']
  const linux = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']
  return [process.env.CHROME_PATH, ...mac.flatMap((n) => [`/Applications/${n}.app/Contents/MacOS/${n}`, `${home}/Applications/${n}.app/Contents/MacOS/${n}`]), ...linux.flatMap((n) => [`/usr/bin/${n}`, `/usr/local/bin/${n}`, `/snap/bin/${n}`])].find((p) => p && existsSync(p)) ?? null
}

/** Whether an address belongs to a machine on the public internet, and not to this computer or a network behind it. */
export function isPublic(ip) {
  if (isIP(ip) === 4) {
    const [a, b, c] = ip.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && c < 3))) || (a === 198 && (b === 18 || b === 19)))
  }
  const x = ip.toLowerCase().replace(/^\[|\]$/g, '')
  const four = x.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/)
  if (four) return isPublic(four[1])
  return isIP(x) === 6 && /^[23]/.test(x) && !x.startsWith('2001:db8') && !x.startsWith('2002:')
}
const known = new Map()
/** Every address behind a name has to be public. Behind a proxy (only in the cloud) names are resolved by the proxy. */
async function reachable(host) {
  const h = host.replace(/^\[|\]$/g, '')
  if (isIP(h)) return isPublic(h)
  if (!h.includes('.') || /\.(local|internal|localhost|lan|home|corp|intranet|arpa)$/i.test(h)) return false
  if (PROXY) return true
  if (!known.has(h)) known.set(h, lookup(h, { all: true }).then((a) => a.length > 0 && a.every((x) => isPublic(x.address)), () => false))
  return known.get(h)
}
const PROXY = process.env.STUDIO_PROXY ?? ''

/** What the person typed, as an address that may be opened. */
export async function address(typed) {
  const text = String(typed).trim()
  const full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
  if (!URL.canParse(full)) throw new Error('This does not look like a link.')
  const u = new URL(full)
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Error('Only plain http and https links can be opened.')
  if (!(await reachable(u.hostname))) throw new Error(`${u.hostname} is not a public website, or it cannot be found.`)
  return u.href
}

/** A Chrome of its own. `allow(url, request)` says which requests may go out. */
export async function chrome({ allow }) {
  const bin = findChrome()
  if (!bin) throw new Error('Chrome was not found on this computer. Install it, or set CHROME_PATH.')
  const profile = mkdtempSync(join(tmpdir(), 'studio-'))
  const child = spawn(bin, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-features=Translate,MediaRouter,OptimizationHints', '--mute-audio', '--hide-scrollbars', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb', ...(PROXY ? [`--proxy-server=${PROXY}`] : []), ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const pending = new Map()
  const listeners = new Map() // session -> Set of functions
  let id = 0
  let buf = []
  let gone = null
  const end = (why) => {
    gone ??= new Error(why)
    for (const p of pending.values()) p.fail(gone)
    pending.clear()
  }
  child.on('exit', () => end('Chrome has stopped.'))
  child.on('error', () => end('Chrome could not be started.'))
  child.stdio[3].on('error', () => end('Chrome has stopped.'))
  child.stdio[4].on('data', (chunk) => {
    let from = 0
    for (let at = chunk.indexOf(0); at >= 0; at = chunk.indexOf(0, from)) {
      buf.push(chunk.subarray(from, at))
      from = at + 1
      const msg = JSON.parse(Buffer.concat(buf).toString('utf8'))
      buf = []
      if (msg.id === undefined) for (const f of listeners.get(msg.sessionId) ?? []) f(msg.method, msg.params ?? {})
      const p = pending.get(msg.id)
      if (!p) continue
      pending.delete(msg.id)
      if (msg.error) p.fail(new Error(msg.error.message))
      else p.ok(msg.result ?? {})
    }
    buf.push(chunk.subarray(from))
  })
  const raw = (method, params = {}, sessionId) => new Promise((ok, fail) => {
    if (gone) return fail(gone)
    pending.set(++id, { ok, fail })
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  })
  const close = async () => {
    end('Chrome was closed.')
    child.kill('SIGKILL')
    await sleep(250)
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }) } catch {}
  }
  await raw('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {})

  /** One tab. */
  async function page({ width = 1440, height = 900, scale = 1, mobile = false, patience = 1 } = {}) {
    const { targetId } = await raw('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true })
    const heard = new Set()
    listeners.set(sessionId, heard)
    const send = (method, params) => raw(method, params, sessionId)
    const once = (name) => new Promise((ok) => { const f = (m, p) => { if (m === name) { heard.delete(f); ok(p) } }; heard.add(f) })
    const errors = []
    const state = { status: 0, mime: '', frame: null, still: false }
    heard.add((m, p) => {
      if (m === 'Runtime.exceptionThrown') errors.push(String(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text).split('\n')[0].slice(0, 200))
      if (m === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {})
      if (m === 'Network.responseReceived' && p.type === 'Document' && p.frameId === state.frame) Object.assign(state, { status: p.response.status, mime: p.response.mimeType })
      if (m === 'Fetch.requestPaused') {
        const leaving = state.still && p.resourceType === 'Document' && p.frameId === state.frame
        Promise.resolve(!leaving && allow(new URL(p.request.url), p)).then((ok) => ok ? send('Fetch.continueRequest', { requestId: p.requestId }) : send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' })).catch(() => {})
      }
    })
    const view = (w, h, dpr = 1, phone = false) => Promise.all([
      send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: phone }),
      send('Emulation.setTouchEmulationEnabled', { enabled: phone }),
    ])
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable'), send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }), view(width, height, scale, mobile)])
    state.frame = (await send('Page.getFrameTree')).frameTree.frame.id
    const answered = async (p) => { const r = await within(p, 20000 * patience); if (!r) throw new Error('The page did not answer in time.'); return r }
    const run = async (expression, ms = 20000) => {
      const r = await within(send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), ms * patience)
      if (!r) throw new Error('The page did not answer in time.')
      if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0])
      return r.result.value
    }
    const shot = async ({ clip, scale: s = 1, quality = 82, png = false } = {}) => (await answered(send('Page.captureScreenshot', { ...(png ? { format: 'png' } : { format: 'jpeg', quality }), captureBeyondViewport: Boolean(clip), ...(clip && { clip: { ...clip, scale: s } }) }))).data
    return {
      send, run, shot, view, errors, state, once,
      /** Opens an address. Some pages never finish loading, so once the text is there the rest gets a few seconds more. */
      async go(url, ms = 25000) {
        const there = once('Page.domContentEventFired')
        const loaded = once('Page.loadEventFired')
        const r = await send('Page.navigate', { url })
        if (/pdf$/.test(state.mime)) throw new Error('This link is a PDF. Download it and drop it on this page.')
        if (r.errorText) throw new Error(/NAME_NOT_RESOLVED/.test(r.errorText) ? 'This website cannot be found.' : r.errorText.includes('ABORTED') ? 'This link starts a download. Bring the file itself.' : `The website did not open (${r.errorText.replace('net::', '')}).`)
        await within(there, ms)
        await within(loaded, 8000)
      },
      async set(html) {
        const loaded = once('Page.loadEventFired')
        await send('Page.setDocumentContent', { frameId: state.frame, html })
        await within(loaded, 6000)
      },
      async close() {
        listeners.delete(sessionId)
        await raw('Target.closeTarget', { targetId }).catch(() => {})
      },
    }
  }
  return { page, close, alive: () => !gone }
}

// Scroll through once so lazy pictures and things that appear on the way have come, then back to the top.
const SETTLE = `(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms))
  const H = () => Math.min(document.documentElement.scrollHeight, 12000)
  for (let y = 0; y < H(); y += innerHeight * 0.8) { scrollTo(0, y); await s(140) }
  scrollTo(0, 0); await s(500)
  return H()
})()`

// What lies over a page before anybody has touched it: a question about cookies, a newsletter, a choice of country. It is only
// hidden for the picture and never answered: nobody agreed to anything.
const UNCOVER = `(() => {
  const about = /cookie|consent|gdpr|rgpd|privacy|datenschutz|tracking|confidentialit/i
  const maker = /onetrust|cookiebot|usercentrics|didomi|sp_message|truste|qc-cmp|iubenda|cookie|consent/i
  const nameOf = (el) => el.id + ' ' + (typeof el.className === 'string' ? el.className : '')
  let n = 0
  const hide = (el) => { el.style.setProperty('display', 'none', 'important'); n++ }
  const over = []
  for (const el of document.querySelectorAll('body *')) {
    if (el.shadowRoot && (maker.test(nameOf(el)) || about.test((el.shadowRoot.textContent || '').slice(0, 3000)) && el.shadowRoot.textContent.length < 6000)) { hide(el); continue }
    const cs = getComputedStyle(el)
    if (!['fixed', 'sticky'].includes(cs.position) && el.tagName !== 'DIALOG') continue
    const r = el.getBoundingClientRect()
    if (r.height < 40 || r.width < 40 || cs.visibility === 'hidden' || +cs.opacity === 0) continue
    // The page itself, its header and its menu stay, also where they mention privacy.
    if (el.closest('nav, [role=navigation]') || el.querySelector('nav, main, header, [role=navigation], [role=main]')) continue
    const text = el.textContent || ''
    const window_ = el.matches('dialog[open], [aria-modal="true"]') || el.querySelector('[aria-modal="true"]')
    if (window_ || (text.length < 5000 && about.test(text)) || (maker.test(nameOf(el)) && (text.length < 5000))) hide(el)
    else if (cs.position === 'fixed' && r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95 && !text.trim() && !el.querySelector('img, svg, canvas, video, iframe') && cs.backgroundImage === 'none') over.push(el)
  }
  for (const el of document.querySelectorAll('iframe')) { const r = el.getBoundingClientRect(); if (/consent|cookie|privacy|cmp/i.test(el.src + el.title + el.id) && r.height > 40) hide(el) }
  if (!n) return 0
  over.forEach(hide) // the grey sheet that lay behind it
  for (const el of [document.documentElement, document.body]) { el.style.setProperty('overflow', 'visible', 'important'); if (getComputedStyle(el).position === 'fixed') el.style.setProperty('position', 'static', 'important') }
  return n
})()`

// Runs in the page: tallies what is really drawn.
const DIGEST = `(() => {
  const vw = innerWidth
  const hex = (c) => {
    const m = c && c.match(/rgba?\\(([^)]+)\\)/)
    if (!m) return null
    const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number)
    const a = p.length > 3 ? p[3] : 1
    if (a < 0.05) return null
    return '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') + (a < 1 ? ' at ' + Math.round(a * 100) + '%' : '')
  }
  const tally = () => new Map()
  const add = (m, k, w = 1, where) => { if (k == null || k === '') return; const e = m.get(k) || { n: 0, where }; e.n += w; m.set(k, e) }
  const top = (m, n) => [...m].sort((a, b) => b[1].n - a[1].n).slice(0, n).map(([k, v]) => k + (v.where ? ' (' + v.where + ')' : ''))
  const type = tally(), ink = tally(), fill = tally(), line = tally(), radius = tally(), shadow = tally(), space = tally(), widths = tally(), grads = tally(), control = tally()
  let n = 0
  for (const el of document.body.querySelectorAll('*')) {
    if (++n > 9000) break
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    let own = ''
    for (const t of el.childNodes) if (t.nodeType === 3) own += t.textContent
    own = own.replace(/\\s+/g, ' ').trim()
    const tag = el.tagName.toLowerCase()
    if (own) {
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      const ls = cs.letterSpacing === 'normal' ? '0' : (parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize)).toFixed(3) + 'em'
      const lh = cs.lineHeight === 'normal' ? 'normal' : (parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2)
      add(type, fam + ' ' + parseFloat(cs.fontSize) + 'px/' + lh + ' weight ' + cs.fontWeight + ' tracking ' + ls + (cs.textTransform !== 'none' ? ' ' + cs.textTransform : '') + (cs.fontStyle !== 'normal' ? ' ' + cs.fontStyle : ''), own.length, tag)
      add(ink, hex(cs.color), own.length)
    }
    add(fill, hex(cs.backgroundColor), Math.min(r.width, vw) * Math.min(r.height, 4000) / 1000)
    if (cs.backgroundImage.includes('gradient')) add(grads, cs.backgroundImage.slice(0, 140), 1)
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' && hex(cs.borderTopColor)) add(line, parseFloat(cs.borderTopWidth) + 'px ' + hex(cs.borderTopColor), Math.min(r.width, vw) / 100)
    if (cs.borderTopLeftRadius !== '0px') add(radius, cs.borderTopLeftRadius, 1, tag)
    if (cs.boxShadow !== 'none') add(shadow, cs.boxShadow.slice(0, 120), 1, tag)
    if ((tag === 'button' || (tag === 'a' && parseFloat(cs.paddingLeft) > 6) || tag === 'input') && r.width > 24 && (hex(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0)) add(control, tag + ' ' + Math.round(r.height) + 'px high, fill ' + (hex(cs.backgroundColor) || 'none') + ', text ' + hex(cs.color) + ', border ' + (parseFloat(cs.borderTopWidth) > 0 ? parseFloat(cs.borderTopWidth) + 'px ' + hex(cs.borderTopColor) : 'none') + ', radius ' + cs.borderTopLeftRadius, 1)
    for (const p of ['paddingTop', 'paddingLeft', 'rowGap', 'columnGap', 'marginTop']) { const v = parseFloat(cs[p]); if (v > 0) add(space, v + 'px', 1) }
    if (cs.maxWidth !== 'none' && r.width > 240) add(widths, cs.maxWidth, 1)
  }
  const meta = (k) => document.querySelector('meta[name="' + k + '"], meta[property="' + k + '"]')?.content?.slice(0, 120)
  const logo = document.querySelector('header img[alt], a[href="/"] img[alt], nav img[alt]')?.alt?.slice(0, 60)
  return {
    title: document.title.slice(0, 160), site: meta('og:site_name') || meta('application-name') || '', logo: logo || '', text: document.body.innerText.length, words: document.body.innerText.replace(/\\s+/g, ' ').trim().slice(0, 1500),
    page: hex(getComputedStyle(document.body).backgroundColor) || hex(getComputedStyle(document.documentElement).backgroundColor) || '#ffffff',
    fonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')))].slice(0, 12),
    type: top(type, 14), ink: top(ink, 8), fills: top(fill, 10), lines: top(line, 6), radius: top(radius, 7), shadows: top(shadow, 5), gradients: top(grads, 4), controls: top(control, 8), spacing: top(space, 10), widths: top(widths, 4),
    drawn: Math.min(100, Math.round([...document.querySelectorAll('canvas, video, iframe')].reduce((sum, el) => { const r = el.getBoundingClientRect(); return sum + Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) }, 0) / (innerWidth * innerHeight) * 100)),
  }
})()`

// The buttons at the top that open a menu. A link is never pressed, and leaving the page is refused.
const MENUS = `(() => [...document.querySelectorAll('header button, nav button, [role=banner] button, header summary, nav summary')]
  .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 12 && r.top >= 0 && r.bottom < 160 && getComputedStyle(el).visibility !== 'hidden' && (el.tagName === 'SUMMARY' || el.hasAttribute('aria-haspopup') || el.getAttribute('aria-expanded') === 'false') && !/log ?in|sign|search|cart|theme|language/i.test(el.textContent + (el.getAttribute('aria-label') || '')) })
  .slice(0, 2).map((el, i) => { el.setAttribute('data-studio-menu', i); return i }))()`

// The words of a page, and where it leads on the same website.
const WORDS = `(() => { const seen = new Set([location.href.split('#')[0]]); const links = []
  for (const a of document.querySelectorAll('a[href]')) { const u = a.href.split('#')[0]; const t = (a.innerText || a.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim(); if (!t || seen.has(u) || a.host !== location.host || !/^https?:/.test(u)) continue; seen.add(u); links.push({ url: u, text: t.slice(0, 80) }); if (links.length > 120) break }
  return { words: document.body.innerText.replace(/[ \\t]+/g, ' ').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 40000), links } })()`

const WALL = /just a moment|attention required|access denied|verify (that )?you are|are you a robot|unusual traffic|request blocked|captcha/i

/** A public page as a visitor sees it: the first screen, the whole page, a phone, an open menu, and what it is made of. */
export const visit = async (typed, tell) => look(await address(typed), async (u) => ['http:', 'https:'].includes(u.protocol) && reachable(u.hostname), tell)
/** Only the words of a public page. */
export async function readPage(typed) {
  const url = await address(typed)
  const c = await chrome({ allow: async (u) => ['http:', 'https:'].includes(u.protocol) && reachable(u.hostname) })
  const late = setTimeout(() => c.close(), 25000)
  try {
    const p = await c.page()
    await p.go(url, 15000)
    await sleep(700)
    if (p.state.status >= 400) throw new Error(`The website answered with an error (${p.state.status}).`)
    return await p.run(WORDS)
  } finally { clearTimeout(late); await c.close() }
}
export async function look(url, allow, tell = () => {}) {
  const home = new URL(url)
  const c = await chrome({ allow })
  const late = setTimeout(() => c.close(), 75000)
  try {
    const p = await c.page()
    const version = (await p.send('Browser.getVersion').catch(() => ({}))).userAgent ?? ''
    if (version) await p.send('Emulation.setUserAgentOverride', { userAgent: version.replace('HeadlessChrome', 'Chrome') })
    tell('Opening the page')
    await p.go(url)
    await sleep(900)
    if (p.state.status >= 400) throw new Error(`The website answered with an error (${p.state.status}). A screenshot of it works just as well.`)
    if (p.state.mime.startsWith('image/')) {
      const box = await p.run("(() => { const i = document.querySelector('img, svg'); if (!i) return null; const w = i.naturalWidth || i.getBoundingClientRect().width; const h = i.naturalHeight || i.getBoundingClientRect().height; i.style.cssText = 'position:fixed;left:0;top:0;margin:0;transform:none;width:' + w + 'px;height:' + h + 'px'; return { w, h } })()")
      if (!box?.w || !box.h) throw new Error('This picture could not be opened. Download it and bring the file.')
      return { url: home.href, host: home.hostname.replace(/^www\./, ''), picture: await p.shot({ clip: { x: 0, y: 0, width: box.w, height: box.h }, scale: Math.min(1, 1600 / Math.max(box.w, box.h)), quality: 90 }) }
    }
    p.state.still = true // from here on the page may load things, but not leave
    tell('Scrolling through it')
    await p.run(UNCOVER)
    const height = await p.run(SETTLE, 30000)
    await p.run(UNCOVER)
    const made = await p.run(DIGEST)
    const { words, links } = await p.run(WORDS)
    if (WALL.test(made.title) || made.text < 20) throw new Error('The website does not let my browser in. A screenshot of it works just as well.')
    const first = await p.shot()
    const whole = height > 1300 ? await p.shot({ clip: { x: 0, y: 0, width: 1440, height: Math.min(height, 6400) }, scale: 0.5, quality: 76 }) : null
    let menu = null
    for (const i of await p.run(MENUS)) {
      const before = await p.run('document.body.innerText.length')
      await p.run(`document.querySelector('[data-studio-menu="${i}"]').click()`)
      await sleep(650)
      if (Math.abs((await p.run('document.body.innerText.length')) - before) > 30) { menu = await p.shot(); break }
    }
    tell('Looking at it on a phone')
    p.state.still = false
    await p.view(390, 844, 2, true)
    await p.go(url, 15000)
    await sleep(900)
    p.state.still = true
    await p.run(UNCOVER)
    const phone = await p.shot({ quality: 72 })
    return { url: home.href, host: home.hostname.replace(/^www\./, ''), first, whole, menu, phone, made, words, links }
  } finally {
    clearTimeout(late)
    await c.close()
  }
}

let kept = null // the Chrome that looks at screens stays open between them
/** Opens a written screen, waits until it stands still, and hands the tab over. Only fonts from this server may load. */
export async function open(html, { width, height, fonts }, use) {
  const look = async (browser, patience) => {
    const p = await browser.page({ width, height, patience })
    try {
      await p.set(html)
      await p.run('Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]).then(() => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 120)); setTimeout(r, 1500) }))')
      return await use(p)
    } finally { await within(p.close().catch(() => {}), 2000) }
  }
  const allow = (u) => u.href.startsWith(fonts)
  try {
    if (!kept?.alive()) { opening ??= chrome({ allow }).finally(() => { opening = null }); kept = await opening }
    return await look(kept, 1)
  } catch (e) {
    if (!silent(e)) throw e
    // A computer that is busy can be too slow for several pages at once. Once more, alone, in a Chrome of its own, with more time.
    const mine = calm.then(async () => { const own = await chrome({ allow }); try { return await look(own, 2) } finally { await own.close() } })
    calm = mine.catch(() => {})
    return mine
  }
}
/** Whether an error only says that a page or Chrome did not answer, which says nothing about the page yet. */
export const silent = (e) => /did not answer in time|Chrome (has stopped|was closed)|Target closed|Session with given id not found/i.test(e?.message ?? '')
let calm = Promise.resolve()
let opening = null
export const shut = async () => { await kept?.close(); kept = null }
