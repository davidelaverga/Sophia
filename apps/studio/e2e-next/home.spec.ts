// The Violet pilot's Home in the signed-in app (VP-06), on the fixture API: simulated, fictional people, a synthetic
// sign-in. Not part of the repository's required browser check (it lives beside it, not in e2e/).
import { expect, test, type Page } from '@playwright/test'
import { home, listed, ON, OFF, openHome, PROJECT, sealed, signedIn } from './support.ts'

let left: string[] = []
test.beforeEach(async ({ context }) => {
  left = await sealed(context)
})
test.afterEach(() => {
  expect(left).toEqual([])
})

const cards = (page: Page) => home(page).locator('.vs-card')
const field = (page: Page) => page.getByRole('textbox', { name: 'Message Sophia' })

async function open(context: Parameters<typeof signedIn>[0], fx = '', extra = '') {
  const page = await signedIn(context, ON)
  await openHome(page, ON, fx, extra)
  await expect(home(page)).toBeVisible()
  return page
}

test.describe('cards from the needs', () => {
  test('match the needs one to one, each with a scope line, one leading', async ({ context }) => {
    const page = await open(context)
    await expect(cards(page)).toHaveCount(5)
    await expect(home(page).locator('.vs-scope')).toHaveCount(5)
    await expect(home(page).locator('.vs-card[data-lead="true"]')).toHaveCount(1)
    for (const title of ['Ship the retry', 'Claude Code asks', 'Marco Pereira', 'door plan', 'launch date'])
      await expect(cards(page).filter({ hasText: title })).toHaveCount(1)
    expect((await listed(page)).reads.length).toBeGreaterThan(0)
    // The reply is Sophia's, private to the person; the rest name their project.
    await expect(cards(page).filter({ hasText: 'launch date' }).locator('.vs-scope')).toHaveText(/private to you/)
    await expect(cards(page).filter({ hasText: 'Ship the retry' }).locator('.vs-scope')).toContainText(
      'Fixture project',
    )
  })

  const KINDS: [string, string, RegExp][] = [
    ['decision', 'Ship the retry', new RegExp(`/p/${PROJECT}/work`)],
    ['permission', 'Claude Code asks', new RegExp(`/p/${PROJECT}/work`)],
    ['guest', 'Marco Pereira', new RegExp(`/p/${PROJECT}/studio`)],
    ['mention', 'door plan', new RegExp(`/p/${PROJECT}`)],
    ['reply', 'launch date', /\/personal/],
  ]
  for (const [kind, title, where] of KINDS) {
    test(`a press on a ${kind} lands where api/needs.ts says`, async ({ context }) => {
      const page = await open(context)
      const card = cards(page).filter({ hasText: title })
      const press =
        kind === 'reply'
          ? 'Read'
          : kind === 'guest'
            ? 'Open Fixture project'
            : kind === 'permission'
              ? 'Open in Tasks'
              : kind === 'mention'
                ? 'Read'
                : 'Decide'
      // A card shows only its primary press (a reply's Mark seen, a guest's Let in): the press that opens the record
      // is in its larger view.
      const pressed =
        kind === 'reply' || kind === 'guest'
          ? (await card.getByRole('button', { name: 'Open' }).click(), page.getByRole('dialog'))
          : card
      await pressed.getByRole('button', { name: press, exact: true }).click()
      await expect(page).toHaveURL(where)
      await expect(home(page)).toHaveCount(0)
    })
  }

  test('Mark seen removes a reply, once, and reads nothing else', async ({ context }) => {
    const page = await open(context)
    await cards(page).filter({ hasText: 'launch date' }).getByRole('button', { name: 'Mark seen' }).click()
    await expect(cards(page).filter({ hasText: 'launch date' })).toHaveCount(0)
    await expect(cards(page)).toHaveCount(4)
    expect((await listed(page)).seen).toEqual(['reply:t9'])
  })
})

