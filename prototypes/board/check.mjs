// Looks for faults on a finished screen by measuring it in the browser. No model takes part.
// The list of typical signs is our own, short version of rules collected by Impeccable (Apache 2.0) and ibelick/skills (MIT).

/** Runs inside the page, so it uses nothing from outside itself. */
function measure({ width, height, scrolls, palette, families, names, facts, free }) {
  const faults = [] // has to be repaired
  const signs = [] // worth a look, no fault by itself
  const short = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 60)
  const partOf = (el) => el.closest('[data-part]')?.dataset.part ?? null
  const fault = (kind, el, what) => { if (faults.filter((f) => f.kind === kind).length < 6) faults.push({ kind, part: el ? partOf(el) : null, text: el ? short(el.textContent || el.getAttribute('aria-label') || el.tagName) : '', what }) }
  const sign = (kind, el, what) => { const s = signs.find((x) => x.kind === kind); if (s) s.times++; else signs.push({ kind, part: el ? partOf(el) : null, text: el ? short(el.textContent) : '', what, times: 1 }) }

  // Every way to write a colour becomes red, green, blue and opacity.
  // Drawings often let the pointer through. While words are measured everything can be found at a point.
  const reach = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '*{pointer-events:auto!important}' }))
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const seen = new Map()
  const colour = (css) => {
    if (!css || css === 'none' || css === 'transparent') return [0, 0, 0, 0]
    if (!seen.has(css)) { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; seen.set(css, [d[0], d[1], d[2], d[3] / 255]) }
    return seen.get(css)
  }
  // What a drawn shape is filled with: a colour, the colours of a gradient, or a pattern, whose colour nobody can name.
  const filled = (shape, css) => {
    if (!css.fill.includes('url(')) return [colour(css.fill)]
    const from = document.getElementById(css.fill.match(/url\(["']?[^#"')]*#([^"')]+)/)?.[1])
    let list = from
    for (let i = 0; i < 4 && list && !list.querySelector('stop'); i++) list = document.getElementById((list.getAttribute('href') ?? list.getAttribute('xlink:href') ?? '').slice(1))
    if (!list || !/gradient$/i.test(from.tagName)) return null
    return [...list.querySelectorAll('stop')].map((stop) => { const t = getComputedStyle(stop); const c = colour(t.stopColor); return [c[0], c[1], c[2], c[3] * Number(t.stopOpacity)] })
  }
  // Of several backgrounds the first lies on top. When it lets nothing through, only it is behind the words.
  const front = (images) => {
    let deep = 0
    const cut = [...images].findIndex((c) => { if (c === '(') deep++; if (c === ')') deep--; return c === ',' && !deep })
    const first = cut > 0 ? images.slice(0, cut) : images
    const stops = first.match(/(rgba?|hsla?|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}/gi)?.map(colour)
    return stops?.length && stops.every((c) => c[3] > 0.98) ? first : images
  }
  const dense = (el) => { let d = 1; for (let e = el; e; e = e.parentElement) d *= Number(getComputedStyle(e).opacity); return d }
  const over = (top, below) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + below[i] * (1 - a)).concat(1) }
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  const light = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const lab = (c) => { const [r, g, b] = c.map(lin); const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b); const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b); const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b); return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s] }

  const still = document.createElement('style')
  still.textContent = '*,*::before,*::after{pointer-events:auto!important;animation:none!important;transition:none!important}'
  document.head.append(still)
  const root = document.documentElement
  const drawn = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || Number(s.opacity) < 0.1) return false } return getComputedStyle(el).visibility === 'visible' }

  // How much of a text can be seen, and whether scrolling brings the rest.
  const room = (el) => {
    let box = { l: 0, t: 0, r: width, b: height }
    let reach = { x: scrolls === 'both', y: Boolean(scrolls) }
    const chain = []
    for (let e = el; e && e !== document.body && e !== root; e = e.parentElement) {
      const s = getComputedStyle(e)
      if (s.position === 'fixed') { chain.push([e, s]); break }
      chain.push([e, s])
    }
    const clips = []
    for (const [e, s] of chain) {
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
      const r = e.getBoundingClientRect()
      clips.push({ e, l: r.left, t: r.top, r: r.right, b: r.bottom, x: /auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1, y: /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1, dots: s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none', cx: s.overflowX !== 'visible', cy: s.overflowY !== 'visible' })
    }
    return { box, reach, clips }
  }

  const texts = []
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n && texts.length < 1500; n = walk.nextNode()) {
    const el = n.parentElement
    if (!n.textContent.trim() || !el || el.closest('script,style,noscript,template,option,title') || !drawn(el)) continue
    const range = document.createRange()
    range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1)
    if (rects.length) texts.push({ el, n, rects, css: getComputedStyle(el) })
  }
  const own = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())

  for (const t of texts) {
    const { el, rects, css } = t
    const size = parseFloat(css.fontSize)
    const { box, reach, clips } = room(el)
    const lines = { l: Math.min(...rects.map((r) => r.left)), t: Math.min(...rects.map((r) => r.top)), r: Math.max(...rects.map((r) => r.right)), b: Math.max(...rects.map((r) => r.bottom)) }
    const slack = (rects[0].height - size) / 2 + size * 0.12 // a line is taller than its letters
    let hidden = false // by something that scrolls
    let faulty = false
    let view = { ...box }
    let sx = false
    let sy = false
    for (const c of clips) {
      const wide = Math.max(lines.r - c.r, c.l - lines.l)
      const tall = Math.max(lines.b - slack - c.b, c.t - lines.t - slack)
      if (c.cx && wide > 2 && !sx && !c.x) {
        const lost = wide / Math.max(1, lines.r - lines.l)
        if (c.dots) { if (lost > 0.45 || el.closest('button,h1,h2,h3,th,[role=tab],nav')) { fault('shortened', el, `ends in dots, ${Math.round(lost * 100)}% of the words are missing`); faulty = true } }
        else { fault('cut', el, `${Math.round(wide)} px of the words are cut off at the side`); faulty = true }
        break
      }
      if (c.cy && tall > 2 && !sy && !c.y) {
        if (!c.dots) { fault('cut', el, `${Math.round(tall)} px are cut off at the ${lines.b - c.b > c.t - lines.t ? 'bottom' : 'top'}`); faulty = true }
        break
      }
      sx ||= c.x; sy ||= c.y
      if (c.x || c.y) hidden ||= lines.t < c.t - slack || lines.b > c.b + slack || lines.l < c.l || lines.r > c.r
      view = { l: Math.max(view.l, c.l), t: Math.max(view.t, c.t), r: Math.min(view.r, c.r), b: Math.min(view.b, c.b) }
    }
    if (!faulty && !sx && !reach.x && (lines.r > width + 2 || lines.l < -2)) { fault('outside', el, 'reaches past the side of the screen'); faulty = true }
    if (!faulty && !sy && !reach.y && (lines.b - slack > height + 1 || lines.t < -slack - 1)) { fault('outside', el, `lies ${lines.b > height ? 'below' : 'above'} the screen, where nobody can see it`); faulty = true }
    if (faulty) continue
    if (size < 11 && !el.closest('[aria-hidden=true]')) sign('tiny text', el, `${size.toFixed(1)} px`)

    // What lies at the middle of the first line that can be seen, from the top down.
    const line = rects.find((r) => { const x = Math.min(r.left + Math.min(12, r.width / 2), view.r - 1); const y = r.top + r.height / 2; return x > view.l && y > view.t && y < view.b && x < view.r })
    if (!line) continue
    const y = line.top + line.height / 2
    let covered = false
    for (const x of [line.left + 2, (line.left + Math.min(line.right, view.r)) / 2, Math.min(line.right, view.r) - 3]) {
      if (x <= view.l || x >= Math.min(view.r, width) || y >= height || y <= 0) continue
      for (const top of document.elementsFromPoint(x, y)) {
        if (top === el || el.contains(top) || top.contains(el)) break
        const s = getComputedStyle(top)
        const paint = top instanceof SVGGeometryElement ? Math.min(...(filled(top, s) ?? [[0, 0, 0, 0]]).map((c) => c[3])) * Number(s.fillOpacity) : /^(img|video|canvas)$/i.test(top.tagName) ? 1 : s.backgroundImage !== 'none' ? 0.6 : colour(s.backgroundColor)[3]
        const words = own(top) && [...top.childNodes].some((n) => { if (n.nodeType !== 3 || !n.textContent.trim()) return false; const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()].some((q) => q.left <= x && q.right >= x && q.top + q.height * 0.22 <= y && q.bottom - q.height * 0.22 >= y) })
        if (paint * dense(top) > 0.35 || words) { covered = top; break }
      }
      if (covered) break
    }
    if (covered) { fault('covered', el, `“${short(covered.textContent) || covered.tagName.toLowerCase()}” lies over it`); continue }

    // Contrast against what is really behind it, layer by layer.
    if (el.closest('[disabled],[aria-disabled=true]') || css.backgroundClip === 'text' || css.webkitBackgroundClip === 'text') continue // letters filled with a gradient have no single colour
    const x = Math.min(line.left + Math.min(6, line.width / 2), width - 1)
    const layers = []
    let base = null
    let unsure = false
    let pattern = false
    for (const under of document.elementsFromPoint(x, y)) {
      const s = getComputedStyle(under)
      if (under instanceof SVGElement && !(under instanceof SVGSVGElement)) { if (under !== el && !under.contains(el) && under instanceof SVGGeometryElement) { const all = filled(under, s); if (!all) { pattern = true; continue } const ink = colour(css.color); const f = all.sort((a, b) => ratio(ink, a) - ratio(ink, b))[0]; const c = [f[0], f[1], f[2], f[3] * Number(s.fillOpacity) * dense(under)]; if (c[3] > 0.98) { base = c; break } if (c[3] > 0.02) layers.push(c) } continue }
      if (s.backgroundImage !== 'none') { const stops = front(s.backgroundImage).match(/(rgba?|hsla?|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}/gi)?.map(colour).filter((c) => c[3] > 0.9); if (!stops?.length || /url\(/.test(s.backgroundImage)) { unsure = true; break } const ink = colour(css.color); base = stops.sort((a, b) => ratio(ink, a) - ratio(ink, b))[0]; break }
      // A cell lies on its row and its table, which are not found at a point by themselves.
      const cell = /^(TD|TH)$/.test(under.tagName) ? [under, under.parentElement, under.parentElement?.parentElement] : [under]
      for (const e of cell) { const c = colour(e && getComputedStyle(e).backgroundColor); if (c[3] > 0.98) { base = c; break } if (c[3] > 0.02) layers.push(c) }
      if (base) break
    }
    if (unsure || (pattern && !base)) continue
    let ground = base ?? [255, 255, 255, 1]
    for (const l of layers.reverse()) ground = over(l, ground)
    let fade = 1
    for (let e = el; e; e = e.parentElement) fade *= Number(getComputedStyle(e).opacity)
    const ink = colour(el instanceof SVGElement ? css.fill : css.color)
    const got = ratio(over([ink[0], ink[1], ink[2], ink[3] * fade], ground), ground)
    const need = size >= 24 || (size >= 18.6 && Number(css.fontWeight) >= 700) ? 3 : 4.5
    if (got < need - 0.05) fault('pale', el, `contrast ${got.toFixed(1)}, it needs ${need}`)
  }

  reach.remove()
  if (root.scrollWidth > width + 2 && scrolls !== 'both') fault('too wide', null, `the screen is ${root.scrollWidth} px wide instead of ${width}`)
  const parts = [...document.querySelectorAll('[data-part]')]
  for (const el of parts) {
    const r = el.getBoundingClientRect()
    if (!drawn(el)) continue
    const bare = r.width < 8 || r.height < 8
    if (bare && ![...el.querySelectorAll('*')].some((e) => { const q = e.getBoundingClientRect(); return q.width >= 8 && q.height >= 8 })) fault('empty part', el, `“${el.dataset.part}” takes no room`)
    else if (!bare && !scrolls && (r.top >= height || r.left >= width || r.right <= 0 || r.bottom <= 0) && !el.parentElement.closest('.scroll')) fault('outside', el, `the part “${el.dataset.part}” lies outside the screen`)
  }
  const controls = [...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=switch]')].filter((el) => drawn(el) && el.getBoundingClientRect().width > 0)
  for (const el of controls) {
    const label = el.getAttribute('aria-label') || el.title || el.textContent.trim() || el.placeholder || el.labels?.[0]?.textContent.trim() || (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.textContent) || el.value
    if (!label) fault('no name', el, `a ${el.tagName.toLowerCase()} without a name for people who cannot see it`)
  }
  for (const el of document.querySelectorAll('svg[data-missing-icon]')) fault('icon', el.parentElement, `there is no icon called “${el.dataset.missingIcon}”`)

  // Words that belong to the reference and must not come along.
  const words = document.body.innerText.toLowerCase()
  for (const n of names) { const w = n.toLowerCase().trim(); if (w.length > 3 && new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}\\p{N}]|$)`, 'u').test(words)) fault('borrowed name', null, `“${n}” comes from the reference`) }
  // "08 Jan" and "8 January", "07:45" and "7:45", "€38,400" and "38400" are the same numbers.
  const digits = (s) => (s.match(/\d+(?:[.,:]\d+)*/g) ?? []).map((d) => d.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(/^0+(?=\d)/, ''))
  const small = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
  const spelled = (s) => s.toLowerCase().split(/[^a-z]+/).map((w) => small.indexOf(w)).filter((n) => n >= 0).map(String)
  const used = new Set()
  for (const el of document.querySelectorAll('[data-fact]')) for (const n of el.dataset.fact.split(/[\s,]+/)) {
    const f = facts[Number(n) - 1]
    if (!f) continue
    used.add(Number(n))
    const has = digits(el.innerText ?? el.textContent ?? '')
    const said = `${f.text} ${f.quote ?? ''}`
    const right = [...digits(said), ...spelled(said)]
    if (right.length && has.length && !has.some((d) => right.includes(d))) fault('changed fact', el, `shows ${has.slice(0, 3).join(', ')}, the document says “${f.text}”`)
  }

  // What does not come from the look.
  const looks = palette.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))).map(lab)
  const off = new Map()
  const close = (c) => {
    const p = lab(c)
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    if (looks.some((l) => d(l, p) < 0.055)) return true
    for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) {
      const [a, b] = [looks[i], looks[j]]
      const len = d(a, b) ** 2
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]) + (p[2] - a[2]) * (b[2] - a[2])) / len))
      if (d(p, a.map((v, k) => v + (b[k] - v) * t)) < 0.03) return true
    }
    return false
  }
  const faces = new Map()
  for (const el of document.body.querySelectorAll('*')) {
    if (!drawn(el)) continue
    const s = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    const paints = [s.backgroundColor, own(el) && (el instanceof SVGElement ? s.fill : s.color), parseFloat(s.borderTopWidth) > 0 && s.borderTopColor, el instanceof SVGGeometryElement && s.fill, el instanceof SVGGeometryElement && parseFloat(s.strokeWidth) > 0 && s.stroke].filter((p) => p && !p.startsWith('url('))
    if (looks.length) for (const p of paints) { const c = colour(p); if (c[3] > 0.25 && !close(c)) off.set(p, (off.get(p) ?? 0) + 1) }
    if (own(el)) { const f = s.fontFamily.split(',')[0].replace(/["']/g, '').trim(); faces.set(f, (faces.get(f) ?? 0) + 1) }

    // Typical signs of a page nobody has decided about.
    const round = parseFloat(s.borderTopLeftRadius)
    const side = [parseFloat(s.borderLeftWidth), parseFloat(s.borderRightWidth), parseFloat(s.borderTopWidth), parseFloat(s.borderBottomWidth)]
    if (r.width > 80 && r.height > 24 && round > 2 && ((side[0] >= 3 && side[1] <= 1 && side[2] <= 1) || /inset\s*$|^\S.*\)\s*[2-6]px 0px 0px/.test(s.boxShadow) && /inset/.test(s.boxShadow))) sign('coloured stripe on one side', el, 'a rounded box with a stripe down one side')
    if (s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text') sign('gradient text', el, 'words filled with a gradient')
    if (s.backdropFilter && s.backdropFilter !== 'none') sign('glass', el, 'a blurred, see-through panel')
    if (/\) 0px 0px (1[6-9]|[2-9]\d)px/.test(s.boxShadow)) sign('glow', el, 'a coloured glow around a box')
    const grad = s.backgroundImage.includes('gradient') && (s.backgroundImage.match(/(rgba?|oklab|oklch|color)\([^()]*\)/g) ?? []).map(colour)
    if (grad && grad.filter((c) => c[3] > 0.5 && c[2] > 150 && c[0] > 70 && c[1] < c[2] * 0.72).length > 1 && looks.length && !grad.every(close)) sign('violet gradient', el, 'the usual violet and blue gradient')
    if (own(el) && /\p{Extended_Pictographic}/u.test([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/[©®™↔↕↖-↙▪▫▶◀☑✔✓✕✖★☆♥♡]/g, ''))) sign('emoji', el, 'an emoji stands in for an icon')
    if (/^H[1-4]$/.test(el.tagName) || (own(el) && parseFloat(s.fontSize) >= 20)) {
      const before = el.previousElementSibling
      const b = before && getComputedStyle(before)
      if (b && before.textContent.trim().length > 2 && before.textContent.trim().length < 40 && b.textTransform === 'uppercase' && parseFloat(b.fontSize) <= 13 && before.getBoundingClientRect().bottom <= r.top + 4) sign('small capitals above a heading', before, 'a label above the heading that says nothing new')
    }
    const card = (e) => { const q = getComputedStyle(e); const b = e.getBoundingClientRect(); return parseFloat(q.borderTopLeftRadius) >= 6 && b.width * b.height > 9000 && (parseFloat(q.borderTopWidth) > 0 && colour(q.borderTopColor)[3] > 0.1 || q.boxShadow !== 'none') }
    if (card(el)) for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (card(e)) { sign('card inside a card', el, 'a framed box inside another framed box'); break }
    const kids = [...el.children].filter(drawn)
    if (kids.length >= 3 && kids.length <= 6) {
      const boxes = kids.map((k) => k.getBoundingClientRect())
      const same = boxes.every((b) => Math.abs(b.width - boxes[0].width) < 4 && Math.abs(b.height - boxes[0].height) < 4 && b.width > 120)
      if (same && kids.every((k) => k.querySelector('svg') && k.querySelector('h2,h3,h4,strong,b') && card(k))) sign('row of equal cards', el, 'icon, heading and text in boxes of the same size')
      if (same && !(el instanceof SVGElement) && kids.every((k) => (k.innerText ?? k.textContent ?? '').length < 70 && [...k.querySelectorAll('*'), k].some((e) => own(e) && /^[\s$€£+-]*\d/.test(e.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) >= 24))) sign('row of big numbers', el, 'big numbers with small labels')
    }
  }
  if (families.length) for (const [f, n] of faces) if (!families.includes(f)) sign('another typeface', null, `${f} is not in the look (${n} times)`)
  for (const [c, n] of [...off].sort((a, b) => b[1] - a[1]).slice(0, 3)) sign('another colour', null, `${c} is not in the look (${n} times)`)

  still.remove()
  const name = (el) => short(el.getAttribute('aria-label') || (el.innerText ?? '').trim().split('\n')[0] || el.placeholder || el.value || '').slice(0, 32)
  return { faults, signs: signs.slice(0, 12), texts: texts.length, controls: controls.length, facts: [...used], parts: parts.map((el) => { const r = el.getBoundingClientRect(); return { name: el.dataset.part, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), controls: [...new Set([...el.querySelectorAll('button,input,select,textarea,a[href],[role=tab],[role=switch]')].map(name).filter(Boolean))].slice(0, 14) } }) }
}

/** Presses every control once and counts how many change something. */
async function press() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const list = [...document.querySelectorAll('button,a[href],input[type=checkbox],input[type=radio],[role=tab],[role=switch],[role=button],select')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && !el.disabled && getComputedStyle(el).visibility === 'visible' }).slice(0, 40)
  let works = 0
  addEventListener('submit', (e) => { if (e.target.method !== 'dialog') e.preventDefault() }, true)
  for (const el of list) {
    let n = 0
    const eye = new MutationObserver((m) => { n += m.length })
    eye.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
    const was = el.checked
    try { el.click() } catch {}
    await wait(35)
    eye.disconnect()
    if (n || el.checked !== was) works++
  }
  return { works, of: list.length }
}

export const measuring = (o) => `(${measure})(${JSON.stringify({ scrolls: false, palette: [], families: [], names: [], facts: [], ...o })})`
export const pressing = `(${press})()`
