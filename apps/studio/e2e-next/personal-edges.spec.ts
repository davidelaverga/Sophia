// What is out of the ordinary in the person's own space: windows of another shape, words of another length, and whatever is done in the middle of
// something else. Nothing lies on anything, nothing is out of reach, and there is always a way on.
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, send, SIZES, still } from './self-support.ts'

test.setTimeout(90_000)
const STORY = [
  'I want to write to my sister. We haven’t really talked since August.',
  'Nothing big. I cancelled on her twice, and then it felt too late to call.',
  'The way she laughs at her own jokes before she finishes them.',
]
async function told(page: Page) {
  for (const [i, words] of STORY.entries()) {
    await send(page, words)
    const answer = [/What happened/, /What do you miss/, /Shall I write it/][i] ?? /./
    await expect(now(page).last()).toHaveText(answer, { timeout: 12_000 })
    await expect(her(page)).not.toContainText('is answering', { timeout: 12_000 })
  }
}
async function asked(page: Page) {
  await told(page)
  await press(page, 'Yes, write it')
  await expect(page.getByRole('button', { name: 'Either is fine' })).toBeVisible({ timeout: 40_000 })
}
const wrong = (page: Page, name: string) =>
  page.evaluate((is) => {
    ;[...document.querySelectorAll<HTMLElement>('.tale button')].find((one) => one.textContent === is)?.click()
  }, name)
const home = (page: Page) => page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click()

const WINDOWS = [
  { width: 1280, height: 600 },
  { width: 1024, height: 560 },
  { width: 844, height: 390 },
  { width: 640, height: 400 },
  { width: 320, height: 568 },
  { width: 2560, height: 1440 },
]
for (const size of WINDOWS) {
  const name = `${String(size.width)} by ${String(size.height)}`
  test(`in a window of ${name}, a message that didn’t get there and what to do are seen`, async ({ context }) => {
    const page = await open(context, 'self,self=refuses', size)
    await still(page)
    await send(page, 'I should call Davide before the launch')
    await expect(page.getByRole('button', { name: 'Send it again' })).toBeInViewport()
    await still(page)
  })
  test(`in a window of ${name}, two ways to have a letter, and the letter, are seen`, async ({ context }) => {
    const page = await open(context, 'self=taste', size)
    await asked(page)
    await still(page)
    await press(page, 'The peach one')
    await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeInViewport({ timeout: 25_000 })
    await still(page)
  })
}

const WORDS = {
  'one word that never ends': 'a'.repeat(420),
  'many lines': Array.from({ length: 24 }, (_, i) => `Line ${String(i + 1)} of what I had to say`).join(' and '),
  'another script': 'أريد أن أكتب رسالة إلى أختي لأننا لم نتحدث منذ أغسطس، ولا أعرف كيف أبدأ',
  'only a picture': '💜',
}
for (const [what, words] of Object.entries(WORDS))
  for (const size of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ])
    test(`${what} is said with nothing out of its place, at ${String(size.width)}`, async ({ context }) => {
      const page = await open(context, 'self', size)
      await send(page, words)
      await expect(now(page).last()).toContainText(/Tell me more|What’s on your mind/, { timeout: 15_000 })
      await still(page)
    })

test('leaving as she asks which, and coming back, she still asks, and is answered', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await home(page)
  await page.locator('.hb-space').click({ position: { x: 20, y: 20 } })
  await expect(page.getByRole('button', { name: 'The peach one' })).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.self-sample')).toHaveCount(2)
  await still(page)
  await press(page, 'The peach one')
  await expect(page.locator('.self-letter:not(.self-sample)')).toHaveAttribute('data-paper', 'peach')
})

test('something else said as she asks which is heard, and nothing is left hanging', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await send(page, 'Plan the weekend')
  await expect(her(page)).toContainText('is planning', { timeout: 15_000 })
  await expect(page.locator('.self-sample')).toHaveCount(0)
  await expect(page.locator('.self-tab[data-of="letter"]')).toBeVisible()
})

test('with no connection as she asks which, it is said, and the question is there once back', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await wrong(page, 'Drop the connection')
  await expect(her(page)).toContainText('You’re offline')
  await still(page)
  await wrong(page, 'Bring the connection back')
  await press(page, 'The peach one')
  await expect(page.locator('.self-letter:not(.self-sample)')).toHaveAttribute('data-paper', 'peach')
})

