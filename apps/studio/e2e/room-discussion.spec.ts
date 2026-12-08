import { expect, test, type Page } from '@playwright/test'

// Write to the room, not only to Sophia (docs/plans/room-discussion.md): the chat's message bar writes to the project's
// discussion always, through the contributions API (A05), and to Sophia while the person holds her conversation. Every
// message here is synthetic.

const leave = (page: Page) => page.getByRole('button', { name: 'Leave the room' })
const chatToggle = (page: Page) => page.getByRole('button', { name: /^Chat/ }).first()
const bar = (page: Page) => page.locator('#converse-draft')
const target = (page: Page) => page.locator('.message-bar .bar-target')
const discussion = (page: Page) => page.getByRole('list', { name: 'Recent discussion' })
/** The room's message on its way, drawn at the discussion's end before the service answers (chat-pace.md). */
const pending = (page: Page) => page.getByRole('list', { name: 'Your message on its way' }).locator('.contribution')
/** Its reply lost: the row says so, with Try again, and holds its words. */
async function notConfirmed(page: Page, words: string) {
  await expect(pending(page)).toContainText(words)
  await expect(pending(page)).toContainText('Not confirmed.')
}
const view = (page: Page) =>
  page.evaluate(() => ({ asked: [...(window.fixture?.asked ?? [])], served: [...(window.fixture?.served ?? [])] }))
const toRoom = async (page: Page) => (await view(page)).served.filter((s) => s.startsWith('contribution:'))
const toSophia = async (page: Page) => (await view(page)).asked.filter((a) => a === 'chat')

async function enter(page: Page, query: string) {
  await page.goto(`/room.html?call=on&${query}`)
  await expect(leave(page)).toBeVisible()
  await chatToggle(page).click()
}

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.origin !== 'http://127.0.0.1:5199',
    (route) => route.abort(),
  )
})

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => [...(window.fixture?.unexpected ?? [])])).toEqual([])
})

test('discussion · out of Sophia’s conversation, the bar writes to the room, and the message shows for everyone', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1')
  // In the call there is nothing to join: the way in keeps its words, with no line under it (chat-start-says-join.md).
  await expect(page.getByRole('button', { name: 'Chat with Sophia', exact: true })).toBeVisible()
  await expect(page.locator('.chat-start-note')).toHaveCount(0)
  await expect(target(page)).toHaveText('To the room')
  await expect(bar(page)).toHaveAttribute('placeholder', 'Message the room…')
  await expect(bar(page)).toHaveAccessibleDescription(/Room discussion · Visible to project members/)
  await bar(page).fill('The deck is in Resources.')
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('The deck is in Resources.')).toBeVisible()
  await expect(discussion(page).locator('.contribution').last()).toContainText('You')
  await expect(bar(page)).toHaveValue('')
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
  expect(await toSophia(page)).toEqual([])
})

test('discussion · holding the floor with Sophia, the switch says where each message goes, and it goes only there', async ({
  page,
}) => {
  await enter(page, 'exchange=open')
  await expect(target(page)).toHaveText(/^To Sophia/)
  await expect(bar(page)).toHaveAccessibleDescription(/Live exchange.*typed reply goes to you/)
  await bar(page).fill('A question for Sophia.')
  await bar(page).press('Enter')
  await expect.poll(() => toSophia(page)).toEqual(['chat'])
  await target(page).click()
  await expect(target(page)).toHaveText(/^To the room/)
  await expect(bar(page)).toHaveAttribute('placeholder', 'Message the room…')
  await bar(page).fill('A note for the others.')
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('A note for the others.')).toBeVisible()
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
  expect(await toSophia(page)).toEqual(['chat'])
})

test('discussion · a message whose reply is lost says so; Try again sends the same message: recorded once', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1')
  await page.evaluate(() => window.fixture?.loseNextContributionReply())
  await bar(page).fill('Once only.')
  await bar(page).press('Enter')
  await notConfirmed(page, 'Once only.')
  // Drawn at once in the discussion (chat-pace.md): the bar is free for the next words; the message waits on its row.
  await expect(bar(page)).toHaveValue('')
  await pending(page).getByRole('button', { name: 'Try again' }).click()
  await expect(bar(page)).toHaveValue('')
  await expect(pending(page)).toHaveCount(0)
  await expect(discussion(page).getByText('Once only.')).toHaveCount(1)
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

/** The keys each message to the room reached the synthetic service with (`server=kept`'s journal), try by try. */
const contributionKeys = (page: Page) =>
  page.evaluate(() => {
    const journal: unknown = JSON.parse(sessionStorage.getItem('fixture.server.journal') ?? '[]')
    return (Array.isArray(journal) ? journal : []).flatMap((w: unknown) =>
      typeof w === 'object' && w !== null && String(Reflect.get(w, 'path')).endsWith('/contributions')
        ? [String(Reflect.get(w, 'key'))]
        : [],
    )
  })
/** What the tab keeps of the Studio's held writes (held-in-tab.ts), by its keys. */
const heldInTab = (page: Page) =>
  page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('sophia.held.v1:')))

