// Talking with Sophia by voice, with nothing made (docs/plans/talking-alone.md): the page's side of it, over a service that is made up (fixtures/talk-service.ts).
// What she hears is said by the test, and all that the page tells the service is read back.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, ON, signedIn } from './support.ts'
import { FX, her, MORNING, now, press, send, SIZES } from './self-support.ts'

test.use(MORNING)
test.setTimeout(90_000)

interface Service {
  told: string[]
  /** Why there will be no talk. */
  cannot: string | null
  hearsYou: (text: string) => void
  weak: (on: boolean) => void
  left: (minutes: number) => void
  over: (why: string) => void
}
declare global {
  interface Window {
    talkService: Service
  }
}
const hears = (page: Page, text: string) => page.evaluate((is) => window.talkService.hearsYou(is), text)
const over = (page: Page, why: string) => page.evaluate((is) => window.talkService.over(is), why)
const told = (page: Page) => page.evaluate(() => [...window.talkService.told])
const cannot = (page: Page, why: string | null) =>
  page.evaluate((is) => {
    window.talkService.cannot = is
  }, why)
const said = (page: Page) => now(page).last()

async function personal(context: BrowserContext, size = SIZES[0] as { width: number; height: number }) {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/personal${FX},self=talk`)
  await expect(page.getByRole('button', { name: 'Talk', exact: true })).toBeVisible({ timeout: 20_000 })
  return page
}
async function atHome(context: BrowserContext, size = { width: 1280, height: 800 }) {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-11,knows,self=talk`)
  await expect(home(page).locator('.hb-lead h2')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: /^(?:Talk or w|W)rite to Sophia$/ }).click()
  return page
}
const talk = (page: Page) => page.getByRole('region', { name: 'Talking with Sophia' })
const says = (page: Page) => talk(page).getByRole('status')
const TASK = 'Send Ana the two contracts'
const ring = (page: Page) => home(page).getByRole('button', { name: `Mark “${TASK}” as done` })
const greeted = (page: Page) => expect.poll(() => told(page)).toEqual([])

test('she is heard and hears, is cut in on, and what was heard wrong is put right', async ({ context }) => {
  const page = await personal(context)
  await press(page, 'Talk')
  await expect(her(page)).toContainText('is speaking')
  await expect(said(page)).toHaveText(/What’s on your mind/)
  await expect(her(page)).toContainText('is listening')
  await hears(page, 'I had a long day with my sitter')
  await expect(her(page)).toContainText('is speaking', { timeout: 8000 })
  await press(page, 'Cut in')
  await expect.poll(() => told(page)).toEqual(['cut'])
  await expect(said(page)).toHaveText(/…$/)
  await now(page).getByText('sitter', { exact: true }).click()
  await expect(her(page)).toContainText('is waiting')
  await page.keyboard.type('sister')
  await page.keyboard.press('Enter')
  await expect.poll(() => told(page)).toContain('right: I had a long day with my sister')
  await press(page, 'Hang up')
  await expect(her(page)).toContainText('Your microphone is off.')
})

test('what is written in the middle of it is said to her there, and all of it is seen once', async ({ context }) => {
  const page = await personal(context)
  await press(page, 'Talk')
  await expect(said(page)).toHaveText(/What’s on your mind/)
  await expect(her(page)).toContainText('is listening')
  await send(page, 'I would rather write this part')
  await expect.poll(() => told(page)).toEqual(['wrote: I would rather write this part'])
  await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toHaveValue('')
  await expect(her(page)).toContainText('is listening', { timeout: 15_000 })
  await press(page, 'Hang up')
  // After it all that is written is sent again; and what was said aloud, which is served by now, isn't there twice.
  await send(page, 'And this is after the talk')
  await expect(her(page)).toContainText('is thinking', { timeout: 8000 })
  await page.getByRole('button', { name: 'Everything we’ve said' }).click()
  const all = page.locator('.self-said[data-kind="said"]')
  await expect(all.filter({ hasText: 'And this is after the talk' })).toHaveCount(1)
  // The other is hers, who says it again.
  await expect(all.filter({ hasText: 'I would rather write this part' })).toHaveCount(2)
  await expect(all.filter({ hasText: 'Hi Mara.' })).toHaveCount(1)
})

