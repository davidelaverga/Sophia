// The plain rules: colours, icons, repairs and quotes. No browser and no model.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { address, isPublic } from '../camera.mjs'
import { PLAIN, clean, contrast, designFile, draft, frame, iconFor, icons, keepLook, lookUp, palette, same, values, vars } from '../kit.mjs'
import { mend } from '../models.mjs'

const set = JSON.parse(readFileSync(new URL('../public/icons.json', import.meta.url)))
const fonts = JSON.parse(readFileSync(new URL('../fonts/list.json', import.meta.url)))

test('an icon is found by its old name and by its words', () => {
  assert.equal(iconFor('house', set), 'house')
  for (const old of ['alert-triangle', 'home', 'edit', 'more-horizontal', 'bar-chart-3', 'help-circle', 'waves']) assert.ok(set[iconFor(old, set)]?.startsWith('<'), old)
  assert.equal(iconFor('not-an-icon', set), null)
  assert.match(icons('<i class="big" data-icon="home"></i>', set), /^<svg class="i big"[^>]*><path/)
  assert.match(icons('<i data-icon="not-an-icon"></i>', set), /data-missing-icon="not-an-icon"/)
})
test('every look can be read, whatever a model chose', () => {
  for (const [ground, ink, accent] of [['#ffffff', '#dddddd', '#ffee00'], ['#101014', '#222222', '#333333'], ['#e8c83c', '#c8a820', '#ffffff']]) {
    const c = values({ ...PLAIN, colours: { ...PLAIN.colours, ground, surface: ground, ink, soft: ink, accent, shell: accent } }).colours
    assert.ok(contrast(c.ink, c.ground) >= 7, 'text')
    assert.ok(contrast(c.soft, c.ground) >= 4.5, 'secondary text')
    assert.ok(contrast(c['on-main'], c.main) >= 4.5, 'button')
    assert.ok(contrast(c['accent-ink'], c.ground) >= 4.5, 'accent as text')
    assert.ok(contrast(c['shell-soft'], c.shell) >= 4.5, 'navigation')
  }
})
test('colours of a picture are copied exactly, small vivid ones too', () => {
  const px = new Uint8ClampedArray(4 * 1000)
  for (let i = 0; i < 1000; i++) px.set(i < 700 ? [242, 228, 201, 255] : i < 995 ? [22, 50, 74, 255] : [219, 74, 45, 255], i * 4)
  assert.deepEqual(palette(px).map((c) => c.hex), ['#f2e4c9', '#16324a', '#db4a2d'])
})
test('a change of the look reaches a screen as plain values', () => {
  const v = vars(values({ ...PLAIN, shape: { control: 20, panel: 30, line: 1 } }), fonts)
  assert.equal(v['--r'], '20px')
  assert.equal(v['--accent'], PLAIN.colours.accent)
  assert.ok(Object.values(v).every((x) => x !== undefined && !/undefined|NaN/.test(String(x))))
})
test('what a model wrote is cleaned', () => {
  assert.equal(clean('```html\n<style>a{}</style><p>Hi</p><!-- note -->\n```'), '<style>a{}</style><p>Hi</p>')
  assert.equal(clean('<html><head><style>b{}</style></head><body class="x"><p>Hi</p></body></html>'), '<style>b{}</style>\n<p>Hi</p>')
  assert.equal(clean('<input class="field" autofocus placeholder="Find">'), '<input class="field" placeholder="Find">')
})
test('a page that is still being written never runs a script', () => {
  assert.equal(draft('<style>p{color:red'), '')
  assert.equal(draft('<style>p{}</style><p>Hi</p><script>alert(1)'), '<style>p{}</style><p>Hi</p>')
  assert.equal(draft('<style>p{}</style><p>Hi</p><div cla'), '<style>p{}</style><p>Hi</p>')
})
test('a repair needs an exact piece that is there once', () => {
  assert.deepEqual(mend('<p>a</p><p>b</p>', [{ old: '<p>a</p>', new: '<p>$1</p>' }, { old: '<p>', new: '<b>' }, { old: 'zzz', new: '' }]), { code: '<p>$1</p><p>b</p>', done: 1, missed: 2 })
})
test('a quote is looked up in the document itself', () => {
  const pages = ['The boats\n Marisol    14.2 m   Chiara Bena\u00adssi', 'Replace the keel bolts (14 pieces)  “soon”'].map(same)
  assert.equal(lookUp({ quote: 'Marisol 14.2 m Chiara Benassi', page: 1 }, pages), 1)
  assert.equal(lookUp({ quote: 'keel bolts (14 pieces) "soon"', page: 1 }, pages), 2, 'it stands on another page than was said')
  assert.equal(lookUp({ quote: 'keel bolts (15 pieces)', page: 2 }, pages), null)
})
test('only public addresses are opened', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '0.0.0.0', '100.64.0.1']) assert.equal(isPublic(ip), false, ip)
  for (const ip of ['1.1.1.1', '151.101.1.140', '2606:4700::1111']) assert.equal(isPublic(ip), true, ip)
  for (const typed of ['file:///etc/passwd', 'javascript:alert(1)', 'http://127.0.0.1/', 'localhost:4755', 'http://[::1]/', 'http://127.1/', 'http://0x7f.1/', 'http://printer.local/', 'https://name:word@example.com/']) await assert.rejects(address(typed), undefined, typed)
})
test('a kept screen needs nothing from outside', () => {
  const html = frame({ look: PLAIN, body: '<p>Hi</p>', fonts, at: () => 'data:font/woff2;base64,AA' })
  assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org)/)
  assert.match(html, /default-src 'none'/)
  assert.match(designFile(PLAIN), /^---\nversion: alpha/)
})
test('a screen cannot give itself another look', () => {
  const kept = keepLook('<style>:root{--ground:#c9c4c1;--mine:4px}.a{--accent:red;color:var(--accent)}</style><p style="--ink:#000;margin:0">var(--ink): stays</p><script>const s="--ink:1"</script>')
  assert.ok(!/--ground:|--accent:red/.test(kept))
  assert.match(kept, /--mine:4px/)
  assert.match(kept, /color:var\(--accent\)/)
  assert.match(kept, /margin:0/)
  assert.match(kept, /var\(--ink\): stays/)
})
