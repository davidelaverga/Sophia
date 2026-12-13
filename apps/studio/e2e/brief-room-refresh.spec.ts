import { expect, test, type Page } from '@playwright/test'
import type { MissionDecision, MissionEntry } from '@sophia/contracts'

const projectId = '00000000-0000-4000-8000-0000000000aa'
const decisionId = '00000000-0000-4000-8000-0000000000ad'
const saver = '00000000-0000-4000-8000-0000000000a1'
const author = '00000000-0000-4000-8000-0000000000a2'
const at = '2026-10-02T00:00:00.000Z'
const sha256 = 'a'.repeat(64)

function note(id: string, text: string): MissionEntry {
  return {
    id,
    kind: 'observation',
    epistemic: 'reported',
    state: 'current',
    text,
    textKind: 'member_text',
    authoredBy: 'member',
    actorId: saver,
    origin: 'studio',
    exchangeId: null,
    inputEpoch: null,
    relatedEntryId: null,
    supersedesEntryId: null,
    supersededById: null,
    goalId: null,
    decisionId: null,
    sourceId: id,
    sha256,
    ledgerRevision: 1,
    observedAt: at,
    recordedAt: at,
    changedAt: null,
    roomOrigin: {
      projectId,
      contributionId: id,
      revision: 1,
      sourceId: id,
      sha256,
      authorId: author,
      authorName: 'Room Author',
      state: 'current',
    },
  }
}

const firstId = '00000000-0000-4000-8000-000000000010'
const selectedNotes = [
  note(firstId, 'First Room evidence'),
  note('00000000-0000-4000-8000-000000000011', 'Second Room evidence'),
]
const decision: MissionDecision = {
  id: decisionId,
  revision: 2,
  kind: 'mission',
  state: 'accepted',
  statement: 'Accepted direction',
  purpose: null,
  destination: null,
  origin: null,
  textKind: 'member_text',
  proposedBy: saver,
  proposedVia: 'studio',
  createdAt: at,
  baseMissionRevision: 1,
  stale: false,
  supersedesDecisionId: null,
  supportingEntryIds: selectedNotes.map(({ id }) => id),
  decidedBy: saver,
  decidedAt: at,
  decidedVia: 'studio',
  sourceId: decisionId,
  sha256,
}

async function roomNotes(page: Page, ordinary?: MissionEntry) {
  await page.evaluate(
    ({ entries, accepted }) => {
      const fetch = window.fetch
      window.fetch = async (input, init) => {
        const result = await fetch(input, init)
        const path = new URL(input instanceof Request ? input.url : input.toString(), location.href).pathname
        if (!path.endsWith('/mission') || init?.method !== 'GET') return result
        const seen = Number(sessionStorage.getItem(`test.brief.status.${result.status}`) ?? 0)
        sessionStorage.setItem(`test.brief.status.${result.status}`, String(seen + 1))
        if (!result.ok) return result
        if (sessionStorage.getItem('test.brief.defer-success') === 'yes') {
          sessionStorage.setItem('test.brief.deferred', 'yes')
          await new Promise<void>((resolve) =>
            window.addEventListener('test-release-older-brief', () => resolve(), { once: true }),
          )
          sessionStorage.removeItem('test.brief.defer-success')
          sessionStorage.setItem('test.brief.deferred', 'released')
        }
        const current: unknown = await result.json()
        if (typeof current !== 'object' || current === null) return Response.json(current)
        const withdrawn = sessionStorage.getItem('test.room-note-withdrawn')
        const history = entries
          .filter((entry) => entry.id === withdrawn)
          .map((entry) => ({
            ...entry,
            state: 'withdrawn',
            text: null,
            sha256: null,
            roomOrigin: { ...entry.roomOrigin, state: 'unavailable', sha256: null },
          }))
        return Response.json({
          ...current,
          decided: [accepted],
          entries: entries
            .filter((entry) => entry.id !== withdrawn)
            .map((entry) =>
              entry.roomOrigin
                ? entry
                : {
                    ...entry,
                    text: sessionStorage.getItem('test.brief.authorized-note') ?? entry.text,
                  },
            ),
          history,
        })
      }
      window.fixture?.bumpTask('', null, true)
    },
    { entries: ordinary ? [...selectedNotes, ordinary] : selectedNotes, accepted: decision },
  )
}

async function newCursor(page: Page, held: boolean) {
  await page.evaluate((hold) => {
    window.fixture?.holdMission(hold)
    window.fixture?.bumpTask('', null, true)
  }, held)
}

