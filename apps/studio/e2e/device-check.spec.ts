import { expect, test, type Page } from '@playwright/test'

// The check before joining (docs/plans/device-check.md): beside Join, «Check audio and video» opens a sheet with the
// camera's picture, a meter that moves with the voice, and the devices to choose; its Join enters the call with them.
// The browser's camera and microphone are stood in for here: a painted canvas and a steady tone, and every request
// for them is recorded. `gum=refuse` turns every request down; `gum=nocamera` and `gum=busy` turn down any that asks for
// video, as the browser does with no camera plugged in or one another app holds (seam #5), until a test frees the
// camera (`checkMedia.camera = null`: the other app closed, or one plugged in). Every name and stream is synthetic.

declare global {
  interface Window {
    checkMedia?: {
      asked: MediaStreamConstraints[]
      stopped: number
      refuse: boolean
      camera: 'nocamera' | 'busy' | null
    }
  }
}

const dock = (page: Page) => page.getByRole('navigation', { name: 'Room controls' })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Check your audio and video' })

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.origin !== 'http://127.0.0.1:5199',
    (route) => route.abort(),
  )
  await page.addInitScript(() => {
    const gum = new URLSearchParams(location.search).get('gum')
    const camera = gum === 'nocamera' || gum === 'busy' ? gum : null
    const media: NonNullable<Window['checkMedia']> = { asked: [], stopped: 0, refuse: gum === 'refuse', camera }
    window.checkMedia = media
    // A request is all or nothing: without its camera, the microphone asked with it is turned down too.
    const turnedDown = (asked?: MediaStreamConstraints) => {
      if (media.refuse) return new DOMException('Permission denied', 'NotAllowedError')
      if (asked?.video && media.camera === 'nocamera')
        return new DOMException('Requested device not found', 'NotFoundError')
      if (asked?.video && media.camera === 'busy')
        return new DOMException('Could not start video source', 'NotReadableError')
      return null
    }
    navigator.mediaDevices.getUserMedia = (asked?: MediaStreamConstraints) => {
      media.asked.push(structuredClone(asked ?? {}))
      const refusal = turnedDown(asked)
      if (refusal) return Promise.reject(refusal)
      const tracks: MediaStreamTrack[] = []
      if (asked?.video) {
        const canvas = document.createElement('canvas')
        canvas.width = 160
        canvas.height = 90
        const paint = canvas.getContext('2d')
        setInterval(() => {
          if (!paint) return
          paint.fillStyle = '#835'
          paint.fillRect(0, 0, 160, 90)
        }, 100)
        tracks.push(...canvas.captureStream(10).getVideoTracks())
      }
      if (asked?.audio) {
        const context = new AudioContext()
        const tone = context.createOscillator()
        const gain = context.createGain()
        gain.gain.value = 0.6
        const out = context.createMediaStreamDestination()
        tone.connect(gain).connect(out)
        tone.start()
        tracks.push(...out.stream.getAudioTracks())
      }
      for (const track of tracks) {
        const stop = track.stop.bind(track)
        track.stop = () => {
          media.stopped += 1
          stop()
        }
      }
      return Promise.resolve(new MediaStream(tracks))
    }
  })
})

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => [...(window.fixture?.unexpected ?? [])])).toEqual([])
})

const lastAsked = (page: Page) => page.evaluate(() => window.checkMedia?.asked.at(-1))
/** The requests for the microphone alone, with no camera. */
const micAlone = (page: Page) => page.evaluate(() => window.checkMedia?.asked.filter((asked) => !asked.video))
const askedCount = (page: Page) => page.evaluate(() => window.checkMedia?.asked.length ?? 0)
/** The camera freed: the app that held it closed, or one plugged in. */
const freeCamera = (page: Page) =>
  page.evaluate(() => {
    if (window.checkMedia) window.checkMedia.camera = null
  })
