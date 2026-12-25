// The pilot's Studio loop (VP-08) in the signed-in app on its fixture page: the room's Build lens. SIMULATED throughout:
// the versions are recorded pages of a fictional product, the element map and the regeneration are answered by the
// fixture (fixtures/next-studio.ts), and no account or API is real.
import { createHash } from 'node:crypto'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { OFF, ON, PROJECT, signedIn } from './support.ts'

const SESSION = '00000000-0000-4000-8000-0000000008a0'
const loopAt = (app: string, fx = '') => `${app}/p/${PROJECT}/studio?lens=build&loop=${SESSION}&work=lost&fx=${fx}`
const loop = (page: Page) => page.getByRole('region', { name: 'Build: versions and comments' })
const viewing = (page: Page) => loop(page).locator('[data-viewing]')
const frameOf = (page: Page, label: string) => loop(page).locator(`figure[data-version="${label}"]`)
const version = (page: Page, label: string) =>
  loop(page).getByRole('group', { name: 'Versions' }).getByRole('button', { name: label })
const pins = (page: Page) => loop(page).locator('.vt-pin')
const marks = (page: Page) => loop(page).locator('.vt-mark')
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

/** What the fixture kept of what the page sent (fixtures/next-studio.ts). */
interface StudioLog {
  feedback: { versionId: string; entrySha256: string; viewId: string; text: string }[]
  asked: unknown[]
  escaped: string[]
}
async function logged(page: Page): Promise<StudioLog> {
  const raw: string = await page.evaluate(() => JSON.stringify(Reflect.get(window, 'nextStudioFixture') ?? null))
  const value: unknown = JSON.parse(raw)
  const none: StudioLog = { feedback: [], asked: [], escaped: [] }
  return typeof value === 'object' && value !== null ? { ...none, ...value } : none
}

/** Every request the app made through `fetch`, as the app fixture lists them (the fixture API answers in the page). */
async function requests(page: Page): Promise<string[]> {
  const raw: string = await page.evaluate(() => {
    const kept: unknown = Reflect.get(window, 'nextFixture')
    return JSON.stringify(Reflect.get(Object(kept), 'requests') ?? [])
  })
  const list: unknown = JSON.parse(raw)
  return Array.isArray(list) ? list.map((r: unknown) => String(Reflect.get(Object(r), 'url'))) : []
}

async function open(context: BrowserContext, fx = ''): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.goto(loopAt(ON, fx))
  await expect(viewing(page)).toBeVisible()
  return page
}

async function pin(page: Page, element: string, words: string): Promise<void> {
  await loop(page).getByRole('button', { name: 'Pin a comment' }).click()
  await loop(page)
    .getByRole('button', { name: `Pin to ${element}` })
    .click()
  await loop(page).getByLabel('Your comment').fill(words)
  await loop(page).getByRole('button', { name: 'Pin comment' }).click()
  await expect(pins(page).filter({ hasText: words })).toBeVisible()
}

/** What the frame of `label` shows, fetched as the frame fetched it, and the checksum the page names for it. */
async function shown(page: Page, label: string) {
  const figure = frameOf(page, label)
  const src = await figure.locator('iframe').getAttribute('src')
  const named = await figure.getAttribute('data-checksum')
  const response = await page.request.get(src ?? '')
  return {
    src: src ?? '',
    named,
    bytes: sha(await response.body()),
    policy: response.headers()['content-security-policy'],
  }
}

test('the version named on screen is the one in the frame, by checksum', async ({ context }) => {
  const page = await open(context)
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(loop(page).getByText('A page where someone at Finch asks for time off', { exact: false })).toBeVisible()
  const b2 = await shown(page, 'B2')
  expect(b2.named).toBe(b2.bytes)
  await expect(frameOf(page, 'B2')).toContainText(`checksum ${b2.bytes.slice(0, 12)}`)
  await version(page, 'B1').click()
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: none')
  const b1 = await shown(page, 'B1')
  expect(b1.named).toBe(b1.bytes)
  expect(b1.bytes).not.toBe(b2.bytes)
  await expect(frameOf(page, 'B2')).toHaveCount(0)
})

