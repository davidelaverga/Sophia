// The Violet pilot's look (VP-01, fixtures/next-look.html): the field, Sophia's light and three cards, the primary
// pill in ink (Davide's choice over violet, 16 December 2026). Measured, not judged: contrast with e2e/contrast.ts, pill sizes, equal widths, reduced motion.
// e2e/contrast.ts composites background colours only, so it sees the field's flat base and not its gradients or the
// light. The words that sit straight on the field are therefore also measured against the pixels really drawn.
// That the generated CSS is current is checked by src/next/theme/tokens.test.ts (node:test), not here.
import { expect, test, type Page } from '@playwright/test'
import { contrastOf, lowContrast } from './contrast.ts'

const PAGE = '/next-look.html'
const CARDS = ['pill', 'tiles', 'action'] as const

async function open(page: Page, query = '') {
  await page.goto(`${PAGE}${query}`)
  await expect(page.locator('[data-next] [data-card]')).toHaveCount(3, { timeout: 15_000 })
}

/** The widths of the action card's two pills: secondary, then primary. Fails unless both are there. */
async function pillWidths(page: Page): Promise<[number, number]> {
  const widths = await page
    .locator('[data-card="action"] .vn-pill')
    .evaluateAll((pills) => pills.map((p) => p.getBoundingClientRect().width))
  expect(widths).toHaveLength(2)
  const [second = Number.NaN, primary = Number.NaN] = widths
  expect(second).toBeGreaterThan(40)
  expect(primary).toBeGreaterThan(40)
  return [second, primary]
}

/** The words set straight on the field or on a translucent control: their ground is the gradient, not a card. */
const ON_FIELD = '.vn-note, .vn-room, .vn-composer span:last-child'

/**
 * Each `ON_FIELD` text against the darkest and the lightest pixel really drawn behind it. The text is made transparent
 * for one full-page screenshot, so gradients, the light and translucent fills are all in the measurement.
 */
async function onFieldContrast(page: Page): Promise<{ words: string; ratio: number }[]> {
  const texts = await page.locator(ON_FIELD).evaluateAll((els) =>
    els.map((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const box = range.getBoundingClientRect()
      const style = getComputedStyle(el)
      return {
        words: el.textContent.trim(),
        ink: style.color,
        size: parseFloat(style.fontSize),
        box: { x: box.x + scrollX, y: box.y + scrollY, w: box.width, h: box.height },
      }
    }),
  )
  await page.evaluate(() => {
    const probe = document.createElement('style')
    probe.id = 'vn-probe'
    probe.textContent = '[data-next] * { color: transparent !important; }'
    document.head.append(probe)
  })
  const png = (await page.screenshot({ fullPage: true })).toString('base64')
  await page.evaluate(() => {
    document.querySelector('#vn-probe')?.remove()
  })
  const extremes = await page.evaluate(
    async ([data, boxes]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const scale = image.naturalWidth / document.documentElement.scrollWidth
      const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
      const pen = canvas.getContext('2d')
      if (!pen) throw new Error('no 2d context')
      pen.drawImage(image, 0, 0)
      return boxes.map(({ x, y, w, h }) => {
        const px = pen.getImageData(
          Math.floor(x * scale),
          Math.floor(y * scale),
          Math.max(1, Math.ceil(w * scale)),
          Math.max(1, Math.ceil(h * scale)),
        ).data
        let [dark, bright, low, high] = [0, 0, Infinity, -Infinity]
        for (let i = 0; i < px.length; i += 4) {
          const light = 0.2126 * Number(px[i]) + 0.7152 * Number(px[i + 1]) + 0.0722 * Number(px[i + 2])
          if (light < low) [dark, low] = [i, light]
          if (light > high) [bright, high] = [i, light]
        }
        return [dark, bright].map((i) => `rgb(${px.slice(i, i + 3).join(', ')})`)
      })
    },
    [png, texts.map((t) => t.box)] as const,
  )
  return texts.map(({ words, ink, size }, i) => ({
    words,
    ratio: Math.min(
      ...(extremes[i] ?? []).map((ground) => contrastOf({ words, ink, opacity: 1, grounds: [ground], size })),
    ),
  }))
}

/** A fixed start for the page's clock, so Sophia's light is measured on the same frame every run. */
const CLOCK_START = new Date('2026-12-16T09:00:00Z').getTime()

/**
 * Holds Sophia's light still before a pixel measurement: its engine runs on the page's clock, which is moved to a fixed
 * time and paused there, and looping CSS animations are paused at their start. Without this the screenshot catches
 * the light at whatever frame it is on, and the darkest or lightest pixel behind a word changes from run to run.
 * Call `page.clock.install({ time: CLOCK_START })` before opening the page.
 */
