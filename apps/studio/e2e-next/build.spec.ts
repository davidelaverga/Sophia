// Approval and the Build report (VP-09) in the signed-in app on its fixture page. SIMULATED throughout: the approval,
// the Build record, the handoff and the run's events are answered by the fixture (fixtures/next-build.ts); no Build
// ran, no account or API is real, and the page says so wherever a run shows.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const SESSION = '00000000-0000-4000-8000-0000000008a0'
const B2 = '00000000-0000-4000-8000-0000000008b2'
const loopAt = (fx: string) => `${ON}/p/${PROJECT}/studio?lens=build&loop=${SESSION}&work=lost&fx=${fx}`
const loop = (page: Page) => page.getByRole('region', { name: 'Build: versions and comments' })
const viewing = (page: Page) => loop(page).locator('[data-viewing]')
const part = (page: Page) => loop(page).getByRole('region', { name: 'Approval and Build' })
const approval = (page: Page) => loop(page).getByRole('region', { name: 'Approve B2' })
const report = (page: Page) => loop(page).getByRole('region', { name: 'Build report' })
const line = (page: Page) => report(page).locator('[data-build-line]')
const stage = (page: Page, name: string) => report(page).getByRole('listitem').filter({ hasText: name })
const version = (page: Page, label: string) =>
  loop(page).getByRole('group', { name: 'Versions' }).getByRole('button', { name: label })
/** The run goes one step each second and a half: long enough for all five, and for a slow machine. */
const RUN = { timeout: 30_000 }

interface BuildLog {
  approvalPosts: { key: string; versionId: string; manifest: string; revision: number }[]
  handoffPosts: string[]
  snapshots: number
  runLooks: number
}
async function logged(page: Page): Promise<BuildLog> {
  const raw: string = await page.evaluate(() => JSON.stringify(Reflect.get(window, 'nextBuildFixture') ?? null))
  const value: unknown = JSON.parse(raw)
  const none: BuildLog = { approvalPosts: [], handoffPosts: [], snapshots: 0, runLooks: 0 }
  return typeof value === 'object' && value !== null ? { ...none, ...value } : none
}

async function open(context: BrowserContext, fx = ''): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.goto(loopAt(fx))
  await expect(viewing(page)).toBeVisible({ timeout: 30_000 })
  await expect(loop(page).locator('figure[data-version="B2"] iframe')).toBeVisible()
  return page
}

async function openReport(page: Page): Promise<void> {
  await part(page).getByRole('button', { name: 'Open the Build report' }).click()
  await expect(report(page)).toBeVisible()
}