/** The page reloaded, back in the call, the chat open. */
async function reenter(page: Page) {
  await page.reload()
  await expect(leave(page)).toBeVisible()
  // The open chat is in the address (`?panel=chat`, focus-kept.md): the reload opens it again.
  await expect(bar(page)).toBeVisible()
}

test('discussion · a message with no reply is offered again after a reload; Try again sends it once, under its key (baseline gap #8)', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1&server=kept')
  await page.evaluate(() => window.fixture?.loseNextContributionReply())
  await bar(page).fill('Once only.')
  await bar(page).press('Enter')
  await notConfirmed(page, 'Once only.')
  await reenter(page)
  // The service holds it (it landed; its reply was lost), and its row says it may not be confirmed, again after the
  // reload (held-in-tab.ts): its words are on the row, not in the bar (chat-pace.md).
  await notConfirmed(page, 'Once only.')
  // Drawn at once in the discussion (chat-pace.md): the bar is free for the next words; the message waits on its row.
  await expect(bar(page)).toHaveValue('')
  await pending(page).getByRole('button', { name: 'Try again' }).click()
  await expect(pending(page)).toHaveCount(0)
  await expect(bar(page)).toHaveValue('')
  await expect(discussion(page).getByText('Once only.')).toHaveCount(1)
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
  const keys = await contributionKeys(page)
  expect(keys).toHaveLength(2)
  expect(new Set(keys).size).toBe(1)
  // Answered, it is let go: reloaded again, nothing is offered.
  expect(await heldInTab(page)).toEqual([])
  await reenter(page)
  await expect(discussion(page).getByText('Once only.')).toHaveCount(1)
  await expect(pending(page)).toHaveCount(0)
})

/** What each message to the room named when it reached the synthetic service (`server=kept`'s journal), try by try. */
const contributionMentions = (page: Page) =>
  page.evaluate(() => {
    const journal: unknown = JSON.parse(sessionStorage.getItem('fixture.server.journal') ?? '[]')
    return (Array.isArray(journal) ? journal : []).flatMap((w: unknown) =>
      typeof w === 'object' && w !== null && String(Reflect.get(w, 'path')).endsWith('/contributions')
        ? [Reflect.get(JSON.parse(String(Reflect.get(w, 'body'))), 'mentions') as unknown]
        : [],
    )
  })

/** What the tab keeps of the Studio's unsent words (held-in-tab.ts), by its keys. */
const draftsInTab = (page: Page) =>
  page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('sophia.drafts.v1:')))

test('discussion · the bar’s unsent words survive a reload, and are gone once sent (drafts-survive-reload.md)', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).fill('Half a thought for the room.')
  await expect.poll(() => draftsInTab(page)).toHaveLength(1)
  await reenter(page)
  await expect(bar(page)).toHaveValue('Half a thought for the room.')
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('Half a thought for the room.')).toBeVisible()
  await expect(bar(page)).toHaveValue('')
  await expect.poll(() => draftsInTab(page)).toEqual([])
  await reenter(page)
  await expect(bar(page)).toHaveValue('')
})

test('discussion · a kept message that named members names them again when sent after a reload (A37)', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1&discussion=mine&acts=1&server=kept')
  await page.getByRole('button', { name: 'Mention' }).click()
  await page
    .getByRole('group', { name: /Mention members/ })
    .getByRole('checkbox', { name: 'Marco' })
    .check()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.evaluate(() => window.fixture?.loseNextContributionReply())
  await bar(page).fill('Marco, the door plan.')
  await bar(page).press('Enter')
  await notConfirmed(page, 'Marco, the door plan.')
  await reenter(page)
  await pending(page).getByRole('button', { name: 'Try again' }).click()
  await expect(pending(page)).toHaveCount(0)
  await expect(
    discussion(page).locator('.contribution').filter({ hasText: 'the door plan' }).locator('.contribution-mentions'),
  ).toHaveText('to Marco')
  const named = await contributionMentions(page)
  expect(named).toHaveLength(2)
  expect(named[1]).toEqual(named[0])
  expect(named[0]).toEqual(['00000000-0000-4000-8000-0000000000b1'])
})

