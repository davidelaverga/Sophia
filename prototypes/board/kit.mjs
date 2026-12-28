// A look becomes a page's colours, type and controls here, by plain rules and without a model.
// Used by the server, by the page itself and by the tests, so it needs nothing from Node.

// ---------- colours ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const rgb = (hex) => { const h = String(hex).trim().replace('#', ''); const f = h.length === 3 ? [...h].map((c) => c + c).join('') : h; return /^[0-9a-f]{6}$/i.test(f) ? [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)) : null }
export const hex = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const gam = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
export const light = (c) => { const [r, g, b] = c.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a, b) => { const [x, y] = [light(rgb(a)), light(rgb(b))]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
/** OKLab, where a distance is about what an eye sees. */
export function lab(c) {
  const [r, g, b] = c.map(lin)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
export function unlab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => gam(clamp(v)))
}
export const far = (a, b) => { const [x, y] = [lab(rgb(a)), lab(rgb(b))]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) }
export const mix = (a, b, t) => { const [x, y] = [lab(rgb(a)), lab(rgb(b))]; return hex(unlab(x.map((v, i) => v + (y[i] - v) * t))) }
/** Moves a colour towards black or white, only as far as it takes to be read on all of these grounds. */
export function readable(colour, grounds, least = 4.5) {
  const ok = (c) => grounds.every((g) => contrast(c, g) >= least)
  if (ok(colour)) return colour
  for (let t = 0.04; t <= 1; t += 0.04) for (const end of light(rgb(grounds[0])) > 0.18 ? ['#000000', '#ffffff'] : ['#ffffff', '#000000']) { const c = mix(colour, end, t); if (ok(c)) return c }
  return light(rgb(grounds[0])) > 0.18 ? '#000000' : '#ffffff'
}

/** The colours a picture is really made of, with their share. Small vivid ones are kept, because they are often the accent. */
export function palette(px, most = 10) {
  const bins = new Map()
  let n = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    n++
    const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3)
    const b = bins.get(k) ?? { n: 0, exact: new Map() }
    b.n++
    const e = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]
    b.exact.set(e, (b.exact.get(e) ?? 0) + 1)
    bins.set(k, b)
  }
  const spots = [...bins.values()].map((b) => { const [e] = [...b.exact].sort((x, y) => y[1] - x[1])[0]; const c = [e >> 16, (e >> 8) & 255, e & 255]; const l = lab(c); return { c, l, n: b.n, vivid: Math.hypot(l[1], l[2]) } }).sort((a, b) => b.n - a.n)
  const groups = []
  for (const s of spots) {
    const near = groups.find((g) => Math.hypot(g.l[0] - s.l[0], (g.l[1] - s.l[1]) * 1.6, (g.l[2] - s.l[2]) * 1.6) < 0.085)
    if (near) near.n += s.n
    else groups.push({ ...s })
  }
  const share = (g) => g.n / n
  const big = groups.filter((g) => share(g) >= 0.012 || (g.vivid > 0.1 && share(g) >= 0.0012))
  return big.sort((a, b) => share(b) * (1 + 6 * b.vivid) - share(a) * (1 + 6 * a.vivid)).slice(0, most).sort((a, b) => b.n - a.n).map((g) => ({ hex: hex(g.c), share: Math.round(share(g) * 1000) / 10 }))
}

// ---------- the look ----------
export const PLAIN = { theme: 'light', colours: { ground: '#f6f6f7', surface: '#ffffff', shell: '#f0f0f2', ink: '#1b1b1f', soft: '#5d5d66', line: '#dddde2', accent: '#3355dd', second: null }, type: { head: 'Inter', text: 'Inter', mono: 'JetBrains Mono', headWeight: 600, headTracking: -0.01, headCase: 'as written', headItalic: false, textWeight: 400, size: 'regular' }, shape: { control: 8, panel: 12, line: 1 }, buttons: 'solid', panels: 'line', fields: 'line', density: 'regular' }

const DENSITY = { compact: { u: 3.5, h: 31, row: 36 }, regular: { u: 4, h: 36, row: 44 }, airy: { u: 4.75, h: 42, row: 52 } }
const SIZE = { small: 13, regular: 14, large: 15.5 }