test('approving B2 names it with its checksum and who sees it, and records B2 and nothing else', async ({
  context,
}) => {
  const page = await open(context)
  await expect(part(page)).toContainText('No version is approved yet.')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  const named = await loop(page).locator('figure[data-version="B2"]').getAttribute('data-checksum')
  await expect(approval(page)).toBeFocused()
  await expect(approval(page).locator('[data-named-sum]')).toHaveText((named ?? '').slice(0, 12))
  await expect(approval(page)).toContainText('Everyone in this project can see that you approved it')
  // The design stays in its frame beside the approval: it is a view in the page, not a dialog over it.
  await expect(loop(page).locator('figure[data-version="B2"] iframe')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B2')
  await expect(part(page)).toContainText('B2 is approved.')
  await expect(version(page, 'B1')).not.toContainText('approved')
  const { approvalPosts, handoffPosts } = await logged(page)
  expect(approvalPosts).toHaveLength(1)
  expect(approvalPosts[0]?.versionId).toBe(B2)
  expect(approvalPosts[0]?.manifest).toMatch(/^[\da-f]{64}$/u)
  // Approving hands nothing to Build: that is its own press.
  expect(handoffPosts).toHaveLength(0)
  await expect(part(page).getByRole('button', { name: 'Hand B2 to Build' })).toBeVisible()
})

test('approval is impossible while the frame shows another version than the one named', async ({ context }) => {
  const page = await open(context)
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  const press = approval(page).getByRole('button', { name: 'Approve B2' })
  await expect(press).toBeEnabled()
  await version(page, 'B1').click()
  await expect(approval(page).locator('[data-approve-held]')).toHaveText(
    'The frame is showing B1, not B2. Show B2 again to approve it.',
  )
  await expect(press).toBeDisabled()
  await press.click({ force: true })
  expect((await logged(page)).approvalPosts).toHaveLength(0)
  await version(page, 'B2').click()
  await expect(approval(page).locator('[data-approve-held]')).toHaveCount(0)
  await expect(press).toBeEnabled()
})

test('approval is impossible once the frame has stopped drawing the version', async ({ context }) => {
  const page = await open(context, 'pass-short')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  const press = approval(page).getByRole('button', { name: 'Approve B2' })
  // The pass runs out a few seconds in: the frame stops drawing B2, and the approval is held that moment.
  await expect(approval(page).locator('[data-approve-held]')).toHaveText(
    'B2 is not drawn in the frame now, so it cannot be approved.',
    { timeout: 20_000 },
  )
  await expect(loop(page).locator('figure[data-version="B2"] iframe')).toHaveCount(0)
  await expect(press).toBeDisabled()
  await expect(press).toHaveAccessibleDescription(/not drawn in the frame/u)
  await press.click({ force: true })
  expect((await logged(page)).approvalPosts).toHaveLength(0)
})

test('a second press while an approval or a handoff is on its way sends nothing more', async ({ context }) => {
  const page = await open(context, 'approve-slow,handoff-slow,build-stop-1')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  const busy = approval(page).getByRole('button', { name: 'Approving…' })
  await expect(busy).toBeDisabled()
  await busy.click({ force: true })
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B2')
  expect((await logged(page)).approvalPosts).toHaveLength(1)
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  const handing = part(page).getByRole('button', { name: 'Handing over…' })
  await expect(handing).toBeDisabled()
  await handing.click({ force: true })
  await expect(part(page).locator('[data-build-line]')).toContainText('B2 is with Build')
  expect((await logged(page)).handoffPosts).toHaveLength(1)
})

test('closing a view puts the focus back on the card, after Back and after an approval', async ({ context }) => {
  const page = await open(context)
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(approval(page)).toBeFocused()
  await approval(page).getByRole('button', { name: 'Back to the comments' }).click()
  await expect(part(page)).toBeFocused()
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(approval(page)).toHaveCount(0)
  await expect(part(page)).toBeFocused()
})

test('an approval with no reply is sent again under the same key, and is one approval', async ({ context }) => {
  const page = await open(context, 'approve-lost')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(approval(page).locator('[data-approve-result]')).toContainText(
    'the same approval is sent, never a second',
  )
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await approval(page).getByRole('button', { name: 'Try again' }).click()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B2')
  const { approvalPosts } = await logged(page)
  expect(approvalPosts).toHaveLength(2)
  expect(approvalPosts[1]?.key).toBe(approvalPosts[0]?.key)
})

test('Try again sends the same approval word for word, even though the design moved on meanwhile', async ({
  context,
}) => {
  const page = await open(context, 'approve-lost,revision-moves')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Try again' }).click()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B2')
  const { approvalPosts } = await logged(page)
  expect(approvalPosts).toHaveLength(2)
  expect(approvalPosts[1]).toEqual(approvalPosts[0])
  expect(approvalPosts[0]?.revision).toBeGreaterThan(0)
})

test('an approval that was recorded with no reply shows as given once the design is read again', async ({
  context,
}) => {
  const page = await open(context, 'approve-unanswered')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: B2')
  await expect(approval(page)).toHaveCount(0)
  expect((await logged(page)).approvalPosts).toHaveLength(1)
})

test('a refused approval says so and approves nothing', async ({ context }) => {
  const page = await open(context, 'approve-stale')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(approval(page).locator('[data-approve-result]')).toContainText(
    'The approval was not recorded: the design changed meanwhile.',
  )
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  // A refusal that names no conflict is not said to be one.
  const other = await open(context, 'approve-denied')
  await part(other).getByRole('button', { name: 'Approve B2' }).click()
  await approval(other).getByRole('button', { name: 'Approve B2' }).click()
  await expect(approval(other).locator('[data-approve-result]')).toHaveText(
    'The approval was not recorded. Nothing was changed.',
  )
})

