import { expect, test } from '@playwright/test'

// Grounding with Google Search: the pages one of Sophia's answers was grounded on show as a card in the chat, each a
// link opening in a new tab, with what she searched for opening Google's own results. Every page here is synthetic.

const HERE = 'http://127.0.0.1:5199'

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.origin !== HERE,
    (route) => route.abort(),
  )
})

test('sources · an answer’s pages and its search show as one card in the chat', async ({ page }) => {
  await page.goto('/room.html?call=on&exchange=open&people=2&floor=1')
  await expect(page.getByRole('button', { name: 'Leave the room' })).toBeVisible()
  await page.evaluate(() => window.fixture?.sources())
  const card = page.getByRole('group', { name: '2 sources from the web' })
  const chat = page.getByRole('button', { name: 'Chat', exact: true })
  if (!(await card.isVisible()) && (await chat.getAttribute('aria-expanded')) !== 'true') await chat.click()
  await expect(card).toBeVisible()
  const page1 = card.getByRole('link', { name: 'Synthetic forecast page' })
  await expect(page1).toHaveAttribute('href', 'https://example.com/forecast')
  await expect(page1).toHaveAttribute('target', '_blank')
  await expect(page1).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(card.getByText('example.com', { exact: true })).toBeVisible()
  await expect(card.getByRole('link', { name: 'synthetic weather Milan tomorrow' })).toHaveAttribute(
    'href',
    'https://www.google.com/search?q=synthetic%20weather%20Milan%20tomorrow',
  )
  await page.evaluate(() => window.fixture?.sources())
  await expect(page.getByRole('group', { name: '2 sources from the web' })).toHaveCount(1)
  await card.screenshot({ path: test.info().outputPath('sources-card.png') })
  await page.screenshot({ path: test.info().outputPath('sources-in-chat.png') })
})
