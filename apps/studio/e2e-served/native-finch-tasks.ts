// Signed Tasks and Explore readback against the normal Vite Studio and the listening disposable A89 API.
import assert from 'node:assert/strict'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as timeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect, type Browser, type Page, type Route } from '@playwright/test'
import type { NativeInteractiveResultReceipt } from '@sophia/contracts'
import { parseNativeInteractiveExploreSession } from '@sophia/contracts/validate'
import { tipSeenAt } from '../e2e/tip-seen.ts'
import { fixtureSessionId, mockApi, v1, v2 } from '../e2e-managed-explore/api-fixture.ts'
import { membership, PROJECT } from '../fixtures/data.ts'

const name = 'Finch test member'

interface Fixture {
  apiOrigin: string
  projectId: string
  title: string
  token: string
  actorId: string
  otherActorId: string
  otherToken: string
  previewOrigin: string
  commit: NativeInteractiveResultReceipt
  revokeSource: () => Promise<void>
}

export type NativeFinchStudioFixture = Pick<Fixture, 'apiOrigin' | 'projectId' | 'token' | 'previewOrigin'> & {
  nativeRevision?: true
}

async function taskRoutes(page: Page, origin: string, fixture: Fixture) {
  const { projectId, title, commit } = fixture
  const project = `${origin}/p/${projectId}`
  const snapshot = `/api/v1/projects/${projectId}/snapshot`
  const responses: string[] = []
  const failures: string[] = []
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (path.startsWith('/api/') || response.status() >= 400) responses.push(`${response.status()} ${path}`)
  })
  page.on('pageerror', (error) => failures.push(error.message.slice(0, 200)))
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('about:blank')
    const freshRead = page
      .waitForResponse(
        (response) => new URL(response.url()).pathname === snapshot && response.request().method() === 'GET',
        { timeout: 30_000 },
      )
      .catch(() => undefined)
    await page.goto(project)
    const snapshotResponse = await freshRead
    if (!snapshotResponse) {
      const shown = (await page.locator('body').innerText()).slice(0, 400)
      throw new Error(
        `No signed snapshot at ${width}px. Page ${new URL(page.url()).pathname}: ${shown}. Responses ${responses.join(', ')}. Errors ${failures.join(', ')}`,
      )
    }
    assert.equal(snapshotResponse.status(), 200)
    const tasks = page
      .getByRole('navigation', { name: 'Project views' })
      .getByRole('link', { name: 'Tasks', exact: true })
    await tasks.click()
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible()
    await expect(page.getByText('Project unavailable', { exact: false })).toHaveCount(0)
    await page.goto(`${project}#todo-${commit.taskId}`)
    await page.reload()
    await expect(page.getByRole('navigation', { name: 'Project views' })).toBeVisible()
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Project unavailable', { exact: false })).toHaveCount(0)
  }
}

async function readNativeExplore(page: Page, { projectId, token, commit }: Fixture) {
  const reply = await page.evaluate(
    async ({ modulePath, id, sessionId, memberToken }) => {
      const module: unknown = await import(modulePath)
      if (
        !module ||
        typeof module !== 'object' ||
        !('getExploreSession' in module) ||
        typeof module.getExploreSession !== 'function'
      )
        throw new Error('Explore client did not load')
      const session: unknown = await Reflect.apply(module.getExploreSession, undefined, [
        { projectId: id, token: memberToken },
        sessionId,
        new AbortController().signal,
      ])
      return session
    },
    {
      modulePath: '/src/api/managed-explore.ts',
      id: projectId,
      sessionId: commit.result.sessionId,
      memberToken: token,
    },
  )
  const result = parseNativeInteractiveExploreSession(reply)
  assert.equal(result.runId, commit.runId)
  assert.equal(result.selectedDirectionId, commit.result.directionId)
  assert.equal(result.versions.length, 1)
  const [version] = result.versions
  assert.ok(version)
  assert.equal(version.id, commit.result.versionId)
  assert.equal(version.manifestSha256, commit.result.manifestSha256)
}