/** Every stage the Build line shows from now on, in the order it showed them. */
async function watchStages(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = []
    Reflect.set(window, 'stagesSeen', seen)
    const look = () => {
      for (const shown of document.querySelectorAll('[data-build-line]')) {
        const at = shown.getAttribute('data-stage')
        if (at && seen.at(-1) !== at) seen.push(at)
      }
    }
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-stage'],
    })
  })
}
const stagesSeen = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const seen: unknown = Reflect.get(window, 'stagesSeen')
    return Array.isArray(seen) ? seen.map(String) : []
  })

test('handed to Build, the report follows the run stage by stage without a reload', async ({ context }) => {
  const page = await open(context, 'approved-b2')
  await page.evaluate(() => Reflect.set(window, 'samePage', true))
  await watchStages(page)
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(part(page).locator('[data-build-line]')).toContainText('B2 is with Build')
  expect((await logged(page)).handoffPosts).toHaveLength(1)
  await openReport(page)
  await expect(report(page)).toBeFocused()
  await expect(stage(page, 'Handed over')).toHaveAttribute('data-state', 'done')
  // The record alone is read again only every twenty seconds: reaching the end sooner, through each stage in its
  // order, is the events being followed.
  await expect(line(page)).toHaveAttribute('data-stage', 'checked', { timeout: 15_000 })
  expect(await stagesSeen(page)).toEqual(['building', 'unconfirmed', 'returned', 'checked'])
  for (const name of ['Handed over', 'Building', 'Returned', 'Checked']) {
    await expect(stage(page, name)).toHaveAttribute('data-state', 'done')
  }
  // What came back, from the record: its commit, its pull request and its checks.
  const back = report(page).locator('[data-returned]')
  await expect(back).toContainText('c4d1da7')
  await expect(back).toContainText('#41')
  await expect(back.locator('[data-check]').first()).toHaveText('passed')
  await expect(back.locator('[data-check]').last()).toHaveText('passed')
  expect(await page.evaluate(() => Reflect.get(window, 'samePage') === true)).toBe(true)
})

test('a return whose app check is waiting, or did not pass, is not called checked', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,app-waiting')
  await openReport(page)
  await expect(line(page)).toContainText('Its source review passed; the app check is waiting.', RUN)
  await expect(line(page)).toHaveAttribute('data-stage', 'returned')
  await expect(stage(page, 'Checked')).toHaveAttribute('data-state', 'now')
  expect(await report(page).innerText()).not.toMatch(/\bbuilt\b/iu)
  const other = await open(context, 'approved-b2,handed,app-fails')
  await openReport(other)
  await expect(line(other)).toHaveAttribute('data-stage', 'check-failed', RUN)
  await expect(line(other)).toContainText('its source review passed, but the app check did not pass')
})

test('the report never calls a simulated run built, and says what it is', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed')
  await openReport(page)
  await expect(line(page)).toHaveAttribute('data-stage', 'checked', RUN)
  // The report's own tag, in its head (who builds carries its own beside it).
  await expect(report(page).getByRole('heading', { level: 2 }).locator('..').getByText('Simulated')).toBeVisible()
  await expect(line(page)).toHaveText(
    'In this simulated run, B2 came back at commit c4d1da7 and both its checks passed.',
  )
  expect(await report(page).innerText()).not.toMatch(/\bbuilt\b/iu)
  await report(page).getByRole('button', { name: 'Back to the comments' }).click()
  // The column's own line carries the same word as the report: a simulated run is labelled wherever it shows.
  await expect(part(page).locator('[data-build-tag]')).toHaveText('Simulated')
  expect(await part(page).innerText()).not.toMatch(/\bbuilt\b/iu)
  // Read again from the start, the settled record alone is still not called built.
  await page.reload()
  await expect(part(page).locator('[data-build-line]')).toHaveAttribute('data-stage', 'checked')
  await expect(part(page).locator('[data-build-tag]')).toHaveText('Simulated')
  expect(await part(page).innerText()).not.toMatch(/\bbuilt\b/iu)
})

