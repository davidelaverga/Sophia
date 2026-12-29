// What Sophia changes she changes in its place (docs/plans/talk-on-home.md), and what she draws is there to be used only once it is there (docs/plans/one-table.md):
// a line of a list that stays is the same one, and a drawing is seen shape by shape. With the real Sophia it takes a key; here only what is on the page is tried.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, signedIn } from './support.ts'

test.setTimeout(60_000)
/** The parts of the page themselves, from the server that builds it. */
async function parts(context: BrowserContext, code: string): Promise<Page> {
  const page = await signedIn(context, ON)
  const empty = `${ON}/changes-in-place`
  await page.route(empty, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><main style="width:760px"></main>' }),
  )
  await page.goto(empty)
  // The root of the fixture page's server is its own folder: whatever is beside that is asked for as the page itself does.
  const app = await (await page.request.get(`${ON}/app.html`)).text()
  const studio = /\/@fs\/[^"]*?\/(?=src\/)/u.exec(app)?.[0] ?? '/'
  await page.addScriptTag({ type: 'module', content: code.replace('STUDIO/', studio) })
  await expect(page.locator('body[data-ready]')).toHaveCount(1)
  return page
}
const LIST = `
import { Checklist } from 'STUDIO/src/next/self/things/list.ts'
const space = { busy: () => false, kept() {}, sized() {}, changed() {}, part() {}, cant() {} }
const items = (...all) => all.map((t) => ({ t, done: false }))
const list = new Checklist(space, { id: 'l', name: 'A list', file: 'l.txt', items: null, what: 'The list' })
document.querySelector('main').append(list.el)
Object.assign(window, { list, items, places: [] })
setInterval(() => window.places.push(list.herAt), 30)
document.body.dataset.ready = ''`
const lines = (page: Page) => page.locator('.self-list li').allTextContents()
const sets = (page: Page, all: readonly string[]) =>
  page.evaluate(`list.sets(items(...${JSON.stringify(all)}), 'For the beach', 'Changed')`)
const BEACH = ['Two beach towels', 'Sun hats', 'Water and snacks']

test('a list is written into the sheet that was there for it, and changed line by line', async ({ context }) => {
  const page = await parts(context, LIST)
  await page.locator('.self-list').evaluate((one) => one.setAttribute('data-was', ''))
  await expect(page.locator('.self-list li')).toHaveCount(0)
  await sets(page, BEACH)
  expect(await lines(page)).toEqual(BEACH)
  // One goes, one comes, one is said another way: whatever stays is the very same line.
  await page
    .locator('.self-list li')
    .nth(1)
    .evaluate((one) => one.setAttribute('data-was', ''))
  await sets(page, ['Sun hats', 'Water, snacks and fruit', 'His red kite'])
  expect(await lines(page)).toEqual(['Sun hats', 'Water, snacks and fruit', 'His red kite'])
  await expect(page.locator('.self-list li').first()).toHaveAttribute('data-was')
  await expect(page.locator('.self-list')).toHaveAttribute('data-was')
  // She was at it meanwhile, and isn't any more.
  expect(await page.evaluate('places.filter(Boolean).length')).toBeGreaterThan(20)
  await expect.poll(() => page.evaluate('places.at(-1)')).toBeNull()
})

test('a second change while the first goes on ends as it was asked last, with no line twice', async ({ context }) => {
  const page = await parts(context, LIST)
  await sets(page, BEACH)
  const first = sets(page, ['Sun hats', 'His red kite'])
  await page.waitForTimeout(700)
  await sets(page, ['Sun hats', 'His red kite', 'A book'])
  await first
  await page.waitForTimeout(600)
  expect(await lines(page)).toEqual(['Sun hats', 'His red kite', 'A book'])
})

const EASEL = `
import { Easel } from '/live-easel.ts'
import '/live-board.css'
document.querySelector('main').innerHTML = '<div class="live-made"><div class="deep"><div class="pages" style="height:500px;overflow:auto"><div class="shown"><div class="openui-intelligent-col"><div class="openui-intelligent-col"><div role="heading">Try it</div><p>Change the wind.</p><div role="radiogroup"><button role="radio" aria-checked="true">Some</button></div></div></div></div></div></div></div>'
const host = document.querySelector('.deep')
const easel = new Easel(host)
const part = host.querySelector('.openui-intelligent-col .openui-intelligent-col')
const shape = (svg, name, x) => svg.insertAdjacentHTML('beforeend', '<rect data-name="' + name + '" x="' + x + '" y="40" width="80" height="60" fill="#c33"/>')
const drawn = (is) => ({ has: [], at: null, isWhole: false, isAwaited: false, before: 0, ...is })
Object.assign(window, { easel, part, shape, drawn })
easel.goes(drawn({ isAwaited: true }))
document.body.dataset.ready = ''`

test('what a drawing is used by comes once it is there, and she is where she draws', async ({ context }) => {
  const page = await parts(context, EASEL)
  await expect(page.getByRole('radio')).toBeHidden()
  await expect(page.getByText('Change the wind.')).toBeHidden()
  const run = (code: string) => page.evaluate(code)
  await run(`part.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 760 340" width="700"></svg>');
    easel.goes(drawn({ has: ['kite'] })); easel.code = 'scene = Svg([kite,sun],"0 0 760 340")'; shape(part.querySelector('svg'), 'kite', 300)`)
  await expect.poll(() => run('easel.herAt !== null')).toBe(true)
  await expect(page.getByRole('radio')).toBeHidden()
  await run(`shape(part.querySelector('svg'), 'sun', 600); easel.goes(drawn({ isWhole: true }))`)
  await expect(page.getByRole('radio')).toBeVisible()
  await expect(page.getByText('Change the wind.')).toBeVisible()
  // As she says «sun» she is by the sun.
  const by = `easel.canName().find(({ says }) => says === 'sun').at().x`
  const sun = `document.querySelector('[data-name="sun"]').getBoundingClientRect().x`
  expect(await run(`Math.abs(${by} - ${sun}) < 20`)).toBe(true)
})