test('Esc, as she asks which, doesn’t leave without an answer nor lose the letter', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await page.locator('#c-log').focus()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  // Where one is, is read from the address: what one leaves is still seen for a moment (app/one-take.ts).
  if (new URL(page.url()).pathname === '/') await page.locator('.hb-space').click({ position: { x: 20, y: 20 } })
  await expect(page.getByRole('button', { name: 'The peach one' })).toBeVisible()
})

test('Talk pressed as she writes doesn’t stop her, and what she asks then can be said', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await told(page)
  await press(page, 'Yes, write it')
  await expect(her(page)).toContainText('is writing the letter', { timeout: 15_000 })
  await press(page, 'Talk')
  await expect(her(page)).toContainText('is writing the letter')
  await still(page)
  await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeVisible({ timeout: 40_000 })
  await press(page, 'Hang up')
  await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeVisible()
})

test('a message sent as she writes is answered, and the letter isn’t lost', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await told(page)
  await press(page, 'Yes, write it')
  await expect(her(page)).toContainText('is writing the letter', { timeout: 15_000 })
  await send(page, 'By the way, thank you')
  await page.waitForTimeout(6000)
  await expect(page.locator('.self-letter')).toHaveCount(1)
  // Whatever goes on, there is a way to go on with it.
  const ways = page.getByRole('button', { name: /^(?:Keep it|Go on|Go on with it|Go on from there|Stop)$/ })
  await expect(ways.first()).toBeVisible({ timeout: 40_000 })
})

test('pressed twice, an answer is given once', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await page.getByRole('button', { name: 'The peach one' }).dblclick()
  await page.waitForTimeout(1500)
  await expect(page.locator('.self-said:has-text("The peach one")')).toHaveCount(1)
})

test('by the keyboard alone, one is chosen, and one goes on from where one was', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await page.getByRole('button', { name: 'The peach one' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.self-letter:not(.self-sample)')).toHaveAttribute('data-paper', 'peach')
  // The focus isn't lost with the button that had it.
  await expect.poll(() => page.evaluate(() => document.activeElement !== document.body)).toBe(true)
  // And the next that is asked is a few keys away, and not after the whole bar.
  await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeVisible({ timeout: 25_000 })
  let keys = 0
  while (keys < 3 && !(await page.evaluate(() => document.activeElement?.closest('.self-choices')))) {
    await page.keyboard.press('Tab')
    keys += 1
  }
  expect(keys).toBeLessThan(3)
  // Nothing that has the focus is behind the field, or anywhere it isn't seen.
  for (let i = 0; i < 26; i += 1) {
    await page.keyboard.press('Tab')
    const seen = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body || !el.closest('.self')) return true
      const { left, top, width, height } = el.getBoundingClientRect()
      const on = document.elementFromPoint(left + width / 2, top + Math.min(height / 2, 12))
      return on !== null && (el.contains(on) || on.contains(el))
        ? true
        : (el.getAttribute('aria-label') ?? el.textContent)
    })
    expect(seen).toBe(true)
  }
  // Typing goes to the field from wherever one is.
  await page.keyboard.type('Hi')
  await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toHaveValue('Hi')
})

/** One's notes, the list for the flat, and what she has had made for some months (self-many.ts). */
const ALL = 10
for (const size of SIZES)
  test(`more put away than there is room for: those seen are read, and the rest is one press away, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=many', size)
    const tabs = page.locator('.self-tab:not([hidden])')
    await still(page)
    for (const one of await tabs.all()) expect((await one.boundingBox())?.width).toBeGreaterThan(70)
    const seen = await tabs.count()
    const rest = page.getByRole('button', { name: `${String(ALL - seen)} more`, exact: true })
    await rest.click()
    await expect(tabs).toHaveCount(ALL)
    await still(page)
    // Esc, and all of it is back in its place; one of them, and it is open.
    await page.keyboard.press('Escape')
    await expect(tabs).toHaveCount(seen)
    await rest.click()
    await still(page)
    await page.locator('.self-tab', { hasText: 'Winter coat' }).click()
    await expect(page.locator('.self-thing[data-id="had-2"]')).toHaveAttribute('data-open', '')
    await still(page)
  })

for (const size of SIZES)
  test(`what is said of what is being written lies on nothing, at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, 'self=tonight', size)
    const field = page.getByRole('textbox', { name: 'Message Sophia' })
    await field.click()
    // What one could say is over what is put away, and the way to everything over that.
    await expect(page.locator('.self-hints button').first()).toBeVisible()
    await still(page)
    await field.fill('Something I began to write')
    await expect(page.locator('.c3-over')).toBeHidden()
    await field.blur()
    await expect(page.locator('.c3-over')).toHaveText('Draft kept on this device')
    await still(page)
  })