test('the column labels a simulated run at every stage, not only at its end', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,build-stop-2')
  await expect(part(page).locator('[data-build-line]')).toContainText('the builder has started', RUN)
  await expect(part(page).locator('[data-build-tag]')).toHaveText('Simulated')
})

test('while the looks at the run fail, a settled simulated record is never shown as the project own', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,handed')
  await expect(part(page).locator('[data-build-line]')).toHaveAttribute('data-stage', 'checked', RUN)
  // The same tab again, its record settled, and now every look at the run fails: nothing says where it comes from.
  await page.goto(loopAt('approved-b2,handed,events-fail'))
  await expect(viewing(page)).toBeVisible({ timeout: 30_000 })
  await expect.poll(async () => (await logged(page)).runLooks, RUN).toBeGreaterThan(2)
  await expect(part(page)).toContainText('Reading the Build record…')
  await expect(part(page).locator('[data-build-line]')).toHaveCount(0)
  expect(await part(page).innerText()).not.toMatch(/\bbuilt\b/iu)
  // One failed look, then an answer: the run is known for what it is.
  await page.goto(loopAt('approved-b2,handed,events-fail-first'))
  await expect(part(page).locator('[data-build-tag]')).toHaveText('Simulated', RUN)
  expect(await part(page).innerText()).not.toMatch(/\bbuilt\b/iu)
})

test('a builder that says done with no return recorded reads «not confirmed»', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,build-stop-3')
  await openReport(page)
  await expect(line(page)).toHaveAttribute('data-stage', 'unconfirmed', RUN)
  await expect(line(page)).toContainText('No return is recorded here yet, so that is not confirmed.')
  await expect(stage(page, 'Building')).toHaveAttribute('data-state', 'unknown')
  await expect(stage(page, 'Building')).toContainText('not confirmed')
  await expect(stage(page, 'Returned')).toHaveAttribute('data-state', 'next')
  await expect(report(page).locator('[data-returned]')).toHaveCount(0)
})

test('a check that did not pass is said as the record holds it', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,check-fails')
  await openReport(page)
  await expect(line(page)).toHaveAttribute('data-stage', 'check-failed', RUN)
  await expect(line(page)).toContainText('its source review did not pass')
  await expect(stage(page, 'Checked')).toHaveAttribute('data-state', 'unknown')
})

test('a gap in the events asks for the whole run, and nothing is invented meanwhile', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,build-gap,snapshot-off,build-stop-3')
  await openReport(page)
  await expect(report(page).locator('[data-build-gap]')).toBeVisible(RUN)
  await expect.poll(async () => (await logged(page)).snapshots, RUN).toBeGreaterThan(1)
  // The run has reached the builder's «done» by now; none of it past the gap is shown.
  await expect(line(page)).toHaveAttribute('data-stage', 'building')
  await expect(line(page)).toHaveText('B2 is with Build.')
  await expect(stage(page, 'Building')).toHaveAttribute('data-state', 'now')
})

test('after a gap, the whole run read again brings the report up to date', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,build-gap')
  await openReport(page)
  await expect(line(page)).toHaveAttribute('data-stage', 'checked', RUN)
  await expect(report(page).locator('[data-build-gap]')).toHaveCount(0)
  expect((await logged(page)).snapshots).toBeGreaterThan(0)
})

test('a handoff with no reply offers Try again under the same key, never a second handoff', async ({ context }) => {
  const page = await open(context, 'approved-b2,handoff-lost,build-stop-1')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(part(page).locator('[data-handoff-unknown]')).toContainText('the same handoff is sent, never a second')
  await expect(part(page).getByRole('button', { name: 'Hand B2 to Build' })).toHaveCount(0)
  await part(page).getByRole('button', { name: 'Try again' }).click()
  await expect(part(page).locator('[data-build-line]')).toContainText('B2 is with Build')
  const { handoffPosts } = await logged(page)
  expect(handoffPosts).toHaveLength(2)
  expect(handoffPosts[1]).toBe(handoffPosts[0])
})