test('discussion · a message on its way is kept in the tab until its reply lands; reloaded then, nothing is offered', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1&server=kept')
  await page.evaluate(() => window.fixture?.holdMessages(true))
  await bar(page).fill('Slow but sure.')
  await bar(page).press('Enter')
  await expect.poll(() => heldInTab(page)).toHaveLength(1)
  await page.evaluate(() => window.fixture?.releaseMessages())
  await expect(bar(page)).toHaveValue('')
  await expect.poll(() => heldInTab(page)).toEqual([])
  await reenter(page)
  await expect(discussion(page).getByText('Slow but sure.')).toHaveCount(1)
  await expect(pending(page)).toHaveCount(0)
})

test('discussion · offline, the bar says so before any press and sends nothing; back online, one message', async ({
  page,
  context,
}) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).fill('From the train.')
  await context.setOffline(true)
  const line = page.locator('.composer .outcome')
  await expect(line).toHaveText('You’re offline, so this wasn’t sent. It waits here; send it once you’re back.')
  await expect(line.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await bar(page).press('Enter')
  // Fixed wait kept: negative check: a send let through would have gone by now; nothing marks an absence
  await page.waitForTimeout(600) // a send let through would have gone by now
  expect(await toRoom(page)).toEqual([])
  await expect(page.getByText('Not confirmed')).toHaveCount(0)
  await expect(bar(page)).toHaveValue('From the train.')
  // Back online, the line goes and does not come back with the next press.
  await context.setOffline(false)
  await expect(line).toHaveCount(0)
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('From the train.')).toHaveCount(1)
  await expect(line).toHaveCount(0)
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · offline, an empty bar says words wait, never that a message wasn’t sent (review of seam #8)', async ({
  page,
  context,
}) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).fill('The deck is in Resources.')
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('The deck is in Resources.')).toBeVisible()
  await expect(bar(page)).toHaveValue('')
  await context.setOffline(true)
  const line = page.locator('.composer .outcome')
  await expect(line).toHaveText('You’re offline. Your words wait here.')
  await expect(page.getByText('wasn’t sent')).toHaveCount(0)
  await context.setOffline(false)
  await expect(line).toHaveCount(0)
})

test('discussion · offline, a message held with no reply is not confirmed, never unsent; back online, once', async ({
  page,
  context,
}) => {
  await enter(page, 'people=2&floor=1')
  await page.evaluate(() => window.fixture?.loseNextContributionReply())
  await bar(page).fill('Once only.')
  await bar(page).press('Enter')
  await notConfirmed(page, 'Once only.')
  await context.setOffline(true)
  const line = page.locator('.composer .outcome')
  await expect(line).toHaveText(
    'You’re offline, so “Once only.” isn’t confirmed. Send it again once you’re back; it won’t be written twice.',
  )
  await expect(line.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await bar(page).press('Enter')
  // Fixed wait kept: negative check: a send let through would have gone by now; nothing marks an absence
  await page.waitForTimeout(600) // a send let through would have gone by now
  expect(await toRoom(page)).toEqual(['contribution:discuss']) // the first one, which landed
  await context.setOffline(false)
  await notConfirmed(page, 'Once only.')
  await pending(page).getByRole('button', { name: 'Try again' }).click()
  await expect(pending(page)).toHaveCount(0)
  await expect(discussion(page).getByText('Once only.')).toHaveCount(1)
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · offline, a held message keeps its words after a Join pressed from rest (Luis 2026-10-19)', async ({
  page,
  context,
}) => {
  await page.goto('/room.html')
  await chatToggle(page).click()
  await page.evaluate(() => window.fixture?.loseNextContributionReply())
  await bar(page).fill('Once only.')
  await bar(page).press('Enter')
  await notConfirmed(page, 'Once only.')
  await context.setOffline(true)
  const line = page.locator('.composer .outcome')
  const held =
    'You’re offline, so “Once only.” isn’t confirmed. Send it again once you’re back; it won’t be written twice.'
  await expect(line).toHaveText([held])
  await page.getByRole('button', { name: 'Join in text to chat with Sophia' }).click()
  // The room's line says the join waits for the network; the held message keeps the words Luis chose.
  await expect(line).toHaveText(['You’re offline. Join once you’re back.', held])
  // The line above the bar says it; its row keeps its words, with no Try again while offline (chat-pace.md).
  await expect(page.getByText('Not confirmed: “')).toHaveCount(0)
  await expect(pending(page)).toContainText('Once only.')
  await expect(pending(page).getByRole('button', { name: 'Try again' })).toHaveCount(0)
  expect(await toRoom(page)).toEqual(['contribution:discuss']) // the first one, which landed; nothing more
})