async function holdStill(page: Page) {
  await page.clock.pauseAt(CLOCK_START + 5_000)
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (a.effect?.getTiming().iterations !== Infinity) continue
      a.pause()
      a.currentTime = 0
    }
  })
}

/** What still moves under the field: running transform animations, and transitions that could carry a transform. */
const movingUnderField = (page: Page) =>
  page.evaluate(() => {
    const field = document.querySelector('[data-next]')
    const running = document
      .getAnimations()
      .filter((a) => a.effect instanceof KeyframeEffect && field?.contains(a.effect.target))
      .filter((a) => a.effect instanceof KeyframeEffect && a.effect.getKeyframes().some((k) => 'transform' in k))
    const transitions = [...(field?.querySelectorAll('*') ?? [])]
      .map((el) => getComputedStyle(el))
      .filter((s) => /transform|all/.test(s.transitionProperty) && parseFloat(s.transitionDuration) > 0)
    return { running: running.length, transitions: transitions.length }
  })

test('next look · every text in the cards, the pills and the composer reaches 4.5:1 on its real ground', async ({
  page,
}) => {
  await open(page)
  expect(await lowContrast(page, '[data-next]')).toEqual([])
})

test('next look · words straight on the field reach 4.5:1 over the pixels really drawn, in both appearances', async ({
  context,
}) => {
  for (const theme of ['light', 'dark']) {
    // One page for each appearance, its clock held at the same start: the light is drawn in both, and its engine must run
    // on a page whose clock is not already held.
    const page = await context.newPage()
    await page.clock.install({ time: CLOCK_START })
    await open(page, `?theme=${theme}`)
    await page.evaluate(() => {
      const arriving = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity)
      return Promise.all(arriving.map((a) => a.finished.catch(() => null)))
    })
    await holdStill(page)
    const seen = await onFieldContrast(page)
    expect(seen.map((s) => s.words)).toEqual([
      'Simulated · fictional Finch content, no account',
      'Enter the room · Finch',
      'Ask Sophia · private to you',
    ])
    for (const { words, ratio } of seen) expect(ratio, `${words} (${theme})`).toBeGreaterThanOrEqual(4.5)
    await page.close()
  }
})

test('next look · the pixel check can fail: a field word set in the field’s own colour is caught', async ({ page }) => {
  await open(page)
  await page.locator('.vn-note').evaluate((el) => {
    el.style.color = 'var(--vn-color-atmosphere-base)'
  })
  const note = (await onFieldContrast(page)).find((s) => s.words.startsWith('Simulated'))
  expect(note?.ratio).toBeLessThan(1.5)
})

test('next look · the contrast check can fail: a card word set in the card’s hairline colour is caught', async ({
  page,
}) => {
  await open(page)
  await page
    .locator('[data-card="pill"] .vn-scope span')
    .first()
    .evaluate((el) => {
      el.style.color = 'var(--vn-color-card-hairline)'
    })
  const found = await lowContrast(page, '[data-next]')
  expect(found.length).toBeGreaterThan(0)
})

test('next look · every pill and the composer have a boundary or fill of at least 3:1', async ({ page }) => {
  await open(page)
  const seen = await page.locator('.vn-pill, .vn-composer').evaluateAll((els) =>
    els.map((el) => {
      const own = getComputedStyle(el)
      const filled = el.getAttribute('data-kind') === 'primary'
      const grounds: string[] = []
      for (let up = el.parentElement; up; up = up.parentElement) grounds.push(getComputedStyle(up).backgroundColor)
      return { name: el.textContent.trim(), ink: filled ? own.backgroundColor : own.borderTopColor, grounds }
    }),
  )
  expect(seen.length).toBe(4)
  for (const { name, ink, grounds } of seen) {
    const ratio = contrastOf({ words: name, ink, opacity: 1, grounds, size: 13 })
    expect(ratio, name).toBeGreaterThanOrEqual(3)
  }
})

test('next look · each card says whose it is, with a state word and that it is simulated', async ({ page }) => {
  await open(page)
  for (const card of CARDS) {
    const scope = page.locator(`[data-card="${card}"] [data-scope]`)
    await expect(scope).toHaveCount(1)
    await expect(scope).toContainText(/only you|shared with \d+/)
    await expect(scope.locator('.vn-state')).not.toBeEmpty()
    await expect(scope).toContainText('simulated')
  }
})