test('a handoff with no reply belongs to its approval: the next approval starts clean, under its own key', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,handoff-lost,build-stop-1')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(part(page).locator('[data-handoff-unknown]')).toBeVisible()
  // B1 is approved now, so it is the approval that stands: nothing was sent for it.
  await version(page, 'B1').click()
  await part(page).getByRole('button', { name: 'Approve B1' }).click()
  await loop(page).getByRole('region', { name: 'Approve B1' }).getByRole('button', { name: 'Approve B1' }).click()
  await expect(part(page)).toContainText('B1 is approved.')
  await expect(part(page).locator('[data-handoff-unknown]')).toHaveCount(0)
  await expect(part(page).getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await part(page).getByRole('button', { name: 'Hand B1 to Build' }).click()
  await expect.poll(async () => (await logged(page)).handoffPosts.length).toBe(2)
  const { handoffPosts } = await logged(page)
  expect(handoffPosts[1]).not.toBe(handoffPosts[0])
})

test('a handoff that was taken with no reply is read from the record, with nothing to send again', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,handoff-unanswered,build-stop-1')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(part(page).locator('[data-build-line]')).toContainText('B2 is with Build')
  await expect(part(page).getByRole('button', { name: 'Try again' })).toHaveCount(0)
  expect((await logged(page)).handoffPosts).toHaveLength(1)
})

test('with no repository, or no Build served, nothing can be handed over and the page says why', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,no-binding')
  await expect(part(page)).toContainText('Build has no repository yet.')
  await expect(part(page).getByRole('button', { name: 'Hand B2 to Build' })).toHaveCount(0)
  const other = await open(context, 'approved-b2,build-off')
  await expect(part(other)).toContainText('Build is not served here')
  await expect(part(other).getByRole('button', { name: 'Hand B2 to Build' })).toHaveCount(0)
})

test('what the approved version changes is shown from component up to page', async ({ context }) => {
  const page = await open(context, 'approved-b2,handed,build-stop-1')
  await openReport(page)
  const changes = report(page).getByRole('group', { name: 'What changed' })
  await expect(changes.locator('[data-level="component"]').first()).toContainText('Summary card')
  await expect(changes.locator('[data-level="page"]')).toContainText('B2')
  await expect(report(page)).toContainText('Simulated: which elements moved comes from recorded element maps')
})

test('Home shows the Build stage of what this device handed over, and opens its report', async ({ context }) => {
  const page = await open(context, 'approved-b2')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await openReport(page)
  await expect(line(page)).toHaveAttribute('data-stage', 'checked', RUN)
  await page.goto(`${ON}/`)
  const card = page.getByRole('region', { name: 'Build: B2' })
  await expect(card).toBeVisible()
  await expect(card).toHaveAttribute('data-stage', 'checked')
  await expect(card).toContainText('Simulated')
  expect(await card.innerText()).not.toMatch(/\bbuilt\b/iu)
  await expect(card.getByRole('listitem')).toHaveCount(4)
  await card.getByRole('link', { name: 'Open the Build report' }).click()
  await expect(report(page)).toBeVisible({ timeout: 30_000 })
  await expect(line(page)).toHaveAttribute('data-stage', 'checked')
})

