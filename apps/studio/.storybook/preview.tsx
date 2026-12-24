import type { Preview } from '@storybook/react-vite'
import '@fontsource-variable/geist/wght.css'
import '../src/next/theme/violet.css'
import '../src/next/theme/field.css'

// The workshop shows every element at rest: an entry animation (a card fades in from opacity 0) would let the story
// tests' axe run measure contrast mid-fade, and fail or pass by timing.
const atRest =
  '[data-next] *, [data-next] *::before, [data-next] *::after { animation: none !important; transition: none !important; }'

// Every story sits in the pilot's root, as in fixtures/next-look.tsx. Stories are simulated, never proof of the live product.
const preview: Preview = {
  decorators: [
    (Story) => (
      <div data-next>
        <style>{atRest}</style>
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