/** Every value of a look, complete and readable: what the model chose, corrected only where text could not be read. */
export function values(look) {
  const c = { ...PLAIN.colours, ...Object.fromEntries(Object.entries(look.colours ?? {}).filter(([, v]) => rgb(v ?? ''))) }
  // What lies on the ground has to be told from it, or the whole page looks like one sheet.
  if (far(c.ground, c.surface) < 0.012) c.surface = mix(c.ground, '#ffffff', look.theme === 'dark' ? 0.07 : 0.5)
  const grounds = [c.ground, c.surface]
  const ink = readable(c.ink, grounds, 7)
  const soft = readable(c.soft, grounds, 4.6)
  // A main button keeps the accent when its text can be read on it; otherwise the fill gives way a little.
  const fill = c.main ?? c.accent // some looks keep the accent for marks and fill their buttons with another colour
  const on = ['#ffffff', ink, c.ground].sort((a, b) => contrast(b, fill) - contrast(a, fill))[0]
  const main = contrast(on, fill) >= 4.5 ? fill : readable(fill, [on], 4.5)
  const onShell = contrast(ink, c.shell) >= 7 ? ink : [c.ground, c.surface, '#ffffff', ink].sort((a, b) => contrast(b, c.shell) - contrast(a, c.shell))[0]
  const state = (want) => { const l = lab(rgb(want)); return readable(hex(unlab([look.theme === 'dark' ? Math.max(l[0], 0.72) : l[0], l[1], l[2]])), grounds, 4.5) }
  const t = { ...PLAIN.type, ...look.type }
  const s = { ...PLAIN.shape, ...look.shape }
  const d = DENSITY[look.density] ?? DENSITY.regular
  return {
    colours: { ground: c.ground, surface: c.surface, shell: c.shell, 'on-shell': onShell, 'shell-soft': readable(mix(onShell, c.shell, 0.32), [c.shell], 4.5), ink, soft, line: c.line, accent: c.accent, 'accent-ink': readable(c.accent, grounds, 4.6), main, 'on-main': on, tint: mix(c.surface, c.accent, look.theme === 'dark' ? 0.22 : 0.13), second: c.second && rgb(c.second) ? c.second : mix(c.accent, ink, 0.45), good: state(look.colours?.good && rgb(look.colours.good) ? look.colours.good : '#2f7d4f'), warn: state(look.colours?.warn && rgb(look.colours.warn) ? look.colours.warn : '#9a6200'), bad: state(look.colours?.bad && rgb(look.colours.bad) ? look.colours.bad : '#b3362b') },
    base: SIZE[t.size] ?? 14, u: d.u, h: d.h, row: d.row,
    r: clamp(Number(s.control) || 0, 0, 40), R: clamp(Number(s.panel) || 0, 0, 40), lw: clamp(Number(s.line) || 1, 0.5, 4),
    head: t.head, text: t.text, mono: t.mono || 'JetBrains Mono', headWeight: clamp(Math.round(Number(t.headWeight) || 600), 100, 900), headTracking: clamp(Number(t.headTracking) || 0, -0.05, 0.2), headCase: t.headCase === 'capitals' ? 'uppercase' : 'none', headStyle: t.headItalic ? 'italic' : 'normal', textWeight: clamp(Math.round(Number(t.textWeight) || 400), 300, 600),
    buttons: look.buttons ?? 'solid', panels: look.panels ?? 'line', fields: look.fields ?? 'line', dark: look.theme === 'dark',
  }
}
const stack = (name, fonts) => `"${name}", ${fonts[name]?.kind === 'serif' ? 'Georgia, serif' : fonts[name]?.kind === 'monospace' ? 'ui-monospace, monospace' : fonts[name]?.kind === 'cursive' ? 'cursive' : 'system-ui, sans-serif'}`

/** The look as named values. A change of one value changes every piece that uses it, at once. */
export const vars = (v, fonts) => ({ ...Object.fromEntries(Object.entries(v.colours).map(([k, x]) => [`--${k}`, x])), '--base': `${v.base}px`, '--u': `${v.u}px`, '--h': `${v.h}px`, '--row': `${v.row}px`, '--r': `${v.r}px`, '--r-s': `${Math.round(v.r * 0.6)}px`, '--r-l': `${v.R}px`, '--lw': `${v.lw}px`, '--head': stack(v.head, fonts), '--text': stack(v.text, fonts), '--mono': stack(v.mono, fonts), '--head-weight': v.headWeight, '--head-tracking': `${v.headTracking}em`, '--head-case': v.headCase, '--head-style': v.headStyle, '--text-weight': v.textWeight })
export const variables = (v, fonts) => `:root{color-scheme:${v.dark ? 'dark' : 'light'};${Object.entries(vars(v, fonts)).map(([k, x]) => `${k}:${x}`).join(';')}}`

