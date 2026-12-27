// What is asked of Home in writing, where nobody tells the talk what goes on (next/home/talk/does.ts): it is done on the board, by what the person
// would press, and nothing of it is sent. Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, listed, ON, signedIn } from './support.ts'
import { MORNING } from './self-support.ts'

test.use(MORNING)
test.setTimeout(60_000)

async function open(context: BrowserContext) {
  const page = await signedIn(context, ON)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ON}/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-11,knows`)
  await expect(home(page).locator('.hb-lead h2')).toBeVisible({ timeout: 20_000 })
  await expect(home(page).locator('[data-item^="task:"]').first()).toBeVisible({ timeout: 15_000 })
  return page
}
async function asks(page: Page, words: string) {
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
}
const says = (page: Page) => page.getByRole('region', { name: 'Talking with Sophia' }).getByRole('status')
const task = (page: Page, name: string) => home(page).locator('[data-item^="task:"]', { hasText: name })

test('a task is marked as done by its name, undone as it is asked, and nothing of that is sent', async ({
  context,
}) => {
  const page = await open(context)
  await asks(page, 'Mark the two contracts as done, please')
  const row = task(page, 'Send Ana the two contracts')
  await expect(row).toHaveAttribute('data-done', 'true', { timeout: 10_000 })
  await expect(says(page)).toContainText('marked it as done')
  await expect(home(page).locator('[data-front="today"]')).toBeVisible()
  await asks(page, 'Undo that')
  await expect(row).not.toHaveAttribute('data-done', 'true', { timeout: 10_000 })
  await expect(says(page)).toContainText('put it back on your list')
  // One goes on writing.
  await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toBeFocused()
  const { sent, requests } = await listed(page)
  expect(sent).toEqual([])
  expect(requests.filter(({ url, method }) => method === 'POST' && url.endsWith('/done'))).toEqual([])
})

test('a project is opened by its name, and with none she asks which', async ({ context }) => {
  const page = await open(context)
  await asks(page, 'Open a project')
  await expect(says(page)).toContainText('asks which one', { timeout: 10_000 })
  await expect(home(page).locator('[data-front="projects"]')).toBeVisible()
  await asks(page, 'the onboarding one')
  await expect(page).toHaveURL(/\/p\//u, { timeout: 20_000 })
})

test('the day is shown a line at a time, and what is for her is sent to her', async ({ context }) => {
  const page = await open(context)
  await asks(page, 'What’s my schedule today?')
  await expect(home(page).locator('[data-item="meets:0"][data-spoken]')).toBeVisible({ timeout: 10_000 })
  await expect(home(page).locator('[data-item="meets:1"][data-spoken]')).toBeVisible({ timeout: 10_000 })
  expect((await listed(page)).sent).toEqual([])
  await asks(page, 'I want to write to my sister')
  await expect.poll(async () => (await listed(page)).sent.length).toBe(1)
  await expect(home(page).locator('[data-front]')).toHaveCount(0)
})

/** A browser that hears on the device: it hears `words` once it is started. Made up. */
const hearing = (words: string) => {
  class Hears extends EventTarget {
    start() {
      setTimeout(() => {
        const results = [Object.assign([{ transcript: words }], { isFinal: true })]
        this.dispatchEvent(Object.assign(new Event('result'), { results }))
        this.dispatchEvent(new Event('end'))
      }, 900)
    }
    stop() {
      this.dispatchEvent(new Event('end'))
    }
    abort() {
      this.stop()
    }
  }
  const has = { available: () => Promise.resolve('available'), install: () => Promise.resolve(true) }
  // The fixture page takes the browser's own away: this one stays.
  const stays = { value: Object.assign(Hears, has), writable: false, configurable: false }
  Object.defineProperty(window, 'SpeechRecognition', stays)
}

for (const [words, done] of [
  ['mark the two contracts as done', true],
  ['tell me something nice', false],
] as const)
  test(`said aloud and heard on the device, «${words}» is ${done ? 'done' : 'in the field, to be read'}`, async ({
    context,
  }) => {
    await context.addInitScript(hearing, words)
    const page = await open(context)
    await page.getByRole('button', { name: 'Write to Sophia' }).click()
    await page.getByRole('button', { name: 'Speak instead' }).click()
    await expect(says(page)).toContainText('is listening')
    if (done)
      await expect(task(page, 'Send Ana the two contracts')).toHaveAttribute('data-done', 'true', { timeout: 10_000 })
    await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toHaveValue(done ? '' : words)
    expect((await listed(page)).sent).toEqual([])
  })