test('Room note refresh preserves the checked IDs and draft until availability is confirmed @phone', async ({
  page,
}) => {
  await page.goto('/room.html?call=on')
  await page.getByRole('button', { name: 'Brief', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit brief', exact: true })).toBeVisible()
  await roomNotes(page)
  const brief = page.getByRole('tabpanel', { name: 'Brief' })
  const checking = brief.getByRole('status').filter({ hasText: 'Checking supporting Room notes' })
  const notes = brief.getByRole('group', { name: 'Supporting Room notes' })
  const draft = brief.getByRole('textbox', { name: 'Brief', exact: true })
  const save = brief.getByRole('button', { name: 'Save brief', exact: true })
  const remove = brief.getByRole('button', { name: 'Remove unavailable notes', exact: true })
  await expect(
    brief.getByText('Rests on 2 notes: Room message by Room Author, Room message by Room Author.'),
  ).toBeVisible()
  await brief.getByRole('button', { name: 'Edit brief', exact: true }).click()
  await draft.fill('Keep this exact draft.')
  await notes.getByRole('checkbox', { name: /First Room evidence/ }).check()
  await notes.getByRole('checkbox', { name: /Second Room evidence/ }).check()

  await newCursor(page, true)
  await expect(checking).toBeVisible()
  await expect(brief.getByText(/Room message by Room Author · Revision 1 · Saved by/)).toHaveCount(2)
  await expect(brief.getByText(/First Room evidence|Second Room evidence/)).toHaveCount(0)
  await expect(notes.getByRole('checkbox', { checked: true })).toHaveCount(2)
  await expect(remove).toHaveCount(0)
  await save.press('Enter')
  await expect(save).toBeDisabled()
  await expect(draft).toHaveValue('Keep this exact draft.')
  await page.evaluate(() => window.fixture?.holdMission(false))
  await expect(notes.getByRole('checkbox', { name: /First Room evidence/ })).toBeChecked()
  await expect(notes.getByRole('checkbox', { name: /Second Room evidence/ })).toBeChecked()
  await expect(save).toBeEnabled()

  await page.evaluate(() => window.fixture?.failMission(true))
  await newCursor(page, false)
  await expect(brief.getByRole('status').filter({ hasText: 'Couldn’t check supporting Room notes' })).toBeVisible({
    timeout: 15_000,
  })
  await expect(remove).toHaveCount(0)
  await expect(draft).toHaveValue('Keep this exact draft.')
  await expect(notes.getByRole('checkbox', { checked: true })).toHaveCount(2)

  await page.evaluate((id) => {
    sessionStorage.setItem('test.room-note-withdrawn', id)
    window.fixture?.failMission(false)
    window.fixture?.holdMission(true)
  }, firstId)
  await brief.getByRole('button', { name: 'Retry brief' }).press('Enter')
  await expect(checking).toBeVisible()
  await expect(remove).toHaveCount(0)
  await page.evaluate(() => window.fixture?.holdMission(false))
  await expect(remove).toBeVisible()
  await expect(brief.getByText(/Room message unavailable/)).toBeVisible()
  await remove.press('Enter')
  await expect(remove).toHaveCount(0)
  await expect(notes.getByRole('checkbox', { name: /Second Room evidence/ })).toBeChecked()
  await expect(draft).toHaveValue('Keep this exact draft.')
  await expect(save).toBeEnabled()
})

const ordinaryBefore = 'Ordinary note before access was removed.'
const ordinaryAfter = 'Ordinary note from the newly authorized read.'
const oldDraft = 'A draft from before the permission changed.'

for (const viewport of ['', ' @phone']) {
  test(`a Brief stays hidden after access is denied until a fresh read succeeds${viewport}`, async ({ page }) => {
    await page.goto('/room.html?call=on')
    await page.getByRole('button', { name: 'Brief', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Edit brief', exact: true })).toBeVisible()
    const ordinary = note('00000000-0000-4000-8000-000000000012', ordinaryBefore)
    delete ordinary.roomOrigin
    await roomNotes(page, ordinary)
    const brief = page.getByRole('tabpanel', { name: 'Brief' })
    const edit = brief.getByRole('button', { name: 'Edit brief', exact: true })
    const draft = brief.getByRole('textbox', { name: 'Brief', exact: true })
    const denied = brief.getByRole('status').filter({ hasText: 'You don’t have access to this Brief.' })
    await expect(brief.getByText(ordinaryBefore, { exact: true })).toBeVisible()
    await expect(brief.getByText(/Room message by Room Author · Revision 1 · Saved by/)).toHaveCount(2)
    await edit.click()
    await draft.fill(oldDraft)
    await brief.getByRole('checkbox', { name: /First Room evidence/ }).check()
    await page.evaluate(() => sessionStorage.setItem('test.brief.defer-success', 'yes'))
    await newCursor(page, false)
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test.brief.deferred'))).toBe('yes')

    await page.evaluate(() => window.fixture?.refuseMission(true))
    await newCursor(page, false)
    await expect(denied).toBeVisible()
    await expect(draft).toHaveCount(0)

    await page.evaluate(() => {
      window.fixture?.refuseMission(false)
      window.fixture?.failMission(true)
    })
    await newCursor(page, false)
    await expect
      .poll(() => page.evaluate(() => Number(sessionStorage.getItem('test.brief.status.503') ?? 0)))
      .toBeGreaterThan(0)
    await expect(denied).toBeVisible()
    await expect(brief.getByText(/Ordinary note before access|Room Author|Fixture direction/)).toHaveCount(0)
    await expect(edit).toHaveCount(0)
    await page.evaluate(() => window.dispatchEvent(new Event('test-release-older-brief')))
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test.brief.deferred'))).toBe('released')
    await expect(denied).toBeVisible()
    await expect(brief.getByText(/Ordinary note before access|Room Author|Fixture direction/)).toHaveCount(0)

    const readsBefore = await page.evaluate(() => Number(sessionStorage.getItem('test.brief.status.200') ?? 0))
    await page.evaluate((words) => {
      window.fixture?.holdMission(true)
      window.fixture?.failMission(false)
      sessionStorage.setItem('test.brief.authorized-note', words)
      window.fixture?.bumpTask('', null, true)
    }, ordinaryAfter)
    await expect(denied).toBeVisible()
    await expect(brief.getByText(ordinaryAfter)).toHaveCount(0)
    await page.evaluate(() => window.fixture?.holdMission(false))
    await expect
      .poll(() => page.evaluate(() => Number(sessionStorage.getItem('test.brief.status.200') ?? 0)))
      .toBeGreaterThan(readsBefore)
    await expect(brief.getByText(ordinaryAfter, { exact: true })).toBeVisible()
    await expect(denied).toHaveCount(0)
    await expect(brief.getByText(ordinaryBefore, { exact: true })).toHaveCount(0)
    await edit.click()
    await expect(draft).not.toHaveValue(oldDraft)
    await expect(brief.getByRole('checkbox', { checked: true })).toHaveCount(0)
  })

  test(`a later Brief refusal supersedes a pending recovery read${viewport}`, async ({ page }) => {
    await page.goto('/room.html?call=on')
    await page.getByRole('button', { name: 'Brief', exact: true }).click()
    const brief = page.getByRole('tabpanel', { name: 'Brief' })
    const edit = brief.getByRole('button', { name: 'Edit brief', exact: true })
    const denied = brief.getByRole('status').filter({ hasText: 'You don’t have access to this Brief.' })
    await expect(edit).toBeVisible()
    await roomNotes(page)
    await expect(brief.getByText('First Room evidence', { exact: true })).toBeVisible()
    const readsWith = (status: number) =>
      page.evaluate((code) => Number(sessionStorage.getItem(`test.brief.status.${code}`) ?? 0), status)

    await page.evaluate(() => window.fixture?.refuseMission(true))
    await newCursor(page, false)
    await expect(denied).toBeVisible()
    // Let the first read in the denied generation finish before starting the overlapping checks.
    await expect.poll(() => readsWith(403)).toBeGreaterThanOrEqual(2)
    await page.evaluate(() => {
      window.fixture?.refuseMission(false)
      sessionStorage.setItem('test.brief.defer-success', 'yes')
    })
    await newCursor(page, false)
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test.brief.deferred'))).toBe('yes')

    const refusalsBefore = await readsWith(403)
    await page.evaluate(() => window.fixture?.refuseMission(true))
    await newCursor(page, false)
    await expect.poll(() => readsWith(403)).toBeGreaterThan(refusalsBefore)
    await page.evaluate(() => {
      window.fixture?.refuseMission(false)
      window.fixture?.failMission(true)
    })
    await newCursor(page, false)
    await expect.poll(() => readsWith(503)).toBeGreaterThan(0)
    await page.evaluate(() => window.dispatchEvent(new Event('test-release-older-brief')))
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test.brief.deferred'))).toBe('released')

    // Draw the next loading state with the old success already delivered, but no current success yet.
    await page.evaluate(() => {
      window.fixture?.holdMission(true)
      window.fixture?.failMission(false)
      window.fixture?.bumpTask('', null, true)
    })
    await expect(denied).toBeVisible()
    await expect(edit).toHaveCount(0)
    await expect(brief.getByText(/Room Author|First Room evidence/)).toHaveCount(0)

    await page.evaluate(() => window.fixture?.holdMission(false))
    await expect(brief.getByText('First Room evidence', { exact: true })).toBeVisible()
    await expect(edit).toBeVisible()
    await expect(denied).toHaveCount(0)
  })
}
