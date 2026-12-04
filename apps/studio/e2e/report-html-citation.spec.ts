import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Frame, type Page } from '@playwright/test'
import { demoPage } from '../fixtures/demo-page.ts'
import { DEMO_TITLE } from '../fixtures/demo.ts'
import { versionId } from '../fixtures/report-data.ts'

const ORIGIN = 'http://127.0.0.1:5199'
const opener = (page: Page) => page.getByRole('button', { name: `Open ${DEMO_TITLE}, HTML page` })
const pane = (page: Page) => page.getByRole('complementary', { name: DEMO_TITLE })
const html = (page: Page) => pane(page).locator('iframe.report-html-frame')
const body = (page: Page) => html(page).contentFrame()
const title = (page: Page) => pane(page).locator('#report-pane-title')
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search reports' })
const close = (page: Page) => pane(page).getByRole('button', { name: 'Close', exact: true }).click()

test.beforeEach(async ({ context }) => {
  await context.route(
    (url) => url.protocol.startsWith('http') && url.origin !== ORIGIN,
    (route) => route.abort(),
  )
})

async function open(page: Page) {
  await page.goto('/room.html?demo=1&place=knowledge')
  await search(page).fill('Pilot readout')
  const shelf = page.url()
  await opener(page).click()
  await expect(title(page)).toBeFocused()
  expect(new URL(page.url()).searchParams.get('version')).toBe(versionId(2))
  return shelf
}

const readFrame = (frame: Frame) =>
  frame.evaluate(() => {
    const source = document.querySelector('#source-4')?.getBoundingClientRect()
    return {
      address: location.href,
      document: performance.timeOrigin,
      top: source?.top,
      bottom: source?.bottom,
      height: innerHeight,
    }
  })

async function cite(page: Page) {
  await expect(html(page)).toHaveAttribute('sandbox', '')
  await expect(html(page)).toHaveAttribute('referrerpolicy', 'no-referrer')
  const frame = await (await html(page).elementHandle()).contentFrame()
  if (!frame) throw new Error('the report frame is missing')
  const outer = page.url()
  const link = body(page).getByRole('link', { name: '4', exact: true }).first()
  await expect(link).toBeVisible()
  const before = await readFrame(frame)
  await link.click()
  await expect.poll(async () => (await readFrame(frame)).address).toBe('about:srcdoc#source-4')
  const after = await readFrame(frame)
  expect(after.document).toBe(before.document)
  expect(after.top).toBeGreaterThanOrEqual(0)
  expect(after.bottom).toBeLessThanOrEqual(after.height)
  expect(page.url()).toBe(outer)
}

async function expectOriginalDownload(page: Page) {
  const downloaded = page.waitForEvent('download')
  await pane(page).getByRole('button', { name: 'Download', exact: true }).click()
  expect(await readFile(await (await downloaded).path())).toEqual(Buffer.from(demoPage(2)))
}

test('citation scrolls in the frame and one Close retains filtered Knowledge and browser history', async ({ page }) => {
  const shelf = await open(page)
  const opened = page.url()
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await cite(page)
  expect(requests).toEqual([])
  await expectOriginalDownload(page)

  await close(page)
  await expect(pane(page)).toHaveCount(0)
  await expect(page).toHaveURL(shelf)
  await expect(search(page)).toHaveValue('Pilot readout')
  await expect(opener(page)).toBeFocused()

  await page.goForward()
  await expect(page).toHaveURL(opened)
  await expect(html(page)).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(shelf)
  await expect(search(page)).toHaveValue('Pilot readout')
  await expect(pane(page)).toHaveCount(0)
})

test('citation in Enlarge permits one return to the panel and another citation before Close', async ({ page }) => {
  const shelf = await open(page)
  const side = page.url()
  await pane(page).getByRole('button', { name: 'Enlarge' }).click()
  await expect(pane(page)).toHaveAttribute('data-size', 'full')
  await cite(page)
  await pane(page).getByRole('button', { name: 'Back to side panel' }).click()
  await expect(page).toHaveURL(side)
  await expect(pane(page)).toHaveAttribute('data-size', 'side')
  await cite(page)
  await close(page)
  await expect(page).toHaveURL(shelf)
  await expect(pane(page)).toHaveCount(0)
  await expect(opener(page)).toBeFocused()
})

test('a browser without frame-aware history offers this version in Markdown and downloads original HTML', async ({
  page,
}) => {
  await page.addInitScript(() => Reflect.defineProperty(window, 'navigation', { value: undefined }))
  const shelf = await open(page)
  await expect(pane(page).getByText(/can’t open here with working citations/)).toBeVisible()
  await expect(html(page)).toHaveCount(0)
  await expectOriginalDownload(page)
  const markdown = pane(page).getByRole('button', { name: 'Read as Markdown' })
  await markdown.focus()
  await markdown.press('Enter')
  await expect(title(page)).toBeFocused()
  expect(new URL(page.url()).searchParams.get('version')).toBe(versionId(2))
  await expect(pane(page).getByText(/Markdown · v2/)).toBeVisible()
  await pane(page).getByRole('button', { name: 'Source 1', exact: true }).first().click()
  await expect(pane(page).getByRole('tab', { name: /^Sources/ })).toHaveAttribute('aria-selected', 'true')
  await close(page)
  await expect(page).toHaveURL(shelf)
  await expect(pane(page)).toHaveCount(0)
})

const REWRITE = `/@fs${fileURLToPath(new URL('../src/features/artifacts/in-page-links.ts', import.meta.url))}`

test('only the frame copy rewrites links, and inspecting the HTML loads no resources', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/frame-probe.png', (route) => {
    requests.push(route.request().url())
    return route.fulfill({ status: 204 })
  })
  await page.goto('/room.html')
  const htmlText =
    '<!doctype html><html><head><title>Report</title></head><body><img src="/frame-probe.png"><p id="one">A source</p><a href="#one">See source</a></body></html>'
  const revised = await page.evaluate(
    async ({ path, text }) => {
      const module: unknown = await import(path)
      const rewrite: unknown = typeof module === 'object' && module !== null ? Reflect.get(module, 'framed') : null
      if (typeof rewrite !== 'function') throw new Error('framed() is missing')
      const framed = (input: string) => {
        const rendered: unknown = Reflect.apply(rewrite, undefined, [input])
        return typeof rendered === 'string' ? rendered : null
      }
      return {
        safe: framed(text),
        styled: framed(text.replace('<title>', '<style>a[href^="#"] { color: red }</style><title>')),
        entity: framed(text.replace('href="#one"', 'href="&#35;one"')),
      }
    },
    { path: REWRITE, text: htmlText },
  )
  expect(revised).toEqual({
    safe: htmlText.replace('href="#one"', 'href="about:srcdoc#one"'),
    styled: null,
    entity: null,
  })
  expect(requests).toEqual([])
})
