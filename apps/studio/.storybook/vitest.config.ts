import { fileURLToPath } from 'node:url'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Story tests, headless in Playwright's own Chromium (`pnpm exec playwright install chromium`), or in the Chrome at
// CHROME_PATH when it is set. Stories tagged `adverse` hold deliberate failures: left out of the run, unless
// STORYBOOK_ADVERSE=1 asks for only those.
const adverse = process.env.STORYBOOK_ADVERSE === '1'
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    projects: [
      {
        extends: true,
        plugins: [
          storybookTest({
            configDir: fileURLToPath(new URL('.', import.meta.url)),
            tags: adverse ? { include: ['adverse'] } : { exclude: ['adverse'] },
          }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
            }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
})
