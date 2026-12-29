// Sophia is one in all of the app, and one thing has one look (docs/plans/one-sophia.md). Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const at = (path: string) =>
  `${ON}${path}?work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=here,self,self=table,map=at-11`
const PLACES = [
  ['on Home', '/', '.hb-her .her-orb'],
  ['in the person’s own space', '/personal', '.self-orb'],
  ['in the meeting', `/p/${PROJECT}/studio`, '.room-stage > .light .her-orb'],
  ['beside a section’s name', `/p/${PROJECT}/work`, ':is(.ws-lamp, .map-lamp) .her-orb'],
] as const

async function opened(context: BrowserContext, path: string): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.evaluate(() => localStorage.setItem('sophia.theme', 'light'))
  await page.goto(at(path))
  return page
}
/** How much colour there is at her heart, 0…1. */
async function colourAt(page: Page, sel: string): Promise<number> {
  const box = await page.locator(sel).last().boundingBox()
  if (!box) return -1
  const side = Math.max(4, box.width * 0.16)
  const clip = { x: box.x + box.width / 2 - side / 2, y: box.y + box.height / 2 - side / 2, width: side, height: side }
  const picture = Buffer.from(await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async (of) => {
    const image = new Image()
    image.src = `data:image/png;base64,${of}`
    await image.decode()
    const canvas = document.createElement('canvas')
    const pen = canvas.getContext('2d')
    if (!pen) return -1
    canvas.width = canvas.height = 1
    pen.drawImage(image, 0, 0, 1, 1)
    const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data
    return (Math.max(r, g, b) - Math.min(r, g, b)) / 255
  }, picture)
}

for (const [where, path, her] of PLACES)
  test(`with no connection she loses her colour ${where}, and has it again`, async ({ context }) => {
    const page = await opened(context, path)
    await expect(page.locator(her).last()).toBeVisible()
    await expect.poll(() => colourAt(page, her), { timeout: 12_000 }).toBeGreaterThan(0.2)
    await context.setOffline(true)
    await expect.poll(() => colourAt(page, her), { timeout: 12_000 }).toBeLessThan(0.12)
    await context.setOffline(false)
    await expect.poll(() => colourAt(page, her), { timeout: 12_000 }).toBeGreaterThan(0.2)
  })

/** What a press looks like, all told. */
const look = (page: Page) =>
  page
    .getByRole('button', { name: 'Send it by itself' })
    .first()
    .evaluate((el) => {
      const is = getComputedStyle(el)
      const line = /, 0\)$|^rgba\(0, 0, 0, 0\)$/u.test(is.borderTopColor) || is.borderTopWidth === '0px'
      // One whose words go on two lines is higher, and as round as it is high.
      const height = parseFloat(is.height)
      const round = parseFloat(is.borderTopLeftRadius) >= 22
      return [height >= 46, round, is.fontSize, is.fontWeight, line].join(' ')
    })

test('an answer is the same press on Home, on its task and on the map', async ({ context }) => {
  const looks: string[] = []
  const page = await opened(context, '/')
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  looks.push(await look(page))
  await page.goto(at(`/p/${PROJECT}/work`))
  await page.getByRole('button', { name: /^Task: Hand the checklist/ }).click()
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  looks.push(await look(page))
  await page.goto(at(`/p/${PROJECT}/map`))
  await page
    .getByRole('button', { name: /Keep teams through/ })
    .first()
    .click()
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  looks.push(await look(page))
  expect(new Set(looks), looks.join(' | ')).toHaveProperty('size', 1)
})

test('a pill is filled under the pointer outside the person’s own space too', async ({ context }) => {
  const page = await opened(context, `/p/${PROJECT}/work`)
  await page.getByRole('button', { name: /^Task: Hand the checklist/ }).click()
  const pill = page.getByRole('button', { name: 'Send it by itself' })
  await pill.hover()
  await expect(pill).toHaveAttribute('data-dropping', '')
  await page.mouse.move(4, 4)
  await expect(pill).not.toHaveAttribute('data-dropping')
})