test('from Home, what is asked aloud is done there, and she says it once it is so', async ({ context }) => {
  const page = await atHome(context)
  await press(page, 'Talk')
  await expect(talk(page)).toContainText('What’s on your mind')
  await expect(says(page)).toContainText('is listening')
  await hears(page, 'Mark the two contracts as done')
  await expect(ring(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  await expect.poll(() => told(page)).toEqual([`did: “${TASK}” is marked as done, and they can still undo it.`])
  await expect(talk(page)).toContainText('is marked as done', { timeout: 10_000 })
  // It goes on where one goes, and nothing is cut.
  await page.locator('#root .bar-places').getByText('Personal', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Hang up' })).toBeVisible({ timeout: 15_000 })
  expect(await told(page)).not.toContain('ended')
})

test('with a voice there, and no talk, what is written on Home is done as ever', async ({ context }) => {
  const page = await atHome(context)
  await send(page, 'Mark the two contracts as done')
  await expect(ring(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  await greeted(page)
})

test('into a project it doesn’t go: it ends, and it is said where one can talk to her', async ({ context }) => {
  const page = await atHome(context)
  await press(page, 'Talk')
  await expect(says(page)).toContainText('is listening', { timeout: 10_000 })
  await hears(page, 'Open the onboarding pilot')
  await expect(page).toHaveURL(/\/p\//, { timeout: 15_000 })
  await expect(page.getByText('The talk ended as you came in')).toBeVisible({ timeout: 25_000 })
  expect(await told(page)).toContain('ended')
  await expect(page.getByRole('button', { name: 'Hang up' })).toHaveCount(0)
})

const CANNOT = [
  ['blocked', 'Your browser is blocking the microphone'],
  ['noMic', 'can’t hear you'],
  ['elsewhere', 'is talking with you in another window'],
  ['limit', 'You’ve used up your time to talk'],
  ['unavailable', 'can’t talk just now'],
] as const
const OVER = [
  ['lost', 'was cut off'],
  ['silence', 'stopped listening'],
  ['limit', 'You’ve used up your time to talk'],
] as const
/** What is said of her, and what can be pressed: none of it is out of the window, nor under something else. */
const amiss = (page: Page, parts: string) =>
  page.evaluate((all) => {
    const seen = [...document.querySelectorAll(all)].filter((el) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    )
    return seen.flatMap((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      const isOut = left < -1 || right > innerWidth + 1 || top < 0 || bottom > innerHeight + 1
      const at = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
      return isOut || (at && !el.contains(at) && !at.contains(el)) ? [el.textContent.trim().slice(0, 60)] : []
    })
  }, parts)
const PERSONAL = '.self-line, .self-short, .self-acts button, .self-foot button'
const HOME = '.ht-says, .ht-acts button, .ht-row button, .ht-field button'

for (const size of [SIZES[0], SIZES[3]])
  test(`every way it can fail says what and the way on, at ${String(size.width)}`, async ({ context }) => {
    for (const [open, name, parts] of [
      [personal, her, PERSONAL],
      [atHome, says, HOME],
    ] as const) {
      const page = await open(context, size)
      for (const [why, words] of CANNOT) {
        await cannot(page, why)
        await press(page, 'Talk')
        await expect(name(page)).toContainText(words)
        await expect(page.getByRole('button', { name: 'Write instead' })).toBeVisible()
        await page.waitForTimeout(700)
        expect(await amiss(page, parts), `${why}, there is no talk`).toEqual([])
      }
      await cannot(page, null)
      for (const [why, words] of OVER) {
        await press(page, 'Talk')
        await expect(name(page)).toContainText('is speaking', { timeout: 8000 })
        await over(page, why)
        await expect(name(page)).toContainText(words)
        await expect(page.getByRole('button', { name: 'Hang up' })).toHaveCount(0)
        await page.waitForTimeout(700)
        expect(await amiss(page, parts), `${why}, it is over`).toEqual([])
      }
      await page.close()
    }
  })

test('beside what is opened to be looked at is only what was said with it', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.setViewportSize(SIZES[0])
  await page.goto(`${ON}/personal${FX},self=tonight`)
  await expect(now(page).last()).toContainText('three things are left', { timeout: 20_000 })
  await page.locator('.self-tab[data-of="flat"]').click()
  await expect(page.locator('.self-list[data-open]')).toBeVisible()
  await expect(now(page)).toHaveCount(0)
  // What is said after that is seen beside it; and put away, what was said last is there again.
  await send(page, 'What else is there?')
  await expect(now(page).first()).toBeVisible()
  await page.keyboard.press('Escape')
})
