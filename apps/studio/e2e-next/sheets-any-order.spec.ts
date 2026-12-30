// The look's sheets (next/room-look) come with their own part of the app, and that part comes when it comes: before the others or after them. Two rules that weigh
// the same are settled by which came last, so the page would look one way or another by chance. Here they are put first, and then last: nothing may change.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const ASKS = '?work=lost&demo=1&clean=1&scene=1&people=5&fx=map,map=many,map=here,knows,self,self=table'
const DOOR = '.door'
const PAGES = [
  { name: 'the Studio by day, with someone at the door', path: `/p/${PROJECT}/studio`, shows: DOOR, light: 'light' },
  { name: 'the Studio by night, with someone at the door', path: `/p/${PROJECT}/studio`, shows: DOOR, light: 'dark' },
  { name: 'Tasks, with someone at the door', path: `/p/${PROJECT}/work`, shows: DOOR, light: 'light' },
  { name: 'Home', path: '/home', shows: '.vp-places', light: 'light' },
  { name: '@phone Home', path: '/home', shows: '.vp-places', light: 'light', width: 390 },
]

async function opened(context: BrowserContext, one: (typeof PAGES)[number]): Promise<Page> {
  const { path, shows, light, width = 1440 } = one
  const page = await signedIn(context, ON)
  // Not by the hour it is run at.
  await page.evaluate((chosen) => localStorage.setItem('sophia.theme', chosen), light)
  await page.setViewportSize({ width, height: 844 })
  await page.goto(`${ON}${path}${ASKS}`)
  await expect(page.locator(shows).first()).toBeVisible({ timeout: 20_000 })
  // What comes after the page is there has its sheets too.
  await page.waitForTimeout(1500)
  return page
}

/** Each thing whose colours, letters or room are others with the look's sheets last than with them first: and in what. */
const changed = (page: Page) =>
  page.evaluate(() => {
    /* oxlint-disable unicorn/consistent-function-scoping -- it runs in the page, where there is nothing of here */
    const sheets = [...document.querySelectorAll<HTMLStyleElement>('style[data-vite-dev-id]')]
    const isLook = (s: HTMLStyleElement) =>
      /\/next\/(room-look\/|theme\/(violet|board|panel|night)\.css)/.test(s.dataset['viteDevId'] ?? '')
    const base = sheets.filter((s) => s.dataset['viteDevId']?.endsWith('/app/theme.css'))
    const [look, rest] = [sheets.filter(isLook), sheets.filter((s) => !isLook(s) && !base.includes(s))]
    if (look.length < 10 || rest.length < 10) throw new Error('The sheets are not where this looks for them')
    // Everything is still, so what goes on by itself isn't taken for a change.
    const still = document.createElement('style')
    still.textContent = '*, *::before, *::after { animation: none !important; transition: none !important }'
    const LOOKS = ['color', 'background-color', 'border-top-color', 'box-shadow', 'text-shadow', 'opacity', 'font-size']
    const ROOM = ['font-weight', 'column-gap', 'padding-left', 'padding-top', 'border-top-left-radius', 'display']
    const things = [...document.querySelectorAll('body *')].filter((e) => !e.closest('canvas, [data-fixture]'))
    const seen = (order: HTMLStyleElement[]) => {
      document.head.append(...order, still)
      return things.map((e) => {
        const s = getComputedStyle(e)
        return [...LOOKS, ...ROOM].map((k) => `${k}: ${s.getPropertyValue(k)}`)
      })
    }
    const [first, last] = [seen([...base, ...look, ...rest]), seen([...base, ...rest, ...look])]
    // A line of no width has a colour too, and nobody sees it.
    const hasLine = (e: Element) => parseFloat(getComputedStyle(e).borderTopWidth) > 0
    return things.flatMap((e, i) => {
      const was = first[i] ?? []
      const is = (last[i] ?? []).filter((v, k) => v !== was[k] && (!v.startsWith('border-top-color') || hasLine(e)))
      return is.length ? [`${e.tagName}.${e.getAttribute('class') ?? ''} ${is.join('; ')}`] : []
    })
  })

for (const one of PAGES)
  test(`${one.name} looks the same whichever sheets come last`, async ({ context }) => {
    expect(await changed(await opened(context, one))).toEqual([])
  })