test('Home has no Build card where this device handed nothing over', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/`)
  await expect(page.getByRole('main', { name: 'Home' })).toBeVisible()
  await expect(page.locator('[data-build-card]')).toHaveCount(0)
})

const who = (page: Page, within = part) => within(page).getByRole('region', { name: 'Who builds it' })
// Never a price: what is left is a share of the window, and nothing here is in money.
const MONEY = /[$€£]|per min|credit/u

test('before approving, the approval says who builds it: the resource, its owner, its quota and where it runs', async ({
  context,
}) => {
  const page = await open(context, 'who-claude-cloud')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  const said = who(page, approval)
  await expect(said).toContainText('Simulated')
  await expect(said.locator('[data-who-resource]')).toHaveText('Claude Code · subscription')
  await expect(said.locator('[data-who-owner]')).toHaveText('You')
  await expect(said.locator('[data-who-quota]')).toHaveAttribute('data-who-quota', 'ok')
  await expect(said.locator('[data-who-quota]')).toHaveText('62% left, resets in 3 h')
  await expect(said.locator('[data-who-place]')).toHaveText('In the cloud')
  await expect(said.locator('[data-who-warning]')).toHaveCount(0)
  await expect(said).not.toContainText(MONEY)
})

test('after the handoff an answer that agrees with the record stays, tagged, with what the record leaves out', async ({
  context,
}) => {
  // The usual answer is an owner's Codex, as the record's transport says: it stays, with what the record leaves out.
  const page = await open(context, 'approved-b2')
  await expect(who(page).locator('[data-who-resource]')).toHaveText('Codex · subscription')
  await expect(who(page).locator('[data-who-place]')).toHaveText('Your computer')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(part(page).locator('[data-build-line]')).toBeVisible()
  await expect(who(page).locator('[data-who-resource]')).toHaveText('Codex · subscription')
  await expect(who(page)).toContainText('Simulated')
})

test('after the handoff an answer that names another tool than the record is not shown beside it', async ({
  context,
}) => {
  // Claude Code in the cloud contradicts a record that says an owner's Codex by hand: only the record is said.
  const page = await open(context, 'approved-b2,who-claude-cloud')
  await expect(who(page).locator('[data-who-resource]')).toHaveText('Claude Code · subscription')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(part(page).locator('[data-build-line]')).toBeVisible()
  await expect(who(page).locator('[data-who-resource]')).toHaveText('Codex')
  await expect(who(page).locator('[data-who-place]')).toHaveText('In an owner’s own checkout, by hand')
  await expect(who(page)).not.toContainText('Simulated')
  await expect(who(page)).not.toContainText('Claude Code')
})

test('a low quota warns before the handoff and does not hold it; the card and the report keep who builds', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,who-codex-low')
  const said = who(page)
  await expect(said.locator('[data-who-resource]')).toHaveText('Codex · subscription')
  await expect(said.locator('[data-who-owner]')).toHaveText('Marco Pereira')
  await expect(said.locator('[data-who-quota]')).toHaveAttribute('data-who-quota', 'low')
  // Low is a word, not only the meter's colour.
  await expect(said.locator('[data-who-quota]')).toHaveText('Low: 8% left, resets in 2 h')
  await expect(said.locator('[data-who-place]')).toHaveText('Marco Pereira’s computer')
  await expect(said.locator('[data-who-warning]')).toContainText('Codex is low: 8% left')
  await expect(said).not.toContainText(MONEY)
  const hand = part(page).getByRole('button', { name: 'Hand B2 to Build' })
  await expect(hand).toBeEnabled()
  // The press is described by the warning, so it is heard before handing over.
  await expect(hand).toHaveAccessibleDescription(/Codex is low: 8% left/u)
  await hand.click()
  await expect(part(page).locator('[data-build-line]')).toBeVisible()
  // Handed over: the card still says who builds, and the warning about handing over has gone.
  await expect(said.locator('[data-who-resource]')).toHaveText('Codex · subscription')
  await expect(said.locator('[data-who-warning]')).toHaveCount(0)
  await openReport(page)
  await expect(who(page, report).locator('[data-who-quota]')).toHaveText('Low: 8% left, resets in 2 h')
  await expect(who(page, report).locator('[data-who-warning]')).toHaveCount(0)
})

test('a spent quota says so and leaves the handoff to the person; an unknown one is said as not reported', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,who-out')
  await expect(who(page).locator('[data-who-quota]')).toHaveAttribute('data-who-quota', 'out')
  await expect(who(page).locator('[data-who-quota]')).toHaveText('None left, resets in 2 h')
  await expect(who(page).locator('[data-who-warning]')).toContainText('nothing left in this window')
  await expect(who(page)).not.toContainText(MONEY)
  await expect(part(page).getByRole('button', { name: 'Hand B2 to Build' })).toBeEnabled()
  await page.goto(loopAt('approved-b2,who-quota-unknown'))
  await expect(who(page).locator('[data-who-quota]')).toHaveText('Not reported')
  await expect(who(page).locator('[data-who-warning]')).toHaveCount(0)
  // Past its reset the figure is the old window's: it is said as that and warns of nothing.
  await page.goto(loopAt('approved-b2,who-codex-low,who-reset-due'))
  await expect(who(page).locator('[data-who-quota]')).toHaveText('8% was left before its reset, now due')
  await expect(who(page).locator('[data-who-quota]')).toHaveAttribute('data-who-quota', 'unknown')
  await expect(who(page).locator('[data-who-warning]')).toHaveCount(0)
})

test('a spent quota is said in the approval too, and the approve press is described by it without being held', async ({
  context,
}) => {
  const page = await open(context, 'who-out')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  const said = who(page, approval)
  await expect(said.locator('[data-who-quota]')).toHaveText('None left, resets in 2 h')
  await expect(said.locator('[data-who-warning]')).toContainText('nothing left in this window')
  await expect(said).not.toContainText(MONEY)
  const press = approval(page).getByRole('button', { name: 'Approve B2' })
  await expect(press).toBeEnabled()
  await expect(press).toHaveAccessibleDescription(/nothing left in this window/u)
})

test('a resource that is not a subscription shows no quota; one not picked yet is never invented', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,who-metered')
  await expect(who(page).locator('[data-who-resource]')).toHaveText('Claude Code · pay as you go')
  await expect(who(page).locator('[data-who-place]')).toHaveText('A virtual machine')
  await expect(who(page).locator('[data-who-quota]')).toHaveCount(0)
  await expect(who(page)).not.toContainText(MONEY)
  await page.goto(loopAt('approved-b2,who-unpicked'))
  await expect(who(page)).toContainText('Build has not picked a resource yet.')
  // No Build said so: the sentence is the simulated route's, and wears its tag.
  await expect(who(page).locator('.vb-tag')).toHaveText('Simulated')
  await expect(who(page).locator('[data-who-resource]')).toHaveCount(0)
  await expect(part(page).getByRole('button', { name: 'Hand B2 to Build' })).toBeEnabled()
})

test('where nothing says who builds, only the record’s own transport is shown, and it is not tagged simulated', async ({
  context,
}) => {
  const page = await open(context, 'approved-b2,who-off')
  await expect(who(page)).toContainText('Nothing here says yet which resource will build it.')
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await expect(who(page).locator('[data-who-resource]')).toHaveText('Codex')
  await expect(who(page).locator('[data-who-owner]')).toHaveText('An owner of this project')
  // The record says an owner, Codex and by hand; it names no machine, so none is drawn.
  await expect(who(page).locator('[data-who-place]')).toHaveText('In an owner’s own checkout, by hand')
  await expect(who(page).locator('[data-who-place] svg')).toHaveCount(0)
  await expect(who(page).locator('[data-who-quota]')).toHaveCount(0)
  await expect(who(page)).not.toContainText('Simulated')
})

test('on a phone who builds fits the screen in the approval', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await open(context, 'who-codex-low')
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  const said = who(page, approval)
  await expect(said.locator('[data-who-warning]')).toBeVisible()
  const box = await said.boundingBox()
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
  await context.close()
})

test('on a phone the approval and the report come forward under the design and fit the screen', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await open(context)
  await part(page).getByRole('button', { name: 'Approve B2' }).click()
  await expect(approval(page)).toBeInViewport()
  await approval(page).getByRole('button', { name: 'Approve B2' }).click()
  await part(page).getByRole('button', { name: 'Hand B2 to Build' }).click()
  await openReport(page)
  await expect(report(page)).toBeInViewport()
  await expect(line(page)).toHaveAttribute('data-stage', 'checked', RUN)
  const box = await report(page).boundingBox()
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
  await context.close()
})
