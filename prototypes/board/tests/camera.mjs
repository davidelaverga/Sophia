// Opening a link: what lies over a page is taken away for the picture, the page itself stays. A small website on this computer stands in for the web.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { look } from '../camera.mjs'

const PAGE = (over, more = '') => `<!doctype html><title>Harbour notes</title><style>body{margin:0;font:18px sans-serif;background:#f4efe6;color:#112233}header{position:sticky;top:0;background:#0b5563;color:#fff;padding:20px}main{padding:60px;height:1800px}${more}</style><header><nav><a href="/">Home</a> <a href="/privacy">Privacy</a></nav></header><main><h1>Harbour notes</h1><p>Boats, tides and people of a small harbour, written down every week.</p></main>${over}`
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC', 'base64')
const PAGES = {
  '/banner': PAGE('<div id="onetrust-consent-sdk"><div class="onetrust-pc-dark-filter" style="position:fixed;inset:0;background:rgba(1,2,3,.5)"></div><div id="onetrust-banner-sdk" style="position:fixed;bottom:0;left:0;right:0;height:240px;background:#ff00aa">We use cookies. <button>Accept all</button></div></div>', 'html,body{overflow:hidden}'),
  '/shadow': PAGE('<div id="usercentrics-root"></div><script>document.querySelector("#usercentrics-root").attachShadow({ mode: "open" }).innerHTML = \'<div style="position:fixed;inset:20% 30%;background:#ff00aa">Cookies <button>OK</button></div>\'</script>'),
  '/letter': PAGE('<div role="dialog" aria-modal="true" style="position:fixed;inset:15% 25%;background:#ff00aa"><h2>Join our newsletter</h2><input></div><div style="position:fixed;inset:0;background:rgba(1,2,3,.5)"></div>'),
  '/app': PAGE('<aside style="position:fixed;left:0;top:70px;bottom:0;width:240px;background:#ff00aa"><nav><a href="/">Inbox</a> <a href="/privacy">Privacy and cookies</a></nav></aside>'),
}
let site
const at = (path) => look(`http://127.0.0.1:4771${path}`, () => true)
before(async () => {
  site = createServer((req, res) => {
    if (PAGES[req.url]) res.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[req.url])
    else if (req.url === '/picture.png') res.writeHead(200, { 'content-type': 'image/png' }).end(PIXEL)
    else if (req.url === '/plan.pdf') res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF-1.4')
    else if (req.url === '/all.zip') res.writeHead(200, { 'content-type': 'application/zip' }).end('PK')
    else res.writeHead(404).end('nothing here')
  }).listen(4771, '127.0.0.1')
})
after(() => site.close())
const PINK = /ff00aa/
const SHEET = /at 50%/

for (const [path, what] of [['/banner', 'a banner about cookies and the grey sheet behind it'], ['/shadow', 'a banner that hides in a shadow root'], ['/letter', 'a newsletter window']]) {
  test(`${what} is taken away`, async () => {
    const { made, first, phone } = await at(path)
    assert.doesNotMatch(made.fills.join(), PINK)
    assert.doesNotMatch(made.fills.join(), SHEET)
    assert.match(made.fills.join(), /0b5563/, 'the header stays')
    assert.ok(first.length > 1000 && phone.length > 1000)
  })
}
test('a side menu that mentions cookies stays', async () => assert.match((await at('/app')).made.fills.join(), PINK))
test('a link to a picture brings the picture', async () => {
  const r = await at('/picture.png')
  assert.ok(r.picture && !r.first)
})
test('a link to a file says what to do', async () => {
  await assert.rejects(at('/plan.pdf'), /is a PDF/)
  await assert.rejects(at('/all.zip'), /download/)
  await assert.rejects(at('/gone'), /404/)
})
