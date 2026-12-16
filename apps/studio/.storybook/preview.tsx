import type { Preview } from '@storybook/react-vite'
import '@fontsource-variable/geist/wght.css'
import '../src/next/theme/violet.css'
import '../src/next/theme/field.css'

// Every story sits in the pilot's root, as in fixtures/next-look.tsx. Stories are simulated, never proof of the live product.
const preview: Preview = {
  decorators: [
    (Story) => (
      <div data-next>
        <div className="vn-page">
          <Story />
        </div>
      </div>
    ),
  ],
  // An accessibility violation fails a story test; the story's own parameters may lower it to 'todo'.
  parameters: { a11y: { test: 'error' }, layout: 'fullscreen' },
}
export default preview