test('Let in answers the door from the card: the guest is let in, the card goes, and Home stays', async ({
  context,
}) => {
  const page = await open(context)
  const card = cards(page).filter({ hasText: 'Marco Pereira' })
  await card.getByRole('button', { name: 'Let in', exact: true }).click()
  await expect(card).toHaveCount(0)
  await expect(cards(page)).toHaveCount(4)
  await expect(home(page)).toHaveCount(1)
  const answers = (await listed(page)).requests.filter((r) => r.method === 'POST' && r.url.endsWith('/decision'))
  expect(answers.map((r) => r.body)).toEqual(['{"decision":"admit"}'])
})

test('a refused Let in says so on the card, which stays with its press', async ({ context }) => {
  const page = await open(context, 'door=refuse')
  const card = cards(page).filter({ hasText: 'Marco Pereira' })
  await card.getByRole('button', { name: 'Let in', exact: true }).click()
  await expect(card.locator('.vs-result')).toHaveText('That was refused, so nothing changed.')
  await expect(cards(page)).toHaveCount(5)
})

test('a permission’s larger view names its task and what was asked, and its press says where it goes', async ({
  context,
}) => {
  const page = await open(context)
  await cards(page).filter({ hasText: 'Claude Code asks' }).getByRole('button', { name: 'Open' }).click()
  const view = page.getByRole('dialog')
  await expect(view.locator('[data-permission]')).toContainText('Implement the PDF retry')
  await expect(view.locator('[data-permission]')).toContainText('Run a shell command')
  await expect(view.getByRole('button', { name: 'Open in Tasks', exact: true })).toBeVisible()
})

test('Alt and an arrow carry the card that has the focus to the next place, and say where it stands', async ({
  context,
}) => {
  const page = await open(context)
  const order = () => page.locator('.vs-slot').evaluateAll((slots) => slots.map((s) => s.getAttribute('data-slot')))
  const before = await order()
  await page.locator('.vs-slot [data-opener]').first().focus()
  await page.keyboard.press('Alt+ArrowRight')
  const after = await order()
  expect(after.slice(0, 2)).toEqual([before[1], before[0]])
  await expect(page.locator('[data-moved]')).toHaveText(`Moved to place 2 of ${String(before.length)}.`)
  await expect(page.locator('.vs-slot [data-opener]').nth(1)).toBeFocused()
})