test('discussion · Shift+Enter starts a new line; Enter sends', async ({ page }) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).fill('First line')
  await bar(page).press('Shift+Enter')
  await bar(page).pressSequentially('second line')
  await expect(bar(page)).toHaveValue('First line\nsecond line')
  expect(await toRoom(page)).toEqual([])
  await bar(page).press('Enter')
  await expect.poll(() => toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · a message begun for Sophia is held when she can’t take it, never moved to the room on its own', async ({
  page,
}) => {
  await enter(page, 'exchange=open')
  await expect(target(page)).toHaveText(/^To Sophia/)
  await bar(page).fill('A question meant only for Sophia.')
  // The connection is lost, and its one try back in fails (call-rejoin.md): the call stays lost.
  await page.evaluate(() => {
    window.fixture?.failToken()
    window.fixture?.drop()
  })
  await expect(page.getByText('Your draft is held for its original exchange.')).toBeVisible()
  await expect(target(page)).toHaveText(/^To Sophia/)
  await bar(page).press('Enter')
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
  expect(await toRoom(page)).toEqual([])
  expect(await toSophia(page)).toEqual([])
  // Only the person's own press moves it.
  await page.getByRole('button', { name: 'Move it to the room' }).click()
  await expect(target(page)).toHaveText(/^To the room/)
  await expect(bar(page)).toBeFocused()
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('A question meant only for Sophia.')).toBeVisible()
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · a message begun for Sophia, through a drop that comes back on its own, stays hers and unsent (call-rejoin.md)', async ({
  page,
}) => {
  await enter(page, 'exchange=open')
  await bar(page).fill('Still meant for Sophia.')
  const connects = async () => (await view(page)).asked.filter((a) => a === 'connect').length
  const before = await connects()
  await page.evaluate(() => window.fixture?.drop())
  await expect.poll(connects).toBe(before + 1)
  await expect(leave(page)).toBeVisible()
  await expect(bar(page)).toHaveValue('Still meant for Sophia.')
  await expect(target(page)).toHaveText(/^To Sophia/)
  expect(await toRoom(page), 'nothing moved to the room').toEqual([])
  expect(await toSophia(page), 'nothing sent on its own').toEqual([])
})

test('discussion · two Enters in a row post the message once', async ({ page }) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).fill('Just once.')
  await bar(page).press('Enter')
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('Just once.')).toHaveCount(1)
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · after no reply, Try again sends the message it names; what was written since stays', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1')
  await page.evaluate(() => window.fixture?.loseNextContributionReply())
  await bar(page).fill('First message.')
  await bar(page).press('Enter')
  await notConfirmed(page, 'First message.')
  await bar(page).fill('A second thought.')
  // Pressed twice, it still resends the one message it names, once; the words written since are not sent.
  await pending(page).getByRole('button', { name: 'Try again' }).dblclick()
  await expect
    .poll(async () => (await view(page)).served.filter((s) => s === 'replayed:contribution'))
    .toEqual(['replayed:contribution'])
  await expect(pending(page)).toHaveCount(0)
  await expect(bar(page)).toHaveValue('A second thought.')
  await expect(discussion(page).getByText('First message.')).toHaveCount(1)
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · back in Sophia’s conversation, the bar is hers again; an empty bar holds nothing', async ({
  page,
}) => {
  await enter(page, 'exchange=open')
  await target(page).click()
  await expect(target(page)).toHaveText(/^To the room/)
  await target(page).click()
  await expect(target(page)).toHaveText(/^To Sophia/)
  // The connection is lost, and its one try back in fails (call-rejoin.md): the call stays lost.
  await page.evaluate(() => {
    window.fixture?.failToken()
    window.fixture?.drop()
  })
  // Nothing written: nothing is held, and the bar writes to the room meanwhile.
  await expect(target(page)).toHaveText(/^To the room/)
  await expect(page.getByText('Your draft is held for its original exchange.', { exact: false })).toHaveCount(0)
  await page.getByRole('button', { name: 'Join in text to chat with Sophia' }).click()
  await expect(target(page)).toHaveText(/^To Sophia/)
})

