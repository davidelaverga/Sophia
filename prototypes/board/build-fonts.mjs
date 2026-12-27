// Copies the fonts and icons out of the unpacked npm packages into this folder, and writes the list of them.
//   node build-fonts.mjs <folder with the unpacked packages>
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const from = process.argv[2]
const here = new URL('.', import.meta.url).pathname
mkdirSync(join(here, 'fonts'), { recursive: true })
mkdirSync(join(here, 'licences'), { recursive: true })
// What a face is like, so that a model can pick the closest one to what it sees.
const LIKE = {
  Inter: 'neutral interface sans, the usual one', Geist: 'precise, slightly geometric interface sans', 'Instrument Sans': 'neutral with a little tension', 'DM Sans': 'friendly geometric sans', 'Public Sans': 'plain, official sans', Figtree: 'clean and friendly geometric sans', Manrope: 'modern semi-geometric sans', 'Plus Jakarta Sans': 'soft, open geometric sans', 'Hanken Grotesk': 'quiet grotesque, close to Söhne', 'Schibsted Grotesk': 'news-like grotesque with bite', 'Work Sans': 'early grotesque, wide and calm', 'Albert Sans': 'Scandinavian geometric sans', Onest: 'warm humanist interface sans', 'Space Grotesk': 'technical grotesque with odd details', 'Bricolage Grotesque': 'expressive, slightly quirky grotesque', 'Familjen Grotesk': 'soft grotesque with character', Archivo: 'strong grotesque, close to Franklin', Syne: 'art-space display, very wide when bold', Unbounded: 'wide, rounded display', Oswald: 'condensed gothic', Outfit: 'round geometric sans, close to Futura and Avenir', 'Red Hat Display': 'geometric display sans', Rubik: 'sans with softened corners', Nunito: 'rounded, gentle sans', Quicksand: 'thin rounded geometric', Fredoka: 'plump, playful rounded', Fraunces: 'soft, warm old-style serif with wonk', Newsreader: 'text serif for reading on screens', 'Source Serif 4': 'sober transitional serif', 'Playfair Display': 'high-contrast display serif', 'EB Garamond': 'classic Garamond', Lora: 'brushed contemporary serif', 'Bodoni Moda': 'extreme-contrast fashion serif', Literata: 'sturdy book serif', 'Crimson Pro': 'light book serif', 'Roboto Slab': 'plain slab serif', Bitter: 'warm slab serif for text', 'JetBrains Mono': 'clear coding mono', 'Geist Mono': 'neat modern mono', 'Martian Mono': 'wide, sturdy mono', Caveat: 'quick handwriting', 'Instrument Serif': 'condensed, elegant display serif', 'DM Serif Display': 'heavy high-contrast display serif', 'IBM Plex Sans': 'engineered corporate sans', 'IBM Plex Mono': 'engineered mono', Anton: 'very heavy condensed poster sans', 'Barlow Condensed': 'slim condensed sans, like road signs', 'Libre Caslon Text': 'traditional Caslon', 'Space Mono': 'retro-futurist mono', 'DM Mono': 'soft light mono',
}
const list = {}
for (const d of readdirSync(from).filter((d) => d.startsWith('fontsource-')).sort()) {
  const meta = JSON.parse(readFileSync(join(from, d, 'metadata.json'), 'utf8'))
  const variable = d.startsWith('fontsource-variable-')
  const files = readdirSync(join(from, d)).filter((f) => f.endsWith('.woff2'))
  const pick = variable ? files : files.filter((f) => /-latin-(400|500|600|700)-(normal|italic)\.woff2$/.test(f) && !/(500|600|700)-italic/.test(f))
  const w = meta.variable?.wght
  list[meta.family] = {
    like: LIKE[meta.family], kind: { 'sans-serif': 'sans-serif', serif: 'serif', monospace: 'monospace', handwriting: 'cursive', display: meta.id === 'fredoka' || meta.id === 'unbounded' || meta.id === 'syne' ? 'sans-serif' : meta.id.includes('serif') || meta.id.includes('playfair') || meta.id.includes('bodoni') ? 'serif' : 'sans-serif' }[meta.category] ?? 'sans-serif',
    files: pick.map((f) => { copyFileSync(join(from, d, f), join(here, 'fonts', f)); return { file: f, italic: f.includes('italic'), weight: variable ? `${w?.min ?? 100} ${w?.max ?? 900}` : f.match(/-(\d+)-(normal|italic)/)[1] } }),
  }
  copyFileSync(join(from, d, 'LICENSE'), join(here, 'licences', `font-${meta.id}.txt`))
}
writeFileSync(join(here, 'fonts', 'list.json'), JSON.stringify(list))
const missing = Object.entries(list).filter(([, f]) => !f.like).map(([n]) => n)
const icons = JSON.parse(readFileSync(join(from, 'lucide-static', 'icon-nodes.json'), 'utf8'))
const drawn = Object.fromEntries(Object.entries(icons).map(([n, nodes]) => [n, nodes.map(([tag, a]) => `<${tag} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')]))
// Models often know an icon by the name it had some versions ago. The set keeps a list of these: "alert-triangle" points to "@triangle-alert".
const dashes = (s) => s.replace(/([a-z])([A-Z0-9])/g, '$1-$2').replace(/([0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase()
for (const [, all, now] of readFileSync(join(from, 'lucide', 'iconsAndAliases.mjs'), 'utf8').matchAll(/export \{([^}]*)\} from ['"]\.\/icons\/([\w-]+)\.mjs['"]/g)) {
  if (icons[now]) for (const [, was] of all.matchAll(/default as (\w+)/g)) drawn[dashes(was)] ??= `@${now}`
}
writeFileSync(join(here, 'public', 'icons.json'), JSON.stringify(drawn))
copyFileSync(join(from, 'lucide-static', 'LICENSE'), join(here, 'licences', 'icons-lucide.txt'))
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) copyFileSync(join(from, 'pdfjs-dist', f), join(here, 'public', f))
copyFileSync(join(from, 'pdfjs-dist', 'LICENSE'), join(here, 'licences', 'pdfjs.txt'))
console.log(Object.keys(list).length, 'families,', Object.keys(icons).length, 'icons', missing.length ? `without a description: ${missing.join(', ')}` : '')
