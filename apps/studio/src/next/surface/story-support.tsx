// What a surface story needs and Storybook's own preview does not give it: the kit's styles (@sophia/ui reads the
// Studio's theme.css), the bridge that points them at the Violet tokens, and the light appearance the pilot root keeps.
// Stories are simulated, never proof of the live product.
import '../../app/theme.css'
import './ui-bridge.css'
import './surface.css'
import type { Decorator } from '@storybook/react-vite'
import { RuntimeContext } from './runtime-context.ts'
import type { CardRuntime } from './runtime-context.ts'

document.documentElement.dataset['theme'] = 'light'

/** A handler that does nothing, typed as a plain callback. */
export const noop: () => void = () => undefined

/** A column as wide as a card on Home, so a part is seen at the size it is used. */
export const column: Decorator = (Story) => (
  <div className="vs-cards">
    <Story />
  </div>
)

/** A story's card context: a press state and an evidence label, as the host would give them. */
export const withRuntime =
  (runtime: Partial<CardRuntime>): Decorator =>
  (Story) => (
    <RuntimeContext
      value={{
        state: { phase: 'idle' },
        source: 'simulated',
        begin: () => undefined,
        fail: () => undefined,
        close: () => undefined,
        origin: null,
        fresh: false,
        left: null,
        art: null,
        more: null,
        ...runtime,
      }}
    >
      <Story />
    </RuntimeContext>
  )