function callExploreView(page: Page, actionName: string, args: unknown) {
  return page.evaluate(
    async (input) => {
      const module: unknown = await import(input.modulePath)
      if (!module || typeof module !== 'object') throw new Error('Explore view did not load')
      const action: unknown = Reflect.get(module, input.actionName)
      if (typeof action !== 'function') throw new Error('Explore test action did not load')
      const reply: unknown = await Reflect.apply(action, undefined, [input.args])
      return reply
    },
    { modulePath: '/e2e-served/native-finch-explore-view.tsx', actionName, args },
  )
}

function exploreMount(page: Page, { projectId, previewOrigin, commit }: Fixture) {
  const { sessionId } = commit.result
  return (member: string, credential: string, version: string) =>
    callExploreView(page, 'mountAddressedExplore', {
      projectId,
      sessionId,
      versionId: version,
      actorId: member,
      token: credential,
      contentOrigin: previewOrigin,
    })
}

async function checkAddressLoading(page: Page, path: string, mount: () => Promise<unknown>) {
  const pattern = new RegExp(path + '$', 'u')
  const allowRead = Promise.withResolvers<void>()
  const hold = async (route: Route) => {
    await allowRead.promise
    await route.continue()
  }
  await page.route(pattern, hold)
  try {
    await mount()
    const view = page.getByRole('complementary', { name: 'Explore workspace' })
    await expect(view.getByRole('heading', { name: 'Explore', exact: true })).toBeVisible()
    await expect(view.getByText('Opening Explore…', { exact: true })).toBeVisible()
  } finally {
    allowRead.resolve()
    await page.unroute(pattern, hold)
  }
}

/** Exact address behavior via the real view component, independently of the outer route's navigation. */
async function addressedExplore(page: Page, fixture: Fixture) {
  const { projectId, actorId, token, otherActorId, otherToken, commit } = fixture
  const { sessionId, versionId, manifestSha256, entrySha256 } = commit.result
  const mount = exploreMount(page, fixture)
  const sessionPath = `/api/v1/projects/${projectId}/explore/sessions/${sessionId}`
  const permitPath = `${sessionPath}/versions/${versionId}/feedback/preview-permits`
  const permits: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('/preview-permits')) permits.push(path)
  })
  const versionRegion = page.getByRole('region', { name: 'Prototype version 1', exact: true })
  const opensExact = () =>
    page.waitForResponse(
      (response) => new URL(response.url()).pathname === permitPath && response.request().method() === 'POST',
    )
  const opened = opensExact()
  await mount(actorId, token, versionId)
  const response = await opened
  assert.equal(response.status(), 200)
  const permit: unknown = await response.json()
  assert.ok(permit && typeof permit === 'object')
  assert.equal(Reflect.get(permit, 'versionId'), versionId)
  assert.equal(Reflect.get(permit, 'manifestSha256'), manifestSha256)
  assert.equal(Reflect.get(permit, 'entrySha256'), entrySha256)
  await expect(versionRegion).toBeVisible()

  await mount(actorId, token, randomUUID())
  await expect(page.getByText('This prototype version is unavailable.', { exact: true })).toBeVisible()
  await expect(versionRegion).toHaveCount(0)
  assert.deepEqual(permits, [permitPath])

  const selected = opensExact()
  await page.getByRole('button', { name: 'Open v1 · Latest' }).click()
  assert.equal((await selected).status(), 200)
  await expect(versionRegion).toBeVisible()
  await checkAddressLoading(page, sessionPath, () => mount(otherActorId, otherToken, versionId))
  await expect(page.getByRole('heading', { name: 'Explore', exact: true })).toBeVisible()
  await expect(page.getByText('This Explore session is unavailable.', { exact: true })).toBeVisible()
  await expect(versionRegion).toHaveCount(0)
  assert.deepEqual(permits, [permitPath, permitPath])
}

function sessionPattern(path: string) {
  return new RegExp(path + '$', 'u')
}

function checkSession(page: Page, path: string, trigger: () => Promise<unknown>) {
  return Promise.all([page.waitForResponse((response) => new URL(response.url()).pathname === path), trigger()]).then(
    ([response]) => response.status(),
  )
}

function failNextSessionRead(page: Page, path: string, status: number) {
  return page.route(sessionPattern(path), (route) => route.fulfill({ status, body: 'Synthetic read failure' }), {
    times: 1,
  })
}