test('next look · the secondary and the primary pill are as wide as each other', async ({ page }) => {
  await open(page)
  const [second, primary] = await pillWidths(page)
  expect(Math.abs(second - primary)).toBeLessThanOrEqual(1)
})

test('next look · the primary pill is ink with warm words, and the only violet control is the Room entrance', async ({
  page,
}) => {
  await open(page)
  const look = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((els) =>
        els.map((el) => ({ bg: getComputedStyle(el).backgroundColor, ink: getComputedStyle(el).color })),
      )
  expect(await look('[data-kind="primary"]')).toEqual([{ bg: 'rgb(29, 27, 34)', ink: 'rgb(251, 248, 243)' }])
  expect((await look('.vn-room')).map((l) => l.ink)).toEqual(['rgb(85, 70, 184)'])
  expect(await page.locator('.vn-room').evaluate((el) => getComputedStyle(el).boxShadow)).toContain('28px')
})

test('next look · the field has its own light ground under either Studio appearance', async ({ page }) => {
  const grounds: string[] = []
  for (const theme of ['light', 'dark']) {
    await open(page, `?theme=${theme}`)
    grounds.push(await page.locator('[data-next]').evaluate((el) => getComputedStyle(el).backgroundColor))
    expect(await lowContrast(page, '[data-next]'), theme).toEqual([])
  }
  expect(grounds).toEqual(['rgb(243, 240, 249)', 'rgb(243, 240, 249)'])
})

test('next look · in either appearance the light is drawn as on paper, on the field, with no dark band', async ({
  page,
}) => {
  for (const theme of ['dark', 'light']) {
    await open(page, `?theme=${theme}`)
    await expect(page.locator('[data-next] .vn-light')).toBeVisible()
    // On paper: no WebGL canvas, and the orb's own layers are drawn (a size and a clip), whatever the page root is.
    await expect(page.locator('[data-next] .light-gl')).toHaveCount(0)
    const orb = await page.locator('[data-next] .light').evaluate((el) => {
      const before = getComputedStyle(el, '::before')
      const after = getComputedStyle(el, '::after')
      return { clouds: before.clipPath, glass: after.width, ground: getComputedStyle(el).backgroundColor }
    })
    expect(orb.clouds, theme).toContain('circle')
    expect(orb.glass, theme).toBe('200px')
    expect(orb.ground, theme).toBe('rgba(0, 0, 0, 0)')
  }
})

test('next look · cards settle with opacity and a small move; Sophia’s light is embedded at rest', async ({ page }) => {
  await open(page)
  const enter = await page
    .locator('.vn-card')
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el)
      return { name: s.animationName, duration: s.animationDuration, ease: s.animationTimingFunction }
    })
  expect(enter).toEqual({ name: 'vn-card-in', duration: '0.24s', ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  await expect(page.locator('[data-next] .light[data-mode="rest"]')).toHaveCount(1)
})

test('next look · under reduced motion nothing under the field runs on transform', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  expect(await movingUnderField(page)).toEqual({ running: 0, transitions: 0 })
  const enters = await page
    .locator('.vn-card')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName))
  expect(enters).toEqual(Array.from({ length: 3 }, () => 'vn-card-fade'))
  // Sophia's light draws on a canvas, which this cannot see; its own reduced-motion behaviour is Studio's and is
  // covered by Studio's specs. The control below shows the detector does catch a transform when there is one.
  await page
    .locator('.vn-card')
    .first()
    .evaluate((el) => {
      el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(8px)' }], { duration: 60_000 })
    })
  expect((await movingUnderField(page)).running).toBe(1)
})

test('next look · @phone pills, the Room entrance and the composer are at least 40 px tall', async ({ page }) => {
  await open(page)
  const heights = await page
    .locator('.vn-pill, .vn-composer')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10))
  expect(heights.length).toBe(4)
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(40)
})

test('next look · @phone the cards stack, nothing runs past the edge, and the text still reads', async ({ page }) => {
  await open(page)
  const boxes = await Promise.all(CARDS.map((c) => page.locator(`[data-card="${c}"]`).boundingBox()))
  const [first, second, third] = boxes
  if (!first || !second || !third) throw new Error('a card is not drawn')
  expect(second.y).toBeGreaterThan(first.y + first.height - 1)
  expect(third.y).toBeGreaterThan(second.y + second.height - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await lowContrast(page, '[data-next]')).toEqual([])
  const [aSecond, aPrimary] = await pillWidths(page)
  expect(Math.abs(aSecond - aPrimary)).toBeLessThanOrEqual(1)
})