test('a pin is saved against the version and its checksum, survives a reload, and reads «on B2» from B1', async ({
  context,
}) => {
  const page = await open(context)
  await pin(page, 'Note field', 'Make the note field required')
  await expect(pins(page)).toHaveAttribute('data-place', 'here')
  await expect(pins(page)).toContainText('on B2')
  await expect(pins(page)).toContainText('Pinned to Note field')
  await expect(marks(page)).toHaveText('1')
  // The words went through the Studio's feedback client, against exactly what the frame shows.
  const { named } = await shown(page, 'B2')
  const saved = (await logged(page)).feedback
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ text: 'Make the note field required', entrySha256: named })

  await page.reload()
  await expect(pins(page)).toContainText('Make the note field required')
  await expect(marks(page)).toHaveText('1')

  await version(page, 'B1').click()
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: none')
  await expect(pins(page)).toHaveAttribute('data-place', 'elsewhere')
  await expect(pins(page)).toContainText('on B2')
  // It is not drawn on B1's frame: it was never made there.
  await expect(marks(page)).toHaveCount(0)
  await version(page, 'B2').click()
  await expect(marks(page)).toHaveText('1')
})

test('a comment on a render whose checksum no longer matches is stale in words, not moved', async ({ context }) => {
  const page = await open(context)
  await pin(page, 'Send button', 'Say what happens next')
  const before = await shown(page, 'B2')
  await page.goto(loopAt(ON, 'b2-rerendered'))
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  const after = await shown(page, 'B2')
  expect(after.named).toBe(after.bytes)
  expect(after.named).not.toBe(before.named)
  await expect(pins(page)).toHaveAttribute('data-place', 'stale')
  await expect(pins(page)).toContainText('on B2 · stale')
  await expect(pins(page)).toContainText('It has not been moved')
  await expect(marks(page)).toHaveCount(0)
  // A stale comment is not what a new version is asked from.
  await expect(loop(page).getByRole('button', { name: 'Regenerate' })).toHaveAttribute('aria-disabled', 'true')
})

test('nothing inside the frame runs, reads the Studio or calls it', async ({ context }) => {
  // What reached a server, and what the browser refused before it left (the page's policy).
  const answered: string[] = []
  const refused: string[] = []
  context.on('response', (response) => answered.push(response.url()))
  context.on('requestfailed', (request) => refused.push(`${request.url()} ${request.failure()?.errorText ?? ''}`))
  const page = await open(context)
  // B1's page carries an attempt to leave: a script that writes to the Studio and calls it, and an image asked of it.
  await version(page, 'B1').click()
  const b1 = await shown(page, 'B1')
  const html = await (await page.request.get(b1.src)).text()
  expect(html).toContain("parent.postMessage('escaped'")
  const frame = frameOf(page, 'B1').locator('iframe')
  await expect(frame).toHaveAttribute('sandbox', '')
  await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
  expect(new URL(b1.src).origin).not.toBe(new URL(ON).origin)
  expect(b1.policy).toContain("script-src 'none'")
  expect(b1.policy).toContain('sandbox')
  const inner = page.frames().find((f) => f.url() === b1.src)
  await inner?.waitForLoadState('load')
  expect(inner).toBeDefined()
  await expect(page).not.toHaveTitle('escaped')
  expect(await page.evaluate(() => Reflect.has(window, 'nextStudioFixture'))).toBe(true)
  expect((await logged(page)).escaped).toEqual([])
  expect(answered.filter((url) => url.includes('escape-probe'))).toEqual([])
  // Only the page's own policy may have stopped the image: anything else that failed is said.
  expect(refused.filter((line) => line.includes('escape-probe') && !/csp/i.test(line))).toEqual([])
  // The host's own part: a frame with nothing allowed, no name to be reached by, and no feature handed to it.
  for (const handed of ['allow', 'name', 'allowfullscreen', 'srcdoc']) {
    expect(await frame.getAttribute(handed)).toBeNull()
  }
})

test('with the page’s own policy taken away, the host’s frame alone still lets nothing in it run', async ({
  context,
}) => {
  // The recorded page is served without its policy: what stops its script now is only the frame the Studio drew.
  await context.route('**/v1/previews/**', async (route) => {
    const response = await route.fetch()
    const headers = { ...response.headers() }
    delete headers['content-security-policy']
    await route.fulfill({ response, headers })
  })
  const page = await open(context)
  await version(page, 'B1').click()
  const src = (await frameOf(page, 'B1').locator('iframe').getAttribute('src')) ?? ''
  await expect.poll(() => page.frames().some((f) => f.url() === src)).toBe(true)
  const inner = page.frames().find((f) => f.url() === src)
  await inner?.waitForLoadState('load')
  const served = await inner?.evaluate(() => document.documentElement.outerHTML).catch(() => 'not readable')
  // Playwright reads the frame from outside; the page's script is there and did not run.
  expect(served).toContain("parent.postMessage('escaped'")
  await expect(page).not.toHaveTitle('escaped')
  expect((await logged(page)).escaped).toEqual([])
})