test('what she asks is answered in words, as by its button', async ({ context }) => {
  const page = await open(context, 'self=taste')
  await asked(page)
  await send(page, 'peach, please')
  await expect(page.locator('.self-letter:not(.self-sample)')).toHaveAttribute('data-paper', 'peach', {
    timeout: 15_000,
  })
  await expect(page.locator('.self-sample')).toHaveCount(0)
})

for (const size of SIZES)
  test(`what is put away comes up as it is spoken of, and is among those that are seen, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=many', size)
    const topOf = async (name: string) => (await page.locator('.self-tab', { hasText: name }).boundingBox())?.y ?? 0
    // «Last time you made a list for the flat»: that one is a little higher than the others.
    await expect.poll(async () => (await topOf('Your notes')) - (await topOf('For the flat'))).toBeGreaterThan(5)
    await expect(page.locator('.self-tab', { hasText: 'Winter coat' })).toBeHidden()
    await page.getByRole('textbox', { name: 'Message Sophia' }).fill('Which coat did I say I wanted?')
    await expect(page.locator('.self-tab', { hasText: 'Winter coat' })).toBeVisible()
    await expect.poll(async () => (await topOf('Your notes')) - (await topOf('Winter coat'))).toBeGreaterThan(5)
    await still(page)
    await page.locator('.self-tab', { hasText: 'Winter coat' }).click()
    await expect(page.locator('.self-thing[data-id="had-2"]')).toHaveAttribute('data-open', '')
  })

/** How many of her are seen, each time that changes, from a press on Home on. */
const hersHome = (page: Page, ms = 2500) =>
  page.evaluate(async (until) => {
    const all: number[] = []
    const began = performance.now()
    const places = [...document.querySelectorAll<HTMLElement>('.bar-places > *')]
    places.find((one) => one.innerText.includes('Home'))?.click()
    while (performance.now() - began < until) {
      // Under the one that stays, on its own ground, Home's isn't seen until it has her: from then on only what was said goes out over it.
      const from = document.querySelector('.self-stays:has(canvas.self-orb)') ?? document
      const seen = [...from.querySelectorAll('canvas.self-orb, .hb-her')].filter((el) =>
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      )
      if (all.at(-1) !== seen.length) all.push(seen.length)
      await new Promise((next) => {
        requestAnimationFrame(next)
      })
    }
    return all
  }, ms)

test('on the way Home she is there all along, and there is one of her', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await still(page)
  expect(await hersHome(page)).toEqual([1])
  // And what was said there isn't on the page any more, nor anything that stands for it.
  await expect(page.locator('.self-stays')).toHaveCount(0)
  await expect(page.locator('.hb-lead')).toBeVisible()
})

test('nothing of Personal stays over a place that isn’t Home', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await still(page)
  await page
    .locator('#root .bar-places')
    .getByRole('button', { name: /^Projects/ })
    .click()
  await expect(page.locator('.self-stays')).toHaveCount(0)
  await page.goBack()
  await still(page)
  // To Home, and before it is there to another.
  await home(page)
  await page.evaluate(() => {
    history.pushState(null, '', '/work')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.locator('.self-stays')).toHaveCount(0, { timeout: 1500 })
})

test('Home that takes its time finds her where she was: nothing is empty until then', async ({ context }) => {
  const page = await open(context, 'self=tonight')
  await still(page)
  await page.route('**/next/home/NextHome*', async (route) => {
    await new Promise((next) => {
      setTimeout(next, 2600)
    })
    await route.continue()
  })
  expect(await hersHome(page, 4200)).toEqual([1])
  await expect(page.locator('.hb-lead')).toBeVisible()
})