// The controls every screen shares. Bare elements stand in a layer below; the classes stand before a screen's own ones, so its classes win, but not its rules for bare elements.
const BUTTON = { solid: 'background:var(--main);color:var(--on-main);border-color:transparent', outline: 'background:transparent;color:var(--accent-ink);border-color:var(--accent-ink)', soft: 'background:var(--tint);color:var(--ink);border-color:transparent' }
const PANEL = { flat: 'background:var(--surface)', line: 'background:var(--surface);border:var(--lw) solid var(--line)', shadow: 'background:var(--surface);box-shadow:0 1px 2px color-mix(in srgb,var(--ink) 8%,transparent),0 6px 20px -6px color-mix(in srgb,var(--ink) 14%,transparent)', tint: 'background:color-mix(in oklab,var(--ground),var(--ink) 4%)' }
const FIELD = { line: 'background:var(--surface);border:var(--lw) solid color-mix(in oklab,var(--line),var(--ink) 22%)', filled: 'background:color-mix(in oklab,var(--surface),var(--ink) 6%);border:var(--lw) solid transparent', underline: 'background:transparent;border:0 solid color-mix(in oklab,var(--line),var(--ink) 35%);border-bottom-width:max(1px,var(--lw));border-radius:0;padding-inline:0' }
export const kit = (v) => `@layer kit{
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
:root{--s1:calc(var(--u)*1);--s2:calc(var(--u)*2);--s3:calc(var(--u)*3);--s4:calc(var(--u)*4);--s5:calc(var(--u)*5);--s6:calc(var(--u)*6);--s8:calc(var(--u)*8);--s10:calc(var(--u)*10);--s12:calc(var(--u)*12);--t-xs:max(11px,calc(var(--base)*.82));--t-s:max(11.5px,calc(var(--base)*.92));--t-m:calc(var(--base)*1.14);--t-l:calc(var(--base)*1.43);--t-xl:calc(var(--base)*2);--t-xxl:calc(var(--base)*2.86)}
body{background:var(--ground);color:var(--ink);font:var(--text-weight) var(--base)/1.45 var(--text);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;font-synthesis:none;overflow:hidden}
h1,h2,h3{font-family:var(--head);font-weight:var(--head-weight);font-style:var(--head-style);letter-spacing:var(--head-tracking);text-transform:var(--head-case);line-height:1.15;text-wrap:balance}
h1{font-size:var(--t-xl)}h2{font-size:var(--t-l)}h3{font-size:var(--t-m)}
a{color:inherit;text-decoration:none}ul,ol{list-style:none}button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer;background:none;border:0}
table{border-collapse:collapse;width:100%}th{font-weight:500;text-align:left;color:var(--soft);font-size:var(--t-s)}td,th{padding:0 var(--s3);height:var(--row);border-bottom:var(--lw) solid var(--line)}
}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);height:var(--h);padding:0 var(--s4);border:max(1px,var(--lw)) solid;border-radius:var(--r);font-weight:600;white-space:nowrap;${BUTTON[v.buttons] ?? BUTTON.solid}}
.btn:hover{filter:brightness(${v.dark ? 1.12 : 0.94})}
.btn.quiet{background:transparent;color:var(--ink);border-color:color-mix(in oklab,var(--line),var(--ink) 18%)}.btn.bare{background:transparent;color:var(--ink);border-color:transparent;padding:0 var(--s2)}
.btn.quiet:hover,.btn.bare:hover,.tool:hover{filter:none;background:color-mix(in srgb,currentColor 9%,transparent)}
.tool{display:inline-grid;place-items:center;width:var(--h);height:var(--h);border-radius:var(--r);flex:none}
.field{display:flex;align-items:center;gap:var(--s2);height:var(--h);padding:0 var(--s3);border-radius:var(--r);${FIELD[v.fields] ?? FIELD.line}}
.field input,input.field,textarea.field,select.field{outline:0;min-width:0}.field input{flex:1;background:none;border:0}textarea.field{height:auto;padding-block:var(--s2);resize:none}::placeholder{color:var(--soft);opacity:1}
.panel{border-radius:var(--r-l);${PANEL[v.panels] ?? PANEL.line}}
.chip{display:inline-flex;align-items:center;gap:var(--s1);height:calc(var(--h)*.64);padding:0 var(--s2);border-radius:max(var(--r-s),4px);font-size:var(--t-s);font-weight:500;white-space:nowrap;background:color-mix(in oklab,var(--surface),var(--ink) 8%)}
.chip.on{background:var(--tint)}${['good', 'warn', 'bad'].map((s) => `.chip.${s}{color:color-mix(in oklab,var(--${s}),var(--ink) 25%);background:color-mix(in oklab,var(--surface),var(--${s}) 15%)}`).join('')}
.tabs{display:flex;gap:var(--s4);border-bottom:var(--lw) solid var(--line)}.tabs>*{padding:var(--s2) 0;color:var(--soft);border-bottom:2px solid transparent;margin-bottom:calc(var(--lw)*-1);font-weight:500}.tabs>[aria-selected=true]{color:var(--ink);border-color:var(--accent)}
.row{display:flex;align-items:center;gap:var(--s3);min-height:var(--row);width:100%;padding:var(--s2) var(--s3);text-align:left}
button.row:hover,a.row:hover{background:color-mix(in srgb,currentColor 6%,transparent)}.row[aria-current=true],.row[aria-selected=true]{background:var(--tint)}
.who{display:inline-grid;place-items:center;width:calc(var(--h)*.78);height:calc(var(--h)*.78);border-radius:50%;font-size:var(--t-xs);font-weight:600;flex:none;background:color-mix(in oklab,var(--surface),var(--second) 26%);color:var(--ink)}
input[type=checkbox],input[type=radio]{accent-color:var(--main);width:16px;height:16px;flex:none}
.soft{color:var(--soft)}.small{font-size:var(--t-s)}.mono{font-family:var(--mono)}.line1{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.scroll{overflow:auto;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,currentColor 25%,transparent) transparent}
.pic{display:grid;place-items:center;border-radius:var(--r);color:color-mix(in oklab,var(--ground),var(--ink) 55%);background:linear-gradient(160deg,color-mix(in oklab,var(--surface),var(--second) 30%),color-mix(in oklab,var(--surface),var(--accent) 24%))}
svg.i{width:1.25em;height:1.25em;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;flex:none;display:block}
[hidden]{display:none!important}[data-page]{position:absolute;inset:0;overflow:auto}dialog{margin:auto;padding:var(--s6);border:0;border-radius:var(--r-l);background:var(--surface);color:var(--ink);max-width:min(560px,90%)}
@media (max-width:1199px),(max-height:779px){body{overflow:auto}}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`

