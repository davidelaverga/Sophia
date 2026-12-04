import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Frame, type Page } from '@playwright/test'
import { demoPage } from '../fixtures/demo-page.ts'
import { DEMO_TITLE } from '../fixtures/demo.ts'
import { REPORT, versionId } from '../fixtures/report-data.ts'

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
  await expect(page.locator('.knowledge .report-card')).toHaveCount(1)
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
  expect(await pane(page).evaluate((node) => getComputedStyle(node).transform)).toBe('none')
  await cite(page)
  await pane(page).getByRole('button', { name: 'Back to side panel' }).click()
  await expect(page).toHaveURL(side)
  await expect(pane(page)).toHaveAttribute('data-size', 'side')
  expect(await pane(page).evaluate((node) => getComputedStyle(node).transform)).toBe('none')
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

test('the fallback replaces the frame while keeping the review, design limitations and revision action', async ({
  page,
}) => {
  await page.goto('/room.html')
  const fixture = `/@fs${fileURLToPath(new URL('../fixtures/html-citation-preview.tsx', import.meta.url))}`
  await page.evaluate(async (path) => {
    const module: unknown = await import(path)
    const show: unknown =
      typeof module === 'object' && module !== null ? Reflect.get(module, 'showUnavailableCitationPreview') : null
    if (typeof show !== 'function') throw new Error('the HTML preview fixture is missing')
    Reflect.apply(show, undefined, [])
  }, fixture)
  await expect(page.getByText('Its visual review still had findings', { exact: false })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Limitations of the design' })).toContainText('Fixture limitation')
  await expect(page.getByRole('button', { name: 'Revise with Sophia…' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Read as Markdown' })).toBeVisible()
  await expect(page.locator('.report-html-frame')).toHaveCount(0)
})

/** Pause the viewer's traversal without changing the browser's real entries or manual Back. */
async function holdReportTraversal(page: Page) {
  await page.addInitScript(() => {
    Reflect.defineProperty(window.navigation, 'traverseTo', {
      value: () => {
        const { promise, reject } = Promise.withResolvers<never>()
        Reflect.set(window, 'rejectReportStep', () => reject(new DOMException('Interrupted', 'AbortError')))
        return { committed: promise, finished: promise }
      },
    })
  })
}

async function deepReport(page: Page, place: 'knowledge' | 'work') {
  await page.goto(`/room.html?demo=1&place=${place}&report=${REPORT}&version=${versionId(2)}&format=html`)
  await expect(html(page)).toBeVisible()
  const side = page.url()
  await pane(page).getByRole('button', { name: 'Enlarge' }).click()
  await expect(pane(page)).toHaveAttribute('data-size', 'full')
  return side
}

const stepHeld = (page: Page) =>
  expect.poll(() => page.evaluate(() => typeof Reflect.get(window, 'rejectReportStep'))).toBe('function')

test('a rejected Close cannot erase the deep-linked report on a later manual Back', async ({ page }) => {
  await holdReportTraversal(page)
  const side = await deepReport(page, 'knowledge')
  await close(page)
  await stepHeld(page)
  await page.evaluate(() => {
    const reject: unknown = Reflect.get(window, 'rejectReportStep')
    if (typeof reject !== 'function') throw new Error('no traversal was held')
    Reflect.apply(reject, undefined, [])
  })
  await page.goBack()
  await expect(page).toHaveURL(side)
  await expect(pane(page)).toHaveAttribute('data-size', 'side')
})

test('an unrelated Back discards the pending close and its action', async ({ page }) => {
  await holdReportTraversal(page)
  const side = await deepReport(page, 'work')
  const full = page.url()
  const goal = 'Roll the new onboarding out to every region'
  await page.getByRole('group', { name: 'What it was made for' }).getByRole('button', { name: goal }).click()
  await stepHeld(page)
  await page.evaluate(() => {
    const unrelated = new URL(location.href)
    unrelated.searchParams.set('other', '1')
    history.pushState(null, '', unrelated)
  })
  await page.goBack()
  await expect(page).toHaveURL(full)
  await expect(pane(page)).toHaveAttribute('data-size', 'full')
  await expect(page.getByRole('dialog', { name: goal })).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(side)
  await expect(pane(page)).toHaveAttribute('data-size', 'side')
  await expect(page.getByRole('dialog', { name: goal })).toHaveCount(0)
})

test('Close focuses Knowledge search when the report card is no longer in the results', async ({ page }) => {
  const shelf = await open(page)
  await search(page).fill('nothing matches this fixture')
  await expect(opener(page)).toHaveCount(0)
  await close(page)
  await expect(page).toHaveURL(shelf)
  await expect(pane(page)).toHaveCount(0)
  await expect(search(page)).toBeFocused()
})

test('a close followed by an action opens the goal when its intended entry is reached', async ({ page }) => {
  const side = await deepReport(page, 'work')
  const goal = 'Roll the new onboarding out to every region'
  await page.getByRole('group', { name: 'What it was made for' }).getByRole('button', { name: goal }).click()
  await expect(page.getByRole('dialog', { name: goal })).toBeVisible()
  await expect(pane(page)).toHaveCount(0)
  expect(new URL(page.url()).pathname).toBe(new URL(side).pathname)
  expect(new URL(page.url()).searchParams.has('report')).toBe(false)
})
