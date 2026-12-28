import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'

import { digest } from '../../../renderers/web/deck/outline.ts'
const { chromium, expect } = createRequire(resolve('apps/studio/package.json'))('@playwright/test')
export async function exercise(env) {
  const {
    out,
    web,
    served,
    bridge,
    receipts,
    trial: { title, brief, edit },
  } = env
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: !process.argv.includes('--review'),
    args: ['--disable-background-networking'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
    page.setDefaultTimeout(25000)
    await page.route(
      (url) => url.origin !== web,
      (r) => r.abort(),
    )
    await page.addInitScript(() => sessionStorage.setItem('sophia.dev.identity', 'Davide'))
    page.on('pageerror', (err) => console.warn('page error', err.name, err.message.slice(0, 125)))
    const calls = [],
      trace = []
    const record = (action, data = {}) => trace.push({ at: new Date().toISOString(), action, ...data })
    const scoped = (path) => {
      const [, , project, conversation, message, sha] = path.split('/')
      return { project: digest(project), conversation: digest(conversation), message: digest(message), sha }
    }
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname
      if (path.startsWith('/api/v1/') && path.includes('conversations'))
        record('conversation API', { method: r.request().method(), status: r.status(), path: digest(path) })
      if (r.url().includes('/__local_slides/'))
        record('slide adapter', { method: r.request().method(), status: r.status(), ...scoped(path) })
      if (r.url().includes('/__local_slides/'))
        calls.push({ path: new URL(r.url()).pathname, status: r.status(), method: r.request().method() })
    })
    const ui = page.getByRole('region', { name: 'Open conversation' })
    const list = page.getByRole('region', { name: 'All conversations' })
    const field = ui.getByRole('textbox', { name: 'Continue this conversation' })
    const button = (name) => ui.getByRole('button', { name, exact: true })
    const open = () => list.getByText(title, { exact: true }).click()
    const download = async (v, again = false) => {
      const pending = page.waitForEvent('download')
      await button('Download PowerPoint · v' + v).click()
      const file = await pending
      const path = join(out, (again ? 'reopened-' : 'return-') + v + '.pptx')
      await file.saveAs(path)
      assert.equal(digest(read(path)), receipts[v - 1].sha)
      record('browser download', { v, again, sha: digest(read(path)) })
    }
    async function start(title) {
      await list.getByRole('button', { name: 'New conversation' }).click()
      const form = page.getByRole('form', { name: 'New conversation' })
      await form.getByRole('textbox', { name: 'Question' }).fill(title)
      await form.getByRole('radio', { name: 'Message team' }).check()
      await form.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(field).toBeVisible()
    }
    const send = async (text) => {
      await field.fill(text)
      await ui.getByRole('radio', { name: 'Message team' }).check()
      await field.press('Enter')
      await expect(ui.locator('.conv-messages > li').last()).toContainText(text)
    }
    try {
      await page.goto(web + '/p/' + served.project.projectId + '/conversations')
      await start(title)
      await field.fill(brief)
      await expect(button('Save and ask slide specialist')).toBeVisible()
      await page.screenshot({ path: join(out, 'composer.png') })
      await expect(ui.getByText('Project message · ' + (env.live ? 'live' : 'simulated') + ' provider')).toBeVisible()
      const submitted = page.waitForResponse(
        (r) => r.url().includes('/__local_slides/') && r.request().method() === 'POST',
        { timeout: env.live ? 620000 : 75000 },
      )
      await button('Save and ask slide specialist').click()
      assert.equal((await submitted).status(), 200)

      await expect(button('Download PowerPoint · v1')).toBeVisible({ timeout: env.live ? 620000 : 75000 })
      await download(1)
      await page.screenshot({ path: join(out, 'draft.png') })
      console.log('Draft returned to saved message')
      await field.fill(edit)
      await page.screenshot({ path: join(out, 'edit.png') })
      const revised = page.waitForResponse(
        (r) => r.url().includes('/__local_slides/') && r.request().method() === 'POST',
        { timeout: env.live ? 620000 : 75000 },
      )
      await button('Save and ask slide specialist').click()
      assert.equal((await revised).status(), 200)
      await expect(button('Download PowerPoint · v2')).toBeVisible({ timeout: env.live ? 620000 : 75000 })
      await download(2)
      record('reload')
      await page.reload()
      await open()
      for (const n of [1, 2]) await expect(button('Download PowerPoint · v' + n)).toHaveCount(1)
      await page.screenshot({ path: join(out, 'reopened.png') })
      console.log('Two revisions on reload')
      await download(1, true)
      await download(2, true)
      assert.equal(receipts.length, 2)
      const [a, b] = receipts
      for (const key of ['project', 'actor', 'conversation', 'goal', 'goalRevision', 'epoch', 'deck'])
        assert.equal(a[key], b[key])
      assert.notEqual(a.operation, b.operation)
      assert.notEqual(a.message, b.message)
      assert.equal(b.parent, a.revision)
      assert.notEqual(b.sha, a.sha)
      const paths = calls.filter((c) => c.method === 'POST' && c.status === 200).map((c) => c.path)
      assert.equal(paths.length, 2)
      const replay = async (path, parent, method = 'POST', user = env.dev) => {
        const res = await page.request.fetch(web + path, {
          method,
          headers: { 'X-Local-Slides': 'v1', authorization: 'Bearer ' + user.token },
          ...(method === 'POST' ? { data: { parent } } : {}),
        })
        record('adverse check', {
          ...scoped(path),
          status: res.status(),
          method,
          parent,
          actor: user === env.dev ? 'owner' : 'other',
        })
        return res.status()
      }
      assert.equal(await replay(paths[1], a.revision), 200)
      assert.equal(await replay(paths[1], '0'.repeat(64)), 409)
      assert.equal(await replay(paths[0] + '/' + b.sha, null, 'GET'), 409)
      assert.equal(
        await replay(
          paths[1],
          null,
          'GET',
          served.identities.find((x) => x.name === 'Luis'),
        ),
        409,
      )
      await start('A separate fictional rehearsal')
      await expect(ui.getByText('Download PowerPoint', { exact: false })).toHaveCount(0)
      await send(brief)
      await expect(button('Create slides with Sophia')).toBeVisible()
      const other = calls.findLast((x) => x.method === 'GET' && x.status === 200).path
      assert.notEqual(other.split('/')[3], paths[0].split('/')[3])
      assert.equal(await replay(other + '/' + a.sha, null, 'GET'), 409)
      await open()
      await expect(button('Download PowerPoint · v2')).toHaveCount(1)
      assert.equal(bridge.events.length, 2)
      assert.equal(receipts.length, 2)
      for (const [i, path] of paths.entries()) {
        const { project, conversation, message } = scoped(path)
        assert.equal(receipts[i].project, project)
        assert.equal(receipts[i].conversation, conversation)
        assert.equal(receipts[i].message, message)
      }
      write(
        join(out, 'proof.json'),
        JSON.stringify(
          {
            trace,
            receipts,
            bridge: bridge.events,
            checks: [
              'reload',
              'duplicate',
              'stale parent',
              'wrong file',
              'other actor',
              'other conversation',
              'original download',
            ],
            commit: env.commit,
            mode: 'real Studio and API, fixture bridge service, installed role, ' + bridge.events[0].provider,
            policy: env.policySHA,
          },
          null,
          2,
        ),
      )
      if (process.argv.includes('--review')) {
        console.log('Review both versions. Close the Chrome tab to stop.')
        await page.waitForEvent('close', { timeout: 0 })
      }
    } catch (err) {
      await page.screenshot({ path: join(out, 'failure.png') })
      console.warn(
        'browser stopped',
        calls.map((c) => [c.method, c.status]),
        (await ui.textContent({ timeout: 500 }).catch(() => ''))?.slice(-380),
      )
      throw err
    }
  } finally {
    await browser.close()
  }
}