test('discussion · a message moved to the room, then Sophia’s conversation again: the bar is hers again', async ({
  page,
}) => {
  await enter(page, 'exchange=open')
  await bar(page).fill('Meant for Sophia, sent to the room.')
  // The connection is lost, and its one try back in fails (call-rejoin.md): the call stays lost.
  await page.evaluate(() => {
    window.fixture?.failToken()
    window.fixture?.drop()
  })
  await page.getByRole('button', { name: 'Move it to the room' }).click()
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('Meant for Sophia, sent to the room.')).toBeVisible()
  await page.getByRole('button', { name: 'Join in text to chat with Sophia' }).click()
  await expect(target(page)).toHaveText(/^To Sophia/)
})

// Nothing written is cut (docs/plans/room-message-length.md): past the most a message holds, the count says how far
// over and Send waits. The room takes 4000 characters (A05); Sophia's typed turn, a chat packet of 2000.
const count = (page: Page) => page.locator('#bar-count')
const send = (page: Page) => page.locator('.message-bar').getByRole('button', { name: 'Send', exact: true })

test('discussion · a long message for the room is never cut: the count says how far over, and Send waits', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).focus()
  await page.keyboard.insertText('a'.repeat(4100))
  await expect(bar(page)).toHaveValue('a'.repeat(4100))
  await expect(count(page)).toHaveText('4,100 / 4,000 · 100 over')
  await expect(send(page)).toBeDisabled()
  await bar(page).press('Enter')
  expect(await toRoom(page)).toEqual([])
  await bar(page).fill('a'.repeat(4000))
  await expect(count(page)).toHaveText('4,000 / 4,000 · the most one message holds')
  await bar(page).press('Enter')
  await expect.poll(() => toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · to Sophia the most is 2000; switched to the room, the same words fit', async ({ page }) => {
  await enter(page, 'exchange=open')
  await expect(target(page)).toHaveText(/^To Sophia/)
  await bar(page).focus()
  await page.keyboard.insertText('a'.repeat(2100))
  await expect(count(page)).toHaveText('2,100 / 2,000 · 100 over')
  await expect(send(page)).toBeDisabled()
  await target(page).click()
  await expect(target(page)).toHaveText(/^To the room/)
  await expect(count(page)).toHaveCount(0)
  await expect(send(page)).toBeEnabled()
})

test('discussion · older tab drafts have no assumed recipient and require a deliberate room choice', async ({
  page,
}) => {
  await enter(page, 'people=2&floor=1')
  await bar(page).fill('A draft recovered from the previous Studio.')
  await expect.poll(() => draftsInTab(page)).toHaveLength(1)
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((entry) => entry.startsWith('sophia.drafts.v1:'))
    if (key) sessionStorage.setItem(key, JSON.stringify('A draft recovered from the previous Studio.'))
  })
  await reenter(page)
  await expect(bar(page)).toHaveValue('A draft recovered from the previous Studio.')
  await expect(bar(page)).toHaveAccessibleDescription(/Choose who receives this recovered draft/)
  await expect(send(page)).toBeDisabled()
  await bar(page).press('Enter')
  expect(await toRoom(page)).toEqual([])
  expect(await toSophia(page)).toEqual([])
  await page.getByRole('button', { name: 'Choose room discussion' }).click()
  await expect(bar(page)).toBeFocused()
  await bar(page).press('Enter')
  await expect(discussion(page).getByText('A draft recovered from the previous Studio.')).toBeVisible()
  expect(await toRoom(page)).toEqual(['contribution:discuss'])
})

test('discussion · after reload an unacknowledged live packet stays uncertain and offers no replay', async ({
  page,
}) => {
  await enter(page, 'exchange=open')
  await bar(page).fill('Live question with an unconfirmed reply')
  await bar(page).press('Enter')
  await expect.poll(() => toSophia(page)).toEqual(['chat'])
  await expect(bar(page)).toHaveValue('')
  await reenter(page)
  await expect(page.getByText('Not confirmed: a previous typed message to Sophia may have arrived.')).toBeVisible()
  await expect(bar(page)).toHaveValue('')
  await bar(page).press('Enter')
  expect(await toSophia(page)).toEqual([])
  expect(await toRoom(page)).toEqual([])
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click()
  await expect(bar(page)).toBeFocused()
  await expect(page.getByText('Not confirmed: a previous typed message to Sophia may have arrived.')).toHaveCount(0)
})
