// A whole talk without anybody at the microphone: what the person says is put in as words, Sophia's voice is a tone, and everything else is
// the real page on a server that runs already (LIMIT=1 OPENAI_API_KEY=... node server.mjs). It prints what she was told and what is there to press.
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const HOME = 'http://localhost:4762/'
const BUSY =
  /writing|thinking|looking|searching|reading|planning|putting|changing|getting|finding|making sure|waiting for Google/u
const short = (text, most) => text.replaceAll(/\s+/gu, ' ').slice(0, most)

/** What came back for one question to the server, in a line. */
function inShort(what, body) {
  if (what !== 'decide' && what !== 'plan') return short(body, 500)
  try {
    const is = JSON.parse(body.trim().split('\n').at(-1))
    if (what === 'decide') return `${is.action} ${is.sure.toFixed(2)} ${is.thing ?? ''} answer ${String(is.answer)}`
    const blocks = is.blocks.map((b) => `${String(b.from)} to ${String(b.from + b.len)} ${b.name} (${b.state})`)
    return `${is.title}: ${blocks.join('; ')}${is.but ? ` | but: ${is.but}` : ''}`
  } catch {
    return short(body, 300)
  }
}
const ASKED = [
  'week',
  'brief',
  'spots',
  'found',
  'plan',
  'trip',
  'ways',
  'retrip',
  'moves',
  'replan',
  'decide',
  'route',
  'stops',
  'options',
  'way',
  'changes',
  'promised',
  'look',
  'weather',
]

/** In the page: what stands on the day that was planned last and in the week, each with its hour, whether that is open or lies below. */
function standing() {
  const textOf = (el, name) => el.querySelector(name)?.textContent.trim() ?? ''
  const days = [...document.querySelectorAll('.live-trip')]
  const day = [...(days.at(-1)?.querySelectorAll('.live-trip-steps li[data-b]') ?? [])].map((el) => {
    const when = el.querySelector('.live-trip-when')
    return `${when.firstChild.textContent} ${textOf(el, 'b')} (${textOf(when, 'small')})`
  })
  const week = [...document.querySelectorAll('.live-week .self-block')].flatMap((el) => {
    const legs = [...el.querySelectorAll('.live-leg')].map(({ title }) => title)
    return legs.length > 0 ? legs : [`${textOf(el, 'strong')} ${textOf(el, '.self-when')}`]
  })
  return { day, week }
}

/**
 * Holds a talk, with some of what would be looked up `given`. Each turn is `{ her, says, soon, waits, pause, presses, so }`: what Sophia says before it, the words (none where only she
 * speaks), after how long it goes on without waiting for the work behind it, how long at most that may take, how long nobody says anything then,
 * which buttons are pressed then, and what has to be so afterwards, each by its name and told from what is seen then. Gives back how much of that wasn't.
 */
export async function talks(turns, { before = async () => {}, pictures = null, given = {} } = {}) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: process.env.TZ })
  const began = Date.now()
  const tells = (...what) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...what)
  page.on('pageerror', (error) => tells('ERROR', String(error).slice(0, 300)))
  await page.addInitScript({ path: join(import.meta.dirname, 'voice.js') })
  await page.route('**/live/*', async (route) => {
    const what = route.request().url().split('/').pop()
    if (what === 'voice') return route.fulfill({ json: { sdp: 'v=0', call: 'c' } })
    if (what === 'goes') return route.fulfill({ json: { ok: true, known: true } })
    if (what === 'ended' || what === 'keep') return route.fulfill({ json: {} })
    if (what in given) {
      // Nothing is found on the web at once.
      await page.waitForTimeout(6000)
      return route.fulfill({ body: JSON.stringify(given[what]) }).catch(() => {})
    }
    if (!ASKED.includes(what)) return route.continue()
    const asked = Date.now()
    const response = await route.fetch({ timeout: 200_000 }).catch(() => null)
    if (!response) return route.abort().catch(() => {})
    const body = await response.text()
    console.log(`       [${what} ${((Date.now() - asked) / 1000).toFixed(1)} s] ${inShort(what, body)}`)
    return route.fulfill({ response, body }).catch(() => {})
  })
  await before(page)

  const rests = async (most) => {
    await page.waitForTimeout(2600)
    const until = Date.now() + most
    const isBusy = async () => BUSY.test(await page.locator('.self-her').first().innerText())
    while (Date.now() < until && (await isBusy())) await page.waitForTimeout(300)
    await page.waitForTimeout(900)
  }
  let wrong = 0
  const checks = (so, seen) => {
    for (const [name, is] of Object.entries(so)) {
      const isSo = is(seen)
      if (!isSo) wrong += 1
      console.log(`       ${isSo ? 'ok ' : 'NOT'}: ${name}`)
    }
  }
  const looks = async (n) => {
    const sent = await page.evaluate(() => globalThis.V.sent.splice(0).map((e) => e.content ?? ''))
    for (const one of sent.filter(Boolean)) console.log('       told:', short(one, 300))
    const choices = await page.locator('.self-choices button').allInnerTexts()
    const cards = await page.locator('[data-shown] .live-plan-google, [data-shown] .live-plan-notes').allInnerTexts()
    console.log('       there:', JSON.stringify([choices, cards.map((one) => short(one, 500)).filter(Boolean)]))
    const options = await page.locator('[data-shown] .live-options-all > li[data-o]').allInnerTexts()
    for (const one of options) console.log('       next to each other:', short(one, 260))
    const isAtWork = await page.locator('[data-works]').count()
    // Which kind of thing is open: by the name its look has.
    const classes =
      (await page
        .locator('.self-thing[data-shown]')
        .first()
        .getAttribute('class')
        .catch(() => null)) ?? ''
    const open = classes.split(' ').findLast((one) => one.startsWith('live-')) ?? ''
    console.log('       open:', open)
    if (pictures) await page.screenshot({ path: join(pictures, `${n}.png`) })
    const { day, week } = await page.evaluate(standing)
    console.log('       the day:', day.join(' | '), '\n       the week:', week.join(' | '))
    return { told: sent.join('\n'), choices, cards: cards.join('\n'), options, open, isAtWork: isAtWork > 0, day, week }
  }
  try {
    await page.goto(HOME)
    await page.getByRole('button', { name: 'Talk', exact: true }).click()
    await page
      .locator('.self-her')
      .filter({ hasText: /listening/u })
      .first()
      .waitFor()
    await page.waitForTimeout(1000)
    // TURNS=8 holds only the first eight of them.
    const some = turns.slice(0, Number(process.env.TURNS ?? turns.length))
    for (const [i, { her = '', says = '', soon = 0, waits = 0, pause = 0, presses = [], so = {} }] of some.entries()) {
      if (her !== '') {
        tells('<<', her)
        await page.evaluate((words) => globalThis.V.says(words), her)
        await page.waitForTimeout(600)
      }
      if (says !== '') {
        tells('>>', says)
        await page.evaluate((words) => globalThis.V.hears(words, true), says)
      }
      if (soon > 0) await page.waitForTimeout(soon)
      else await rests(90_000)
      if (waits > 0) await rests(waits)
      if (pause > 0) await page.waitForTimeout(pause)
      let seen = await looks(`${String(i + 1)}`)
      for (const [k, name] of presses.entries()) {
        tells('press', name)
        const button = page.locator('[data-shown] .live-plan-google button, .self-choices button')
        await button.filter({ hasText: name }).first().click({ timeout: 5000 })
        await rests(20_000)
        seen = await looks(`${String(i + 1)}-${String(k + 1)}`)
      }
      checks(so, seen)
    }
  } finally {
    await browser.close()
  }
  return wrong
}
