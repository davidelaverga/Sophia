// Room entry from the pilot's Home (VP-07), on the fixture API: simulated, fictional people, a synthetic sign-in. The
// words typed on Home go with the person into the room's own composer; the move sends nothing, and the Room asks where
// they go before Send can do anything.
import { expect, test, type Page } from '@playwright/test'
import { home, listed, ON, openHome, PROJECT, sealed, signedIn } from './support.ts'

let left: string[] = []
test.beforeEach(async ({ context }) => {
  left = await sealed(context)
})
test.afterEach(() => {
  expect(left).toEqual([])
})

const WORDS = 'can you send me the brief?'
const field = (page: Page) => page.getByRole('textbox', { name: 'Message Sophia' })
const enter = (page: Page) => home(page).getByRole('button', { name: 'Enter the room · Fixture project' })
const roomField = (page: Page) => page.locator('#converse-draft')
const note = (page: Page) => home(page).locator('[data-carry-note]')

async function open(context: Parameters<typeof signedIn>[0]) {
  const page = await signedIn(context, ON)
  await openHome(page)
  await expect(home(page)).toBeVisible()
  return page
}

/** Everything the page asked the service to write since it opened. */
const writes = async (page: Page) => (await listed(page)).requests.filter((r) => r.method !== 'GET')

test('the entrance says what entering does with the words, only while there are words', async ({ context }) => {
  const page = await open(context)
  await expect(note(page)).toHaveCount(0)
  await field(page).fill(WORDS)
  await expect(note(page)).toHaveText('Your words come with you. Entering sends nothing.')
  await expect(enter(page)).toHaveAccessibleDescription(/Entering sends nothing/)
  await field(page).fill('')
  await expect(note(page)).toHaveCount(0)
})

test('typed words go into the room’s composer; nothing is sent by the move, and Home no longer holds them', async ({
  context,
}) => {
  const page = await open(context)
  await field(page).fill(WORDS)
  const before = (await writes(page)).length
  await enter(page).click()
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}`))
  await expect(roomField(page)).toBeVisible()
  await expect(roomField(page)).toHaveValue(WORDS)
  expect((await listed(page)).sent).toEqual([])
  expect((await writes(page)).length).toBe(before)
  await page.goBack()
  await expect(field(page)).toHaveValue('')
})

test('going back before the room’s look has loaded, Home is a new Home: it does not show the words that were carried', async ({
  context,
}) => {
  const page = await open(context)
  // The look's chunk is held back, as a slow network would hold it, until Home has been looked at again.
  const { promise: held, resolve: release } = Promise.withResolvers<void>()
  await page.route(/room-look\/RoomLook/, async (route) => {
    await held
    await route.continue()
  })
  await field(page).fill(WORDS)
  await enter(page).click()
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}`))
  await expect(roomField(page)).toHaveValue(WORDS)
  await page.goBack()
  await expect(home(page)).toBeVisible()
  await expect(field(page)).toHaveValue('')
  release()
})

test('in the room the words wait for a recipient: Send does nothing until the person says where they go', async ({
  context,
}) => {
  const page = await open(context)
  await field(page).fill(WORDS)
  await enter(page).click()
  await expect(roomField(page)).toHaveValue(WORDS)
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
  await expect(page.getByText('Choose who receives this recovered draft.')).toBeVisible()
  await roomField(page).press('Enter')
  // Nothing goes out, now or a moment later (a send would be asked of the service well within this), and the words stay.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 800)))
  expect((await writes(page)).filter((r) => r.body.includes('brief'))).toEqual([])
  await expect(roomField(page)).toHaveValue(WORDS)
})

test('entering joins no call and asks for no microphone', async ({ context }) => {
  const page = await open(context)
  await page.evaluate(() => {
    const asked: string[] = []
    Reflect.set(window, 'askedMedia', asked)
    const media = navigator.mediaDevices
    const real = media.getUserMedia.bind(media)
    media.getUserMedia = (constraints) => {
      asked.push(JSON.stringify(constraints))
      return real(constraints)
    }
  })
  await field(page).fill(WORDS)
  await enter(page).click()
  await expect(roomField(page)).toHaveValue(WORDS)
  const asked: unknown = await page.evaluate(() => JSON.stringify(Reflect.get(window, 'askedMedia')))
  expect(asked).toBe('[]')
  expect((await writes(page)).filter((r) => /call|join|token/i.test(r.url))).toEqual([])
})

test('words the room already holds are never written over: Home keeps its own', async ({ context }) => {
  const page = await open(context)
  await field(page).fill('first words')
  await enter(page).click()
  await roomField(page).fill('the room’s own words')
  await page.goBack()
  await expect(home(page)).toBeVisible()
  await field(page).fill(WORDS)
  await enter(page).click()
  await expect(roomField(page)).toHaveValue('the room’s own words')
  await page.goBack()
  await expect(field(page)).toHaveValue(WORDS)
})

test('with nothing typed the room opens as it does today: no chat opened, nothing in its composer', async ({
  context,
}) => {
  const page = await open(context)
  await enter(page).click()
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}`))
  await expect(page).not.toHaveURL(/panel=/)
  await expect(roomField(page)).toHaveValue('')
  await expect(roomField(page)).toBeHidden()
})
