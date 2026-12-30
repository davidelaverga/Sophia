import type { StorybookConfig } from '@storybook/react-vite'

// The pilot's workshop (VP-03): stories live beside the pilot's components, under src/next/. A story that shows
// sample specs lives with the fixture pages instead, because nothing under src/ may import a fixture.
const config: StorybookConfig = {
  stories: ['../src/next/**/*.stories.tsx', '../fixtures/next-*.stories.tsx'],
  core: { disableTelemetry: true },
  addons: ['@storybook/addon-a11y', '@storybook/addon-vitest'],
  framework: {
    name: '@storybook/react-vite',
    // Not the Studio's own vite.config.ts: its plugins serve the app (MediaPipe, build identity), not the workshop.
    options: { builder: { viteConfigPath: '.storybook/vite.config.ts' } },
  },
}
export default config