test('an unavailable regenerate route is said in words on the button’s result, labelled simulated', async ({
  context,
}) => {
  const page = await open(context, 'regen-off')
  await pin(page, 'Note field', 'Make the note field required')
  await loop(page).getByRole('button', { name: 'Regenerate' }).click()
  const result = loop(page).locator('[data-regenerate]')
  await expect(result).toContainText('Simulated')
  await expect(result).toContainText('cannot be asked for from pinned comments yet')
  // The request was made (the fixture lists it below), so the page does not say that nothing was sent.
  await expect(result).toContainText('the request was made and turned away')
  await expect(result).toContainText('No version was made')
  await expect(result).not.toContainText('Nothing was sent')
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(version(page, 'B3')).toHaveCount(0)
  await expect(pins(page)).toContainText('Make the note field required')
  const sent = (await logged(page)).asked
  expect(sent).toEqual([
    {
      versionId: '00000000-0000-4000-8000-0000000008b2',
      comments: [{ elementId: 'note', text: 'Make the note field required' }],
    },
  ])
})

test('a replayed B3 is called a replay, B2 stays beside it, and the approved version is still B1', async ({
  context,
}) => {
  const page = await open(context, 'approved-b1')
  // The first look is the approved version, by name.
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await version(page, 'B2').click()
  await pin(page, 'Note field', 'Make the note field required')
  await loop(page).getByRole('button', { name: 'Regenerate' }).click()
  await expect(viewing(page)).toHaveText('You are viewing B3 · approved: B1')
  const result = loop(page).locator('[data-regenerate]')
  await expect(result).toContainText('Simulated')
  await expect(result).toContainText('B3 is a recorded version, replayed in answer to the comments on B2')
  // The old version stays for comparison, each frame named with its own checksum.
  const [b2, b3] = [await shown(page, 'B2'), await shown(page, 'B3')]
  expect(b2.named).toBe(b2.bytes)
  expect(b3.named).toBe(b3.bytes)
  await expect(version(page, 'B1')).toContainText('approved')
  await expect(pins(page)).toContainText('on B2')
  // B3 is there on the next load too, and still nothing but B1 is approved.
  await page.reload()
  await expect(viewing(page)).toContainText('approved: B1')
  await expect(version(page, 'B3')).toBeVisible()
})

test('where feedback is not served, the comment is pinned on the device and the page says it was not sent', async ({
  context,
}) => {
  const page = await open(context, 'feedback-off')
  await pin(page, 'Title', 'Shorter title')
  await expect(loop(page).locator('[data-comment-note]')).toContainText('It was not sent to the project')
  expect((await logged(page)).feedback).toEqual([])
})

test('where no element map is served, nothing can be pinned and the page says why', async ({ context }) => {
  const page = await open(context, 'elements-off')
  await expect(loop(page).getByRole('button', { name: 'Pin a comment' })).toHaveAttribute('aria-disabled', 'true')
  await expect(loop(page).locator('[data-no-map]')).toContainText('no element map is served for it yet')
})

test('a map that could not be read is said to be unread, not unserved', async ({ context }) => {
  const page = await open(context, 'elements-fail')
  await expect(loop(page).getByRole('button', { name: 'Pin a comment' })).toHaveAttribute('aria-disabled', 'true')
  await expect(loop(page).locator('[data-no-map]')).toContainText('could not be read')
  await expect(loop(page)).not.toContainText('no element map is served')
})

test('after no reply, the next press sends and pins that same comment, not what the form holds by then', async ({
  context,
}) => {
  const page = await open(context, 'feedback-lost')
  const note = loop(page).locator('[data-comment-note]')
  await loop(page).getByRole('button', { name: 'Pin a comment' }).click()
  await loop(page).getByRole('button', { name: 'Pin to Note field' }).click()
  await loop(page).getByLabel('Your comment').fill('Make the note field required')
  await loop(page).getByRole('button', { name: 'Pin comment' }).click()
  await expect(note).toContainText('«Make the note field required» on B2 may have been saved')
  await expect(pins(page)).toHaveCount(0)
  // Another version, another element, other words: the press that follows must not dress the first comment in them.
  await version(page, 'B1').click()
  await loop(page).getByRole('button', { name: 'Pin a comment' }).click()
  await loop(page).getByRole('button', { name: 'Pin to Title' }).click()
  await loop(page).getByLabel('Your comment').fill('Shorter title')
  await loop(page).getByRole('button', { name: 'Pin comment' }).click()
  await expect(pins(page)).toHaveCount(1)
  await expect(pins(page)).toContainText('Make the note field required')
  await expect(pins(page)).toContainText('on B2')
  await expect(note).toContainText('The comment that had no reply is pinned now')
  await expect(loop(page).getByLabel('Your comment')).toHaveValue('Shorter title')
  const first = (await logged(page)).feedback
  expect(first).toHaveLength(1)
  expect(first[0]).toMatchObject({
    versionId: '00000000-0000-4000-8000-0000000008b2',
    text: 'Make the note field required',
  })
  // The second comment is its own: pinned on B1, sent once, against B1.
  await loop(page).getByRole('button', { name: 'Pin comment' }).click()
  await expect(pins(page)).toHaveCount(2)
  const sent = (await logged(page)).feedback
  expect(sent.map((f) => [f.versionId.slice(-2), f.text])).toEqual([
    ['b2', 'Make the note field required'],
    ['b1', 'Shorter title'],
  ])
  // Each was saved against the view of its own version, not the one on screen at the press.
  expect(sent[0]?.viewId).not.toBe(sent[1]?.viewId)
  expect(sent[0]?.entrySha256).not.toBe(sent[1]?.entrySha256)
})