/** The font files of these families as CSS. Inside a saved file they are part of it. */
export function faces(names, fonts, at) {
  return [...new Set(names)].filter((n) => fonts[n]).flatMap((n) => fonts[n].files.map((f) => `@font-face{font-family:"${n}";font-style:${f.italic ? 'italic' : 'normal'};font-weight:${f.weight};font-display:block;src:url("${at(f.file)}") format("woff2")}`)).join('')
}
/** The icon somebody means. Old names point to the new one with an @; a name in another order is found by its words. */
export function iconFor(name, set) {
  const now = (n) => (set[n].startsWith('@') ? set[n].slice(1) : n)
  if (Object.hasOwn(set, name)) return now(name)
  const words = name.split('-').filter(Boolean)
  if (!words.length) return null
  const near = Object.keys(set).filter((n) => { const w = n.split('-'); return words.every((x) => w.includes(x)) }).sort((a, b) => a.length - b.length)[0] ?? (words.length > 1 && Object.hasOwn(set, words[0]) ? words[0] : null)
  return near && now(near)
}
/** Puts the drawings of the icons where their names stand. An unknown name leaves a mark that the check finds. */
export function icons(html, set) {
  // Names that a script puts in are drawn in the page itself, so their drawings come along.
  const late = /<script/i.test(html) && /data-icon=(\\?["'])?\$\{|data-icon=["'][^"']*["']\s*\+|dataset\.icon|['"]data-icon['"]/.test(html) ? [...new Set([...html.matchAll(/(["'`])([a-z][a-z0-9-]{1,40})\1/g)].map((m) => m[2]))].map((n) => [n, iconFor(n, set)]).filter(([, is]) => is) : []
  const drawn = html.replace(/<i\b([^<>]*?)\sdata-icon=(["'])([\w-]*)\2([^<>]*)>\s*<\/i>/g, (all, before, q, name, after) => {
    const rest = `${before}${after}`.replace(/\sclass=(["'])(.*?)\1/, '')
    const own = `${before}${after}`.match(/\sclass=(["'])(.*?)\1/)?.[2]
    const mark = (s) => (q === "'" ? s.replace(/"/g, "'") : s)
    const is = iconFor(name, set)
    return mark(`<svg class="i${own ? ` ${own}` : ''}" viewBox="0 0 24 24" aria-hidden="true"${is ? '' : ` data-missing-icon="${name}"`}${rest.replace(/["']/g, '"')}>${is ? set[is] : ''}</svg>`)
  })
  return late.length ? `${drawn}<script type="application/json" id="studio-icons">${JSON.stringify(Object.fromEntries(late.map(([n, is]) => [n, set[is]]))).replace(/</g, '\\u003c')}</script>` : drawn
}

// Runs inside every frame. It can show, hide and change parts, and tell the page around it which parts there are. Nothing else goes in or out.
const STAGE = `(()=>{
const say=(m)=>parent!==window&&parent.postMessage({studio:1,...m},'*')
const css=document.createElement('style');css.textContent='[data-away]{display:none!important}[data-lit]{outline:3px solid var(--studio-lit,#6d5bd0)!important;outline-offset:5px!important}html[data-marks] [data-part]{outline:2px dashed #6d5bd0!important;outline-offset:-2px!important;cursor:pointer!important}html[data-marks] [data-part]:hover,html[data-marks] [data-marked]{outline:4px solid #5b45c9!important}html[data-marks] [data-part] *{cursor:pointer!important}'
document.head.append(css)
const all=()=>[...document.querySelectorAll('[data-part]')]
const name=(el)=>(el.getAttribute('aria-label')||el.placeholder||(el.innerText||'').trim().split('\\n')[0]||el.value||'').replace(/\\s+/g,' ').trim().slice(0,40)
addEventListener('click',(e)=>{if(!document.documentElement.hasAttribute('data-marks'))return;e.preventDefault();e.stopImmediatePropagation();const p=e.target.closest?.('[data-part]');all().forEach((el)=>el.toggleAttribute('data-marked',el===p));const r=p?.getBoundingClientRect();say({mark:p?p.dataset.part:null,rect:r&&[r.x/innerWidth,r.y/innerHeight,r.width/innerWidth,r.height/innerHeight]})},true)
addEventListener('click',(e)=>{const a=e.target.closest?.('a[href]');if(a&&!/^#./.test(a.getAttribute('href')))e.preventDefault()},true)
const names=[...new Set([...document.querySelectorAll('[data-page]')].map((p)=>p.dataset.page))]
const like=(s)=>String(s).toLowerCase().replace(/[^\\p{L}\\p{N}]/gu,'')
if(names.length||typeof window.go!=='function')window.go=(n)=>{const to=names.find((x)=>like(x)===like(n));if(!to)return;for(const p of document.querySelectorAll('[data-page]')){p.hidden=p.dataset.page!==to;if(p.style.display==='none')p.style.display=''}say({page:to})}
if(names.length)go(names.find((x)=>like(x)===like(document.body.dataset.start||''))||names[0])
addEventListener('click',(e)=>{const a=e.target.closest?.('[data-go]');if(a&&!e.defaultPrevented){e.preventDefault();go(a.dataset.go)}})
addEventListener('submit',(e)=>{const a=e.submitter?.closest('[data-go]')||e.target.closest('[data-go]');if((e.submitter?.formMethod||e.target.method)!=='dialog')e.preventDefault();if(a)go(a.dataset.go)})
/* What can be done in the page, by hand or by Sophia. A model names its own controls; of a flow they are read from the screen. */
const wait=(ms)=>new Promise((r)=>setTimeout(r,ms))
const there=(e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&!e.closest('[hidden]')&&getComputedStyle(e).visibility==='visible'}
const spot=(n)=>[...document.querySelectorAll('[data-control]')].find((e)=>like(e.dataset.control)===like(n)&&there(e))
const short=(v)=>typeof v==='number'?Math.round(v*100)/100:typeof v==='string'?v.replace(/\\s+/g,' ').slice(0,160):Array.isArray(v)?v.slice(0,6).map(short):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).slice(0,14).map(([k,x])=>[k,short(x)])):v
const known=()=>{try{return window.model?.state?.()??null}catch{return null}}
const called=(e)=>(e.getAttribute('aria-label')||(e.labels?.[0]?.innerText??'')||name(e)).replace(/\\s+/g,' ').trim().slice(0,40)
const fields=()=>[...document.querySelectorAll('button,[role=button],input[type=range],input[type=checkbox],[role=switch],select')].filter((e)=>there(e)&&!e.disabled&&called(e)&&!e.closest('[data-away]'))
const kindOf=(e)=>e.type==='range'?'value':e.tagName==='SELECT'?'choice':e.type==='checkbox'||e.getAttribute('role')==='switch'?'choice':'do'
const isOn=(e)=>e.type==='checkbox'?e.checked:e.getAttribute('aria-checked')==='true'
const controls=()=>{const m=window.model
if(m&&Array.isArray(m.controls)){const s=known()??{};return m.controls.slice(0,14).map((c)=>({...short(c),options:c.options?.slice(0,24).map(String),...(c.kind!=='do'&&{now:s[c.name]})}))}
return fields().slice(0,14).map((e)=>{const k=kindOf(e);return{name:called(e),kind:k,...(k==='value'&&{min:+e.min||0,max:+(e.max||100),step:+e.step||1,unit:e.dataset.unit||'',now:+e.value}),...(e.tagName==='SELECT'?{options:[...e.options].map((o)=>o.text),now:e.selectedOptions[0]?.text}:k==='choice'?{options:['on','off'],now:isOn(e)?'on':'off'}:{})}})}
const picture=()=>window.model?short(known()??{}):{screen:document.getElementById('flow')?.dataset.state??'',shown:(document.getElementById('flow')??document.body).innerText.replace(/\\s+/g,' ').trim().slice(0,500)}
let orb=null,resting=0
const fly=async(e)=>{if(!e)return;if(!orb){orb=document.createElement('i');orb.setAttribute('aria-hidden','true');orb.id='studio-orb';orb.style.cssText='all:initial;position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;z-index:2147483000;pointer-events:none;background:radial-gradient(circle at 32% 28%,#fff 0 8%,#e3dcff 20%,#a694f5 48%,#6d5bd0 78%,#4c3bb0);box-shadow:0 6px 18px rgba(76,59,176,.45),0 0 0 7px rgba(140,122,240,.2);opacity:0;transition:transform .6s cubic-bezier(.3,.8,.3,1),opacity .25s;transform:translate('+(innerWidth-40)+'px,'+(innerHeight+20)+'px)';document.documentElement.append(orb);orb.getBoundingClientRect()}
clearTimeout(resting);const r=e.getBoundingClientRect();orb.style.opacity='1';orb.style.transform='translate('+Math.min(innerWidth-20,r.right-Math.min(16,r.width/4))+'px,'+Math.min(innerHeight-20,r.bottom-Math.min(12,r.height/4))+'px)';await wait(640);orb.animate?.([{scale:'1'},{scale:'.72'},{scale:'1'}],{duration:240});await wait(120);resting=setTimeout(()=>{orb.style.opacity='0'},1600)}
const setTo=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);for(const n of['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}))}
/** Does one thing in the page as a person would, with the orb where it happens. Says what is so afterwards. In a flow the next button may come a moment later, after a screen such as “Sending”. */
window.operate=async(n,value,began=()=>{})=>{const look=()=>controls().find((x)=>like(x.name)===like(n));let c=look();for(let i=0;!c&&!window.model&&i<40;i++){await wait(150);c=look()}
if(!c)return{ok:false,why:'“'+n+'” is not there right now',state:picture(),controls:controls()}
let ok=true,why=null
try{if(window.model){await fly(spot(c.name));began();const v=c.kind==='do'?undefined:c.kind==='value'?Number(value):value
await Promise.race([Promise.resolve(window.model.do(c.name,v)),wait(20000)])
if(c.kind==='value'&&Math.abs(Number(known()?.[c.name])-v)>1e-6)ok=false,why='“'+c.name+'” is '+known()?.[c.name]+' and not '+v}
else{const e=fields().find((x)=>like(called(x))===like(c.name));e.scrollIntoView?.({block:'nearest'});await fly(e);began()
if(c.kind==='do')e.click();else if(c.kind==='value'){const from=+e.value,to=Number(value);for(let i=1;i<=8;i++){setTo(e,String(from+(to-from)*i/8));await wait(35)}}else if(e.tagName==='SELECT'){e.value=[...e.options].find((o)=>like(o.text)===like(value))?.value??e.value;e.dispatchEvent(new Event('change',{bubbles:true}))}else if(isOn(e)!==(value==='on'))e.click()
await wait(450)}}catch(x){ok=false;why=String(x?.message??x).slice(0,140)}
return{ok,why,state:picture(),controls:controls()}}
const round=()=>{const r=window.round;if(!r)return null;try{return{stage:String(r.stage()),question:String(r.question),answers:[...r.answers].map(String).slice(0,4),says:String(r.says?.()??'').replace(/\\s+/g,' ').slice(0,500)}}catch{return null}}
let spoken='',before='';setInterval(()=>{if(parent===window)return;const now=JSON.stringify({controls:controls(),state:picture(),...(window.round&&{round:round()})});if(now===before&&now!==spoken){spoken=now;say({model:JSON.parse(now)})}before=now},450)
const kept=document.getElementById('studio-icons')
if(kept){const all=JSON.parse(kept.textContent);const put=()=>{for(const i of document.querySelectorAll('i[data-icon]')){const d=all[i.dataset.icon];if(!d)continue;const s=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const a of i.attributes)if(a.name!=='data-icon'&&a.name!=='class')s.setAttribute(a.name,a.value);s.setAttribute('class',('i '+i.className).trim());s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.innerHTML=d;i.replaceWith(s)}};put();new MutationObserver(put).observe(document.body,{childList:true,subtree:true})}
const tell=()=>say({parts:all().map((el)=>({name:el.dataset.part,away:el.hasAttribute('data-away'),controls:[...new Set([...el.querySelectorAll('button,input,select,textarea,a[href],[role=tab],[role=switch]')].map(name).filter(Boolean))].slice(0,14)}))})
addEventListener('message',(e)=>{const m=e.data||{};
if(m.vars)for(const[k,v]of Object.entries(m.vars))document.documentElement.style.setProperty(k,v)
if('marks'in m){document.documentElement.toggleAttribute('data-marks',m.marks);if(!m.marks)all().forEach((el)=>el.removeAttribute('data-marked'))}
if('lit'in m)all().forEach((el)=>el.toggleAttribute('data-lit',el.dataset.part===m.lit))
if('fact'in m)document.querySelectorAll('[data-fact]').forEach((el)=>el.toggleAttribute('data-lit',el.dataset.fact.split(/[\\s,]+/).includes(String(m.fact))))
if(m.away)all().forEach((el)=>{if(el.dataset.part===m.away)el.toggleAttribute('data-away',m.on)})
if(m.page)go(m.page)
if(m.use)(async()=>{const done=[];for(const s of m.use.steps){const r=await window.operate(s.name,s.value,()=>say({began:m.use.id,name:s.name}));done.push({...s,ok:r.ok,why:r.why,state:r.state,controls:r.controls});if(!r.ok)break}say({used:m.use.id,done})})()
if(m.round)(async()=>{let ok=true,why=null,right=null;try{const all=[...document.querySelectorAll('[data-round]')].filter(there);await fly(m.round.skip?all.at(-1):all.find((e)=>like(name(e))===like(m.round.answer)));say({began:m.round.id,name:'round'})
const r=await Promise.race([Promise.resolve(m.round.skip?window.round.skip():window.round.answer(m.round.answer)),wait(16000)]);right=r?.right??null}catch(x){ok=false;why=String(x?.message??x).slice(0,140)}say({used:m.round.id,done:[{name:'round',ok,why,right,round:round(),state:picture(),controls:controls()}]})})()
if('draft'in m){document.body.innerHTML=m.draft;const start=document.body.dataset.start||'';let own=null;const pages=[...document.querySelectorAll('[data-page]')];for(const p of pages){if(!own&&(!start||like(p.dataset.page)===like(start)))own=p;p.hidden=p!==own;p.style.display=''}
if(start&&!own){own=document.createElement('section');own.dataset.page=start;document.body.append(own)}}
if(m.ask||m.away)tell()})
addEventListener('keydown',(e)=>{if(e.key==='Escape')say({key:'Escape'})})
let at=null;const where=()=>{const s=document.getElementById('flow')?.dataset.state;if(s&&s!==at){at=s;say({state:s})}};where();new MutationObserver(where).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-state']})
if(document.readyState==='complete')tell();else addEventListener('load',tell)
})()`
const guard = (from) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:${from ? ` ${from}` : ''}">`

/** Whether a page stands on the 3D parts, which are then put in before it. */
export const is3d = (body) => /\bS3\s*\.\s*open\b/.test(body ?? '')
/** Puts the cut-out pictures in where the code names them, as cut:name. */
export const cutIn = (body, cuts) => (cuts ? body.replace(/cut:([a-z0-9-]+)/g, (all, n) => cuts[n]?.url ?? all) : body)
/** One screen as a whole document. `places` are the painted places behind its pages, `cuts` the things of the painting that move. `at` says where a font file is found, `from` which address fonts may come from. */
export function frame({ look, body = '', fonts, at, from, title = 'Screen', page = '', places = null, cuts = null, parts3d = '' }) {
  const v = values(look)
  const deep = is3d(body) && parts3d
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${guard(from)}<title>${title.replace(/[<&]/g, ' ')}</title><style>${deep ? faces([v.text], fonts, at).replaceAll(`font-family:"${v.text}"`, 'font-family:"Studio Sans"') : ''}${faces([v.head, v.text, v.mono], fonts, at)}${variables(v, fonts)}${kit(v)}${Object.entries(places ?? {}).map(([n, b], _, all) => `${all.length > 1 ? `[data-page="${n.replace(/["\\<]/g, ' ')}"]` : 'body'}{background:url(data:image/jpeg;base64,${b.split(',').pop()}) 0 0/100% 100% no-repeat}`).join('')}</style></head><body${page ? ` data-start="${page.replace(/["<&]/g, ' ')}"` : ''}>${deep ? `<script>${parts3d.split('</script').join('<\\/script')}</script>` : ''}${cutIn(body, cuts)}<script>${STAGE}</script></body></html>`
}
/** A page a model has written as a whole, with only the lock and the fonts added. */
export function adopt({ html, fonts, at, from }) {
  const used = Object.keys(fonts).filter((n) => html.includes(n))
  const head = `${guard(from)}<style>${faces(used, fonts, at)}</style>`
  const whole = /<html[\s>]/i.test(html) ? html : `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>${html}</body></html>`
  const with1 = /<head[^>]*>/i.test(whole) ? whole.replace(/<head[^>]*>/i, (m) => `${m}${head}`) : whole.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`)
  return /<\/body>/i.test(with1) ? with1.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `<script>${STAGE}</script></body>`) : `${with1}<script>${STAGE}</script>`
}

/** What a model wrote, without fences around it, and without what does not belong inside a body. */
export function clean(text) {
  let t = text.replace(/^\s*```(?:html)?\s*\n?/i, '').replace(/\n?```\s*$/, '').trim()
  if (/<body[\s>]/i.test(t)) {
    const styles = [...t.replace(/<body[\s\S]*$/i, '').matchAll(/<style[\s\S]*?<\/style>/gi)].map((m) => m[0]).join('\n')
    t = `${styles}\n${t.replace(/^[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, '')}`
  }
  return t.replace(/<!--[\s\S]*?-->/g, '').replace(/(<(?:input|button|textarea|select)\b[^<>]*?)\sautofocus(?:=(?:"[^"]*"|'[^']*'))?/gi, '$1').trim()
}

const LOOK_VARS = /(^|[;{"'\s])--(?:ground|surface|shell|on-shell|shell-soft|ink|soft|line|accent|accent-ink|main|on-main|tint|second|good|warn|bad|head|text|mono|base|u|h|row|r|r-s|r-l|lw)\s*:[^;}"']*;?/g
/** A screen uses the values of the shared look and never sets them, or it would leave the look of the others. */
export const keepLook = (code) => code.replace(/<style[\s\S]*?<\/style>|\sstyle=(["'])[\s\S]*?\1/gi, (m) => m.replace(LOOK_VARS, '$1'))
/** What can be shown of a page that is still being written: whole tags only, and never a script. */
export function draft(text) {
  let t = clean(text).replace(/<script[\s\S]*?(<\/script>|$)/gi, '')
  if (/<style[^>]*>(?![\s\S]*<\/style>)/i.test(t)) return ''
  return t.replace(/<[^<>]*$/, '')
}

/** Text without what a PDF does to it: spaces, line breaks, joined letters, dashes and curly marks. */
export const same = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b]+/g, '').replace(/[\u2010-\u2015-]/g, '').replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'")
/** The page on which a quote really stands, or null. Only what is found again counts as a fact by itself. `pages` are already `same`. */
export function lookUp({ quote, page }, pages) {
  const q = same(quote)
  if (q.length > 1 && pages[page - 1]?.includes(q)) return page
  const other = q.length > 5 ? pages.findIndex((p) => p.includes(q)) : -1
  return other >= 0 ? other + 1 : null
}

/** The look as a DESIGN.md file, the format that Google Labs, Open Design, Impeccable and ibelick's skills read. */
export function designFile(look, name = 'Studio look') {
  const v = values(look)
  const c = v.colours
  const q = (s) => JSON.stringify(String(s))
  return `---
version: alpha
name: ${q(name)}
description: ${q(look.feel ?? '')}
colors:
${Object.entries({ primary: c.main, 'on-primary': c['on-main'], accent: c.accent, second: c.second, ground: c.ground, surface: c.surface, shell: c.shell, 'on-shell': c['on-shell'], ink: c.ink, 'ink-soft': c.soft, line: c.line, tint: c.tint, good: c.good, warn: c.warn, bad: c.bad }).map(([k, x]) => `  ${k}: ${q(x)}`).join('\n')}
typography:
  heading:
    fontFamily: ${v.head}
    fontWeight: ${v.headWeight}
    letterSpacing: ${v.headTracking}em
  body:
    fontFamily: ${v.text}
    fontSize: ${v.base}px
    fontWeight: ${v.textWeight}
    lineHeight: 1.45
  code:
    fontFamily: ${v.mono}
rounded:
  control: ${v.r}px
  panel: ${v.R}px
spacing:
  unit: ${v.u}px
  row: ${v.row}px
  control: ${v.h}px
---

## Overview

${look.feel ?? ''}

## Colors

The accent marks the main action, the current selection and the one state that matters. Text uses ink and ink-soft.

## Typography

${look.typeNote ?? `Headings are set in ${v.head}, everything else in ${v.text}.`}

## Elevation & Depth

${{ flat: 'Panels are flat areas of colour.', line: `Panels have a ${v.lw}px line and no shadow.`, shadow: 'Panels lift off the ground with a soft shadow and have no line.', tint: 'Panels are a slightly darker tint of the ground.' }[v.panels]}

## Shapes

${look.shapeNote ?? `Controls have ${v.r}px corners, panels ${v.R}px.`}

## Do's and Don'ts

- Do use the one special detail once on a screen: ${look.detail ?? 'none'}
${(look.avoid ?? []).map((a) => `- Don't: ${a}`).join('\n')}
`
}
