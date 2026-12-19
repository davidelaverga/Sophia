// Optional browser half of the signed A89 database test. Each preview hop calls the real content handler.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { chromium, expect, type Page } from '@playwright/test'
import { previewRequestHeaders } from '../../api/src/routes/prototype-preview-content.ts'

type ContentHandler = (request: Request) => Promise<Response>
type ContentFactory = (previewOrigin: string, studioOrigin: string) => ContentHandler

async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  return address.port
}

function studioPage(url: string, entrySha256: string) {
  return `<!doctype html><body><script>
    const permit = ${JSON.stringify(url)};
    addEventListener('message',e=>{
      if(e.origin===new URL(permit).origin && e.data.kind==='preview-ready') document.body.dataset.ready='true'
    });
    fetch(permit, {method:'HEAD',credentials:'omit'}).then(response => {
      if (!response.ok || response.headers.get('x-sophia-preview-entry-sha256') !== ${JSON.stringify(entrySha256)}) return;
      const frame = document.createElement('iframe');
      frame.title = 'Explore';
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      frame.src = new URL('shell.html', permit).href;
      document.body.append(frame);
    });
  </script>`
}

async function servePreview(
  studio: Server,
  content: Server,
  makeHandler: ContentFactory,
  signedUrl: string,
  entrySha256: string,
) {
  const [studioPort, contentPort] = await Promise.all([listen(studio), listen(content)])
  // Both loopback hosts are trustworthy origins in Chromium. Hostnames stay distinct for the real frame policy.
  const studioOrigin = `http://127.0.0.1:${studioPort}`
  const contentOrigin = `http://localhost:${contentPort}`
  const handler = makeHandler(contentOrigin, studioOrigin)
  const url = new URL(new URL(signedUrl).pathname, contentOrigin).href
  const requests: { file: string; status: number }[] = []
  studio.on('request', (req, res) => {
    if (req.url !== '/') return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(studioPage(url, entrySha256))
  })
  content.on('request', (req, res) => {
    if (req.method !== 'HEAD' && req.method !== 'GET') {
      res.writeHead(404).end()
      return
    }
    const target = contentOrigin + (req.url ?? '')
    void handler(new Request(target, { method: req.method, headers: previewRequestHeaders(req.headers) }))
      .then(async (response) => {
        const path = new URL(target).pathname
        requests.push({ file: path.slice(path.lastIndexOf('/') + 1), status: response.status })
        res
          .writeHead(response.status, Object.fromEntries(response.headers))
          .end(Buffer.from(await response.arrayBuffer()))
      })
      .catch(() => res.writeHead(500).end())
  })
  return { studioOrigin, requests }
}

export async function exerciseNativeFinchPreview(
  executablePath: string,
  makeHandler: ContentFactory,
  signedUrl: string,
  entrySha256: string,
) {
  const studio = createServer()
  const content = createServer()
  const browser = await chromium.launch({ executablePath })
  try {
    const { studioOrigin, requests } = await servePreview(studio, content, makeHandler, signedUrl, entrySha256)
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const outbound: string[] = []
    await page.route('https://**/*', async (route) => {
      outbound.push(new URL(route.request().url()).origin)
      await route.abort()
    })
    await page.goto(studioOrigin)
    await expect(page.locator('body'), JSON.stringify(requests)).toHaveAttribute('data-ready', 'true', {
      timeout: 10_000,
    })
    await exerciseB1(page)
    assert.deepEqual(outbound, [])
    assert.deepEqual(
      requests.slice(0, 3),
      ['index.html', 'shell.html', 'document.html'].map((file) => ({ file, status: 200 })),
    )
    return { browser: browser.version(), opaqueFrame: true, networkBlocked: true, browserReload: true }
  } finally {
    await browser.close()
    studio.close()
    content.close()
  }
}

async function exerciseB1(page: Page) {
  const shell = page.frameLocator('iframe[title="Explore"]')
  await expect(shell.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  const finch = shell.frameLocator('iframe')
  const who = finch.getByLabel('Simulated actor')
  const assign = finch.getByRole('button', { name: 'Assign follow-up' })
  const ack = finch.getByRole('button', { name: 'Acknowledge exception' })
  const state = finch.getByRole('status')
  await expect(finch.getByText('Simulation · no real assignments')).toBeVisible()
  await expect(state).toHaveText('Awaiting vessel response')
  await expect(assign).toBeDisabled()
  await expect(ack).toBeHidden()
  await who.selectOption('Chief engineer')
  await expect(ack).toBeHidden()
  await expect(assign).toBeDisabled()
  await who.selectOption('Vessel team member')
  await ack.click()
  await expect(assign).toBeDisabled()
  await expect(state).toHaveText('Ready for shore')
  await who.selectOption('Shore analyst')
  await assign.click()
  await expect(state).toHaveText('Follow-up assigned')
  await expect(finch.locator('[data-component-id="vessel_response"]')).toHaveCount(1)
  const inner = page.frames().find((frame) => frame.url().endsWith('/document.html'))
  assert.ok(inner)
  assert.equal(await inner.evaluate(() => self.origin), 'null')
  assert.equal(
    await inner.evaluate(() => fetch('https://finch-egress.invalid/probe').catch(() => 'blocked')),
    'blocked',
  )
  await page.reload()
  await expect(state).toHaveText('Awaiting vessel response')
  await expect(assign).toBeDisabled()
}