/** The person back on the page: the window's focus, then the tab shown, as a browser tells of one return. */
const comeBack = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
const plugIn = (page: Page) => page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
/** Two frames: whatever the page was going to draw or ask after the last step has been drawn or asked. */
const settled = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
/** The camera tracks in the sheet's picture. */
const pictureTracks = (page: Page) =>
  sheet(page)
    .locator('video.device-preview-video')
    .evaluate((v: HTMLVideoElement) => (v.srcObject instanceof MediaStream ? v.srcObject.getVideoTracks().length : 0))

test('check · a slow camera leaves the microphone usable and appears when the browser answers', async ({ page }) => {
  await page.clock.install()
  await page.goto('/room.html?devices=slow-camera')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()

  await expect(sheet(page).getByRole('button', { name: 'Camera: Finding…' })).toBeVisible()
  const microphone = sheet(page).getByRole('button', { name: /^Microphone: Default/ })
  await expect(microphone).toBeVisible()
  await microphone.click()
  await sheet(page).getByRole('menuitemradio', { name: 'USB headset' }).click()
  await expect(sheet(page).getByRole('button', { name: 'Microphone: USB headset' })).toBeVisible()

  await page.clock.fastForward(10_000)
  const camera = sheet(page).getByRole('button', { name: /^Camera:/ })
  await expect(camera).toHaveAccessibleName('Camera: Still waiting')
  await expect(sheet(page).getByRole('button', { name: 'Join the room' })).toBeEnabled()

  await camera.click()
  const cameraMenu = sheet(page).getByRole('menu', { name: 'Camera' })
  await expect(cameraMenu.getByRole('menuitem', { name: /Still waiting/ })).toBeFocused()
  await page.clock.fastForward(51_000)
  await expect(camera).toHaveAccessibleName('Camera: FaceTime HD Camera')
  await expect(cameraMenu.getByRole('menuitemradio', { name: 'FaceTime HD Camera' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(cameraMenu.getByRole('menuitemradio', { name: 'Desk camera' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(camera).toHaveAccessibleName('Camera: Desk camera')
  await expect(camera).toBeFocused()
})

test('check · before joining, the camera’s picture, a meter that moves with the voice, and the devices to choose', async ({
  page,
}) => {
  await page.goto('/room.html')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  await expect(sheet(page)).toBeVisible()
  // The camera's picture plays in the sheet.
  const preview = sheet(page).locator('video.device-preview-video')
  await expect
    .poll(() =>
      preview.evaluate((v: HTMLVideoElement) =>
        v.srcObject instanceof MediaStream ? v.srcObject.getVideoTracks().length : 0,
      ),
    )
    .toBe(1)
  // The meter moves with the voice (here a steady tone).
  const meter = sheet(page).getByRole('meter', { name: 'Microphone level' })
  await expect.poll(async () => Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
  // Each device, named; a speaker where the browser can choose one.
  await expect(sheet(page).locator('.device-row-label')).toHaveText(['Microphone', 'Speaker', 'Camera'])
  await sheet(page).getByRole('button', { name: 'Microphone: Default — MacBook Microphone' }).click()
  await page.getByRole('menu', { name: 'Microphone' }).getByRole('menuitemradio', { name: 'USB headset' }).click()
  // The picture and the meter follow the choice.
  await expect.poll(() => lastAsked(page)).toMatchObject({ audio: { deviceId: { ideal: 'usb-mic' } } })
  await expect(sheet(page).getByRole('button', { name: 'Microphone: USB headset' })).toBeVisible()
  // Its Join enters the call with them, and lets the camera and microphone go first.
  const stoppedBefore = await page.evaluate(() => window.checkMedia?.stopped ?? 0)
  await sheet(page).getByRole('button', { name: 'Join the room' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
  expect(await page.evaluate(() => window.checkMedia?.stopped ?? 0)).toBeGreaterThanOrEqual(stoppedBefore + 2)
  expect(await page.evaluate(() => window.fixture?.devicesOnJoin)).toMatchObject({ audioinput: 'usb-mic' })
})

test('check · the microphone and the camera are chosen on the picture, and Join enters with them', async ({ page }) => {
  await page.goto('/room.html')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  const mic = sheet(page).getByRole('button', { name: 'Microphone', exact: true })
  const camera = sheet(page).getByRole('button', { name: 'Camera', exact: true })
  // As the join would start: the microphone as last chosen here (on by default), the camera off.
  await expect(mic).toHaveAttribute('aria-pressed', 'true')
  await expect(camera).toHaveAttribute('aria-pressed', 'false')
  await expect(sheet(page).locator('.device-preview')).toContainText('Your camera is off')
  const meter = sheet(page).getByRole('meter', { name: 'Microphone level' })
  await expect.poll(async () => Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
  // The microphone off rests the meter; the camera on shows its picture. Nothing is asked of the browser again.
  const asked = await page.evaluate(() => window.checkMedia?.asked.length ?? 0)
  await mic.click()
  await expect(mic).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(async () => Number(await meter.getAttribute('aria-valuenow'))).toBe(0)
  await camera.click()
  await expect(camera).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet(page).locator('.device-preview')).not.toContainText('Your camera is off')
  await expect
    .poll(() =>
      sheet(page)
        .locator('video.device-preview-video')
        .evaluate(
          (v: HTMLVideoElement) => v.srcObject instanceof MediaStream && v.srcObject.getVideoTracks()[0]?.enabled,
        ),
    )
    .toBe(true)
  expect(await page.evaluate(() => window.checkMedia?.asked.length ?? 0)).toBe(asked)
  // Join enters muted, with the camera on.
  await sheet(page).getByRole('button', { name: 'Join the room' }).click()
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await expect(dock(page).getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(dock(page).getByRole('button', { name: 'Camera', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('check · where nothing can be kept on this device, the microphone chosen off still joins off', async ({
  page,
}) => {
  // Storage refusing writes: the choice can't be remembered, so the join must carry it (Codex P1 on #361).
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
  })
  await page.goto('/room.html')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Microphone', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Join the room' }).click()
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await expect(dock(page).getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('check · a join that fails keeps the choices for Try again: muted, the camera on', async ({ page }) => {
  // Storage refusing writes, so the retry can't fall back on a kept microphone choice (Codex P1 on #361).
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
  })
  await page.goto('/room.html')
  await page.evaluate(() => window.fixture?.failToken())
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Microphone', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Camera', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Join the room' }).click()
  await dock(page)
    .getByRole('button', { name: /^Try again/ })
    .click()
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await expect(dock(page).getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(dock(page).getByRole('button', { name: 'Camera', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('check · a join from the check that failed with the microphone on keeps «off» chosen since for Try again (fourth review)', async ({
  page,
}) => {
  await page.goto('/room.html')
  await page.evaluate(() => window.fixture?.failToken())
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Join the room' }).click() // the microphone on, as this device chose
  const retry = dock(page).getByRole('button', { name: /^Try again/ })
  await expect(retry).toBeEnabled()
  await page.evaluate(() => localStorage.setItem('sophia.mic.v1', 'off')) // Settings, or another tab, since
  const before = (await page.evaluate(() => [...(window.fixture?.asked ?? [])])).length
  await retry.click()
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await expect(dock(page).getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  const since = (await page.evaluate(() => [...(window.fixture?.asked ?? [])])).slice(before)
  expect(since, 'the microphone stays off, as Join’s tip says').not.toContain('microphone:on')
})

test('check · closed without joining, the camera and the microphone are let go', async ({ page }) => {
  await page.goto('/room.html')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  const meter = sheet(page).getByRole('meter', { name: 'Microphone level' })
  await expect.poll(async () => Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.checkMedia?.stopped ?? 0)).toBeGreaterThanOrEqual(2)
  // Nothing joined.
  await expect(dock(page).getByRole('button', { name: /^Join the room/ })).toBeVisible()
})

test('check · with access refused, it says how to give it, and Join still enters', async ({ page }) => {
  await page.goto('/room.html?gum=refuse')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  await expect(sheet(page).locator('.device-preview')).toHaveText(
    'Allow the camera and microphone in your browser’s site settings to check them here.',
  )
  // A refusal isn't asked again for the microphone alone: a second prompt would nag (seam #5).
  expect(await micAlone(page)).toEqual([])
  // Nor on coming back to the page, or with a device plugged in: it waits for the sheet to open again.
  const asked = await askedCount(page)
  await comeBack(page)
  await plugIn(page)
  await settled(page)
  expect(await askedCount(page)).toBe(asked)
  await sheet(page).getByRole('button', { name: 'Join the room' }).click()
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
})

test('check · with no camera, it says so in one line and checks the microphone alone, the meter moving', async ({
  page,
}) => {
  await page.goto('/room.html?gum=nocamera')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  // One line in the picture's place, a status: no «Your camera is off» under it, no site settings.
  const line = sheet(page).locator('.device-preview p')
  await expect(line).toHaveText('No camera found, so this checks your microphone only.')
  await expect(line).toHaveAttribute('role', 'status')
  // A second request, for the microphone alone, and its voice moves the meter. Once: StrictMode's first run of the
  // sheet, let go before its answer, asks nothing more.
  await expect.poll(() => micAlone(page)).toEqual([{ audio: true }])
  const meter = sheet(page).getByRole('meter', { name: 'Microphone level' })
  await expect.poll(async () => Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
  // The microphone's switch stays on the picture; there is no camera's to press.
  await expect(sheet(page).getByRole('button', { name: 'Microphone', exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Camera', exact: true })).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Join the room' }).click()
  await expect(dock(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
})

test('check · with the camera busy in another app, it says so, names no site settings, and checks the microphone', async ({
  page,
}) => {
  await page.goto('/room.html?gum=busy')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  const line = sheet(page).locator('.device-preview p')
  await expect(line).toHaveText('Another app is using your camera. Close it to see yourself here; you can still join.')
  await expect(sheet(page).locator('.device-preview')).not.toContainText('site settings')
  const meter = sheet(page).getByRole('meter', { name: 'Microphone level' })
  await expect.poll(async () => Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
  expect(await micAlone(page)).toEqual([{ audio: true }])
})

test('check · back from closing the app that held the camera, the line goes and the camera shows, asked for once', async ({
  page,
}) => {
  await page.goto('/room.html?gum=busy')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  const line = sheet(page).locator('.device-preview p[role="status"]')
  const busy = 'Another app is using your camera. Close it to see yourself here; you can still join.'
  await expect(line).toHaveText(busy)
  await expect.poll(() => micAlone(page)).toEqual([{ audio: true }])
  await settled(page)
  // Back while the other app still holds it: asked again, and the line stays, since it is still true.
  await comeBack(page)
  await expect.poll(async () => (await micAlone(page))?.length).toBe(2)
  await expect(line).toHaveText(busy)
  await settled(page)
  // Back once it is closed: the line goes, and the camera's picture and switch are there, as when the sheet opens.
  const asked = await askedCount(page)
  await freeCamera(page)
  await comeBack(page)
  await expect(line).toHaveCount(0)
  await expect.poll(() => pictureTracks(page)).toBe(1)
  await expect(sheet(page).getByRole('button', { name: 'Camera', exact: true })).toBeVisible()
  // One return, heard twice (focus, then the tab shown), asks once.
  await settled(page)
  expect(await askedCount(page)).toBe(asked + 1)
})

test('check · with no camera, one plugged in takes the line’s place with its picture', async ({ page }) => {
  await page.goto('/room.html?gum=nocamera')
  await dock(page).getByRole('button', { name: 'Check audio and video', exact: true }).click()
  const line = sheet(page).locator('.device-preview p[role="status"]')
  await expect(line).toHaveText('No camera found, so this checks your microphone only.')
  await settled(page)
  await freeCamera(page)
  await plugIn(page)
  await expect(line).toHaveCount(0)
  await expect.poll(() => pictureTracks(page)).toBe(1)
  await expect(sheet(page).getByRole('button', { name: 'Camera', exact: true })).toBeVisible()
})