test.describe('waiting and refusing', () => {
  test('a slow read says so after six seconds and can be left', async ({ context }) => {
    const page = await open(context, 'slow')
    await expect(home(page).getByText('Reading what waits on you')).toBeVisible()
    await expect(home(page).locator('[data-slow]')).toHaveCount(0)
    await expect(home(page).locator('[data-slow]')).toBeVisible({ timeout: 9000 })
    await home(page).getByRole('button', { name: 'Stop waiting' }).click()
    await expect(home(page).locator('[data-notice="stopped"]')).toBeVisible()
    await expect(home(page).getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  for (const status of ['403', '401']) {
    test(`a ${status} shows the closed door, not an empty Home`, async ({ context }) => {
      const page = await open(context, `refuse${status}`)
      await expect(home(page).locator('[data-notice="closed-door"]')).toBeVisible()
      await expect(home(page).getByRole('button', { name: 'Sign in again' })).toBeVisible()
      await expect(cards(page)).toHaveCount(0)
      await expect(home(page)).not.toContainText('Nothing waits on you')
    })
  }
})

test.describe('the flag', () => {
  test('?next=off shows today’s Home, and no pilot module is asked for', async ({ context }) => {
    const page = await signedIn(context, ON)
    const asked: string[] = []
    page.on('request', (r) => asked.push(r.url()))
    await openHome(page, ON, '', '&next=off')
    await expect(page.locator('[data-place-view="home"]')).toBeVisible()
    await expect(page.locator('[data-next]')).toHaveCount(0)
    expect(asked.filter((u) => /\/src\/next\//.test(u))).toEqual([])
  })

  test('without the person’s choice today’s Home shows; `?next=on` keeps it for the next page', async ({ context }) => {
    const page = await signedIn(context, ON, undefined, false)
    await openHome(page)
    await expect(page.locator('[data-place-view="home"]')).toBeVisible()
    await expect(page.locator('[data-next]')).toHaveCount(0)
    await openHome(page, ON, '', '&next=on')
    await expect(home(page)).toBeVisible()
    await page.goto(`${ON}/?work=lost`)
    await expect(home(page)).toBeVisible()
  })

  test('with the build flag unset no request for a pilot chunk is made, whatever the person chose', async ({
    context,
  }) => {
    const page = await signedIn(context, OFF)
    const asked: string[] = []
    page.on('request', (r) => asked.push(r.url()))
    await openHome(page, OFF, '', '&next=on')
    await expect(page.locator('[data-place-view="home"]')).toBeVisible()
    await expect(page.locator('[data-next]')).toHaveCount(0)
    expect(asked.filter((u) => /\/src\/next\/|NextHome/.test(u))).toEqual([])
    expect(await page.evaluate(() => localStorage.getItem('sophia.next'))).toBe('on')
  })

  test('the control: with the build flag set the same page does ask for the pilot module', async ({ context }) => {
    const page = await signedIn(context, ON)
    const wanted: string[] = []
    page.on('request', (r) => wanted.push(r.url()))
    await openHome(page)
    await expect(home(page)).toBeVisible()
    expect(wanted.filter((u) => /\/src\/next\/home\/NextHomeMount/.test(u)).length).toBeGreaterThan(0)
  })
})

const OK = 'Hello Sophia, a private note'

test.describe('the composer', () => {
  test('is a pill named Message Sophia, seen by the two of them only; Send waits for words; Enter sends, Shift+Enter adds a line', async ({
    context,
  }) => {
    const page = await open(context)
    const send = home(page).getByRole('button', { name: 'Send', exact: true })
    await expect(home(page).getByText('Only you and Sophia see this').last()).toBeVisible()
    await expect(send).toBeDisabled()
    await field(page).fill('   ')
    await expect(send).toBeDisabled()
    await field(page).fill('line one')
    await field(page).press('Shift+Enter')
    await field(page).type('line two')
    expect(await field(page).inputValue()).toBe('line one\nline two')
    expect((await listed(page)).sent).toEqual([])
    await field(page).press('Enter')
    await expect(home(page).getByText(/^Sent\./)).toBeVisible()
    expect((await listed(page)).sent).toHaveLength(1)
  })

  test('I-1: says "Sending…" within a second, then the result', async ({ context }) => {
    const page = await open(context, 'send=slow')
    await field(page).fill(OK)
    await field(page).press('Enter')
    await expect(home(page).getByText('Sending…')).toBeVisible({ timeout: 1000 })
    await expect(home(page).getByText(/^Sent\./)).toBeVisible({ timeout: 6000 })
    await expect(field(page)).toHaveValue('')
  })
})

test.describe('the composer, when a send does not go', () => {
  test('I-1: a refusal says so and keeps the text', async ({ context }) => {
    const page = await open(context, 'send=refuse')
    await field(page).fill(OK)
    await field(page).press('Enter')
    await expect(home(page).getByText('Not sent. Your words are still here.')).toBeVisible()
    await expect(field(page)).toHaveValue(OK)
    expect((await listed(page)).delivered).toEqual([])
  })

  test('an unknown outcome offers Try again with the SAME key, and the message is delivered once', async ({
    context,
  }) => {
    const page = await open(context, 'send=lost')
    await field(page).fill(OK)
    await field(page).press('Enter')
    await expect(home(page).getByText(/may have been sent/)).toBeVisible()
    await expect(field(page)).toHaveValue(OK)
    const before = await listed(page)
    const keys = new Set(before.sent.map((s) => s.key))
    expect(before.sent.length).toBeGreaterThanOrEqual(2) // the first and the one automatic retry, as `once` does
    expect(keys.size).toBe(1)
    await page.evaluate(() => {
      const f: unknown = Reflect.get(window, 'nextFixture')
      if (f instanceof Object) Reflect.set(f, 'mode', 'ok')
    })
    await home(page).getByRole('button', { name: 'Try again' }).click()
    await expect(home(page).getByText(/^Sent\./)).toBeVisible()
    const after = await listed(page)
    expect(new Set(after.sent.map((s) => s.key))).toEqual(keys)
    expect(after.delivered).toEqual([...keys])
  })

  test('I-2 and I-5: goes to the private path only, with the words and nothing else', async ({ context }) => {
    const page = await open(context)
    await field(page).fill(OK)
    await field(page).press('Enter')
    await expect(home(page).getByText(/^Sent\./)).toBeVisible()
    const got = await listed(page)
    expect(got.sent.map((s) => s.path)).toEqual(['/api/v1/personal/turns'])
    expect(got.sent.map((s) => s.body)).toEqual([JSON.stringify({ text: OK })])
    expect(got.sent[0]?.epoch).toBe('1')
    expect(got.sent[0]?.key).toBeTruthy()
  })

  test('I-3: the draft survives a refresh, with its audience line', async ({ context }) => {
    const page = await open(context)
    await field(page).fill(OK)
    await page.reload()
    await expect(home(page)).toBeVisible()
    await expect(field(page)).toHaveValue(OK)
    await expect(home(page).getByText('Only you and Sophia see this').last()).toBeVisible()
    expect((await listed(page)).sent).toEqual([])
  })
})

test.describe('the room entrance', () => {
  test('names the leading card’s project and enters it without sending anything', async ({ context }) => {
    const page = await open(context)
    const enter = home(page).getByRole('button', { name: 'Enter the room · Fixture project' })
    await expect(enter).toBeVisible()
    await enter.click()
    await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}`))
    expect((await listed(page)).sent).toEqual([])
  })

  test('a short menu names the other projects, by the menu button pattern', async ({ context }) => {
    const page = await open(context, '', '&projects=two')
    const toggle = home(page).getByRole('button', { name: /Other rooms/ })
    await expect(toggle).toHaveAttribute('aria-haspopup', 'menu')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.press('ArrowDown')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const items = home(page).getByRole('menuitem')
    await expect(items).toHaveCount(1)
    await expect(items.first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(home(page).getByRole('menu')).toHaveCount(0)
    await expect(toggle).toBeFocused()
    await toggle.click()
    await home(page).getByRole('menuitem').first().click()
    await expect(page).toHaveURL(/\/p\/[0-9a-f-]{36}/)
    expect((await listed(page)).sent).toEqual([])
  })
})

test.describe('reach', () => {
  test('I-7: the keyboard reaches every control, each named, the composer last', async ({ context }) => {
    const page = await open(context, '', '&projects=two')
    await field(page).fill('x')
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    })
    const names: string[] = []
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab')
      const focus = await page.evaluate(() => {
        const el = document.activeElement
        if (!el || !el.closest('[data-next]')) return null
        const own = el instanceof HTMLTextAreaElement ? el.labels[0]?.textContent : null
        const label = el.getAttribute('aria-label') ?? own ?? el.textContent
        return `${el.tagName.toLowerCase()}:${label.trim()}`
      })
      if (focus) names.push(focus)
    }
    expect(names.every((n) => !n.endsWith(':'))).toBe(true)
    for (const want of [
      'List view',
      'Decide',
      'Mark seen',
      'Projects',
      'Personal',
      'Enter the room · Fixture project',
      'Message Sophia',
      'Send',
    ])
      expect(
        names.some((n) => n.includes(want)),
        `${want} in ${names.join(' | ')}`,
      ).toBe(true)
    // The composer follows the entrance, which follows the cards.
    expect(names.findIndex((n) => n.includes('Message Sophia'))).toBeGreaterThan(
      names.findIndex((n) => n.includes('Enter the room')),
    )
    expect(names.findIndex((n) => n.includes('Enter the room'))).toBeGreaterThan(
      names.findIndex((n) => n.includes('Decide')),
    )
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('I-8: every pill and round button is at least 40 px on a coarse pointer', async ({ context }) => {
    const page = await open(context, '', '&projects=two')
    await field(page).fill('x')
    const small = await page.evaluate(() => {
      const out: string[] = []
      for (const el of document.querySelectorAll('[data-next] button, [data-next] a')) {
        if (el.classList.contains('vh-toggle')) continue // out of sight until focused
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (r.width < 40 || r.height < 40)
          out.push(`${el.textContent.trim() || el.getAttribute('aria-label')}: ${r.width}x${r.height}`)
      }
      return out
    })
    expect(small).toEqual([])
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
  })

  test('the composer and the entrance stay inside the screen', async ({ context }) => {
    const page = await open(context)
    const box = await field(page).boundingBox()
    expect(box).not.toBeNull()
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