test('a version that arrives on its own changes neither the one on screen nor the approved one', async ({
  context,
}) => {
  const page = await open(context, 'approved-b1')
  await version(page, 'B2').click()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B1')
  // B3 is made elsewhere; the page reads the design again when the window is looked at.
  await page.evaluate(() => {
    sessionStorage.setItem('fixture.next.studio.b3', '1')
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
  await expect(version(page, 'B3')).toBeVisible()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B1')
  await expect(frameOf(page, 'B2')).toBeVisible()
  await expect(frameOf(page, 'B3')).toHaveCount(0)
})

test('looking back at the window asks for no new permit, so the frame is not loaded again', async ({ context }) => {
  const page = await open(context)
  const src = await frameOf(page, 'B2').locator('iframe').getAttribute('src')
  const permits = async () => (await requests(page)).filter((url) => url.includes('preview-permits')).length
  const reads = async () => (await requests(page)).filter((url) => url.endsWith(`/sessions/${SESSION}`)).length
  const [permitsBefore, readsBefore] = [await permits(), await reads()]
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
  // The design is read again on that look; the permit is not.
  await expect.poll(reads).toBeGreaterThan(readsBefore)
  expect(await permits()).toBe(permitsBefore)
  expect(await frameOf(page, 'B2').locator('iframe').getAttribute('src')).toBe(src)
})

test('the simulated parts say so on screen, and the room keeps its way in', async ({ context }) => {
  const page = await open(context)
  await expect(loop(page).getByText('Simulated', { exact: true })).toBeVisible()
  await expect(loop(page)).toContainText('comes from a recorded map')
  await expect(page.getByRole('button', { name: 'Join the call' }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Converse' }).click()
  await expect(loop(page)).toHaveCount(0)
  // Two lenses are offered and two are drawn: Explore is not in the bar at all, hidden or otherwise.
  await expect(page.getByRole('tab')).toHaveCount(2)
  await expect(page.getByRole('tab', { name: 'Build' })).toBeVisible()
  await expect(page.locator('#lens-explore')).toHaveCount(0)
  // The key the Build tab names is the key that opens it.
  await page.getByRole('tab', { name: 'Converse' }).blur()
  await page.keyboard.press('2')
  await expect(loop(page)).toBeVisible()
})

test('@phone the loop stacks and nothing runs past the edge', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await open(context)
  await pin(page, 'Note field', 'Make the note field required')
  const wide = await page.evaluate(() => {
    const root = document.querySelector('.vt-root')
    return root ? root.scrollWidth - root.clientWidth : -1
  })
  expect(wide).toBe(0)
  await context.close()
})

test.describe('with the pilot off', () => {
  for (const [name, app, prefer] of [
    ['a build without the flag', OFF, true],
    ['a person who has not turned it on', ON, false],
  ] as const) {
    test(`${name}: today’s Studio, no Build lens, no loop`, async ({ context }) => {
      const asked: string[] = []
      context.on('request', (request) => asked.push(request.url()))
      const page = await signedIn(context, app, undefined, prefer)
      await page.goto(loopAt(app))
      await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
      await expect(page.getByRole('tab', { name: 'Build' })).toHaveCount(0)
      await expect(page.locator('.vt-root')).toHaveCount(0)
      await expect(page.locator('#lens-stage')).not.toHaveAttribute('aria-labelledby', 'lens-build')
      expect(asked.filter((url) => url.includes('/explore/sessions/'))).toEqual([])
      // Nothing of the loop is fetched or marked, for the person who has not turned it on as for the build without it.
      expect(asked.filter((url) => url.includes('next/studio'))).toEqual([])
      await expect(page.locator('html')).not.toHaveAttribute('data-next-studio')
    })
  }
})