async function startSessionAccessCheck(browser: Browser, origin: string, fixture: Fixture, width: number) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  await page.route('https://**/*', (route) => route.abort())
  await page.goto(origin)
  const { projectId, actorId, token, previewOrigin, commit } = fixture
  const { sessionId, versionId } = commit.result
  const address = { projectId, sessionId, versionId, actorId, token, contentOrigin: previewOrigin }
  const path = `/api/v1/projects/${projectId}/explore/sessions/${sessionId}`
  const preview = page.getByRole('region', { name: 'Prototype version 1', exact: true })
  const unavailable = page.getByText('This Explore session is unavailable.', { exact: false })
  const refresh = () => callExploreView(page, 'refreshAddressedExplore', address)
  const retry = () => page.getByRole('button', { name: 'Check again', exact: true }).click()
  assert.equal(await checkSession(page, path, () => callExploreView(page, 'mountAddressedExplore', address)), 200)
  await expect(preview).toBeVisible()

  await failNextSessionRead(page, path, 503)
  assert.equal(await checkSession(page, path, refresh), 503)
  await expect(page.getByText('Checking Explore status.', { exact: false })).toBeVisible()
  await expect(preview).toBeVisible()

  await failNextSessionRead(page, path, 404)
  assert.equal(await checkSession(page, path, retry), 404)
  await expect(unavailable).toBeVisible()
  await expect(preview).toHaveCount(0)

  await failNextSessionRead(page, path, 503)
  assert.equal(await checkSession(page, path, retry), 503)
  await expect(unavailable).toBeVisible()
  await expect(preview).toHaveCount(0)

  assert.equal(await checkSession(page, path, retry), 200)
  await expect(preview).toBeVisible()
  await expect(unavailable).toHaveCount(0)
  return { page, path, refresh, retry, preview, unavailable }
}

async function delayAuthorizedSessionRead({
  page,
  path,
  refresh,
}: Awaited<ReturnType<typeof startSessionAccessCheck>>) {
  const captured = Promise.withResolvers<number>()
  const resend = Promise.withResolvers<void>()
  const finished = Promise.withResolvers<void>()
  await page.route(
    sessionPattern(path),
    async (route) => {
      try {
        const response = await route.fetch()
        captured.resolve(response.status())
        await resend.promise
        // The newer read should abort this route. Deliver its old bytes if the browser still accepts them.
        await route.fulfill({ response }).catch(() => undefined)
      } catch (error) {
        captured.reject(error)
      } finally {
        finished.resolve()
      }
    },
    { times: 1 },
  )
  const requested = refresh()
  assert.equal(await captured.promise, 200)
  return async () => {
    resend.resolve()
    await Promise.all([finished.promise, requested])
  }
}

async function sessionOnlyRevocation(browser: Browser, origin: string, fixture: Fixture) {
  const desktop = await startSessionAccessCheck(browser, origin, fixture, 1440)
  const mobile = await startSessionAccessCheck(browser, origin, fixture, 390)
  const tabs = [desktop, mobile]
  const delayed = await Promise.all(tabs.map(delayAuthorizedSessionRead))
  try {
    await fixture.revokeSource()
    for (const { page, path, refresh, preview, unavailable } of tabs) {
      assert.equal(await checkSession(page, path, refresh), 404)
      await expect(unavailable).toBeVisible()
      await expect(preview).toHaveCount(0)
      const snapshot = await page.request.get(`${origin}/api/v1/projects/${fixture.projectId}/snapshot`, {
        headers: { authorization: `Bearer ${fixture.token}` },
      })
      assert.equal(snapshot.status(), 200)
    }
  } finally {
    await Promise.all(delayed.map((release) => release()))
  }
  for (const { page, path, retry, preview, unavailable } of tabs) {
    await failNextSessionRead(page, path, 503)
    assert.equal(await checkSession(page, path, retry), 503)
    await expect(unavailable).toBeVisible()
    await expect(preview).toHaveCount(0)
    assert.equal(await checkSession(page, path, retry), 404)
    await expect(preview).toHaveCount(0)
  }
}

async function historicalKeyboard(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('http://localhost:5277/**', (route) => route.abort())
  await mockApi(page, { existingVersions: true })
  const address = {
    projectId: PROJECT,
    sessionId: fixtureSessionId,
    versionId: v2.id,
    actorId: membership.actorId,
    token: 'synthetic-founder',
    contentOrigin: 'http://localhost:5277',
  }
  const draft = 'Keep this draft on the first version.'
  await callExploreView(page, 'versionDraft', { address, version: v1, text: draft })
  await callExploreView(page, 'mountAddressedExplore', address)
  await expect(page.getByRole('heading', { name: 'Prototype v2', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Open v1', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Prototype v1', exact: true })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Feedback on v1', exact: true })).toHaveValue(draft)
  assert.equal(await callExploreView(page, 'versionDraft', { address, version: v1 }), draft)
  await page.getByRole('button', { name: 'Open v2 · Latest' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Prototype v2', exact: true })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Feedback on v2', exact: true })).toHaveValue('')
  await page.getByRole('button', { name: 'Open v1', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Prototype v1', exact: true })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Feedback on v1', exact: true })).toHaveValue(draft)
}

function startStudio(
  { apiOrigin, projectId, token, previewOrigin, nativeRevision }: NativeFinchStudioFixture,
  openExplore: boolean,
) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
  const child = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', '0', '--strictPort'], {
    cwd: root,
    env: {
      ...process.env,
      SOPHIA_API_ORIGIN: apiOrigin,
      VITE_API_URL: '',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      VITE_SOPHIA_TASKS: '1',
      VITE_SOPHIA_NATIVE_INTERACTIVE_REVISION: nativeRevision ? '1' : '',
      ...(openExplore ? { VITE_SOPHIA_MANAGED_EXPLORE: '1', VITE_SOPHIA_PREVIEW_ORIGIN: previewOrigin } : {}),
      VITE_DEV_PROJECT_ID: projectId,
      VITE_DEV_IDENTITIES: JSON.stringify([{ name, role: 'editor', token }]),
    },
  })
  child.stderr.resume()
  return child
}

async function studioOrigin(child: ChildProcessWithoutNullStreams) {
  let startup = ''
  for await (const chunk of child.stdout.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
    startup = (startup + String(chunk)).slice(-2048)
    const address = /http:\/\/127\.0\.0\.1:\d+/u.exec(startup)?.[0]
    if (address) return address
  }
  throw new Error('The local Studio process exited before listening')
}

async function closeStudio(child: ChildProcessWithoutNullStreams) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const stopped = once(child, 'exit')
  child.kill()
  await stopped
}

export async function withNativeFinchStudio<T>(
  executablePath: string,
  fixture: NativeFinchStudioFixture,
  exercise: (browser: Browser, origin: string) => Promise<T>,
  openExplore = false,
) {
  const browser = await chromium.launch({ executablePath })
  const studio = startStudio(fixture, openExplore)
  try {
    const origin = await Promise.race([studioOrigin(studio), timeout(15_000, '', { ref: false })])
    if (!origin) throw new Error('The local Studio process did not listen')
    return await exercise(browser, origin)
  } finally {
    await Promise.all([browser.close(), closeStudio(studio)])
  }
}

export function setNativeFinchTestIdentity(page: Page, origin: string) {
  return page.addInitScript(
    ({ allowedOrigin, identity }) => {
      if (location.origin === allowedOrigin) sessionStorage.setItem('sophia.dev.identity', identity)
    },
    { allowedOrigin: origin, identity: name },
  )
}

export function exerciseNativeFinchTasks(executablePath: string, fixture: Fixture) {
  return withNativeFinchStudio(executablePath, fixture, async (browser, origin) => {
    const page = await browser.newPage({ storageState: tipSeenAt(origin) })
    await page.route('https://**/*', (route) => route.abort())
    await setNativeFinchTestIdentity(page, origin)
    await taskRoutes(page, origin, fixture)
    await readNativeExplore(page, fixture)
    await addressedExplore(page, fixture)
    await historicalKeyboard(page)
    await sessionOnlyRevocation(browser, origin, fixture)
    return {
      signedStudioTasksWidths: [1440, 390],
      addressedReload: true,
      exactExploreSession: true,
      addressedExplore: true,
      historicalKeyboardFocus: true,
      exactHistoricalDraft: true,
      sourceOnlyRevocationWidths: [1440, 390],
      inconclusiveRetryStaysClosed: true,
      canceledOldSuccessStaysClosed: true,
      currentAuthorizedReadReopens: true,
    }
  })
}
