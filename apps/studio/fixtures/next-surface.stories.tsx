import type { Meta, StoryObj } from '@storybook/react-vite'
import { DEMO_CANDIDATES, demoSpecs, invalidSpec, simulatedHandlers } from '../src/next/surface/fixtures/demo-data.ts'
import { SurfaceHost } from '../src/next/surface/SurfaceHost.tsx'
import { actionCardSpec } from '../src/next/surface/fixtures/action-card.ts'
import { focusViewSpec } from '../src/next/surface/fixtures/focus-view.ts'
import { pillCardSpec } from '../src/next/surface/fixtures/pill-card.ts'
import { column } from '../src/next/surface/story-support.tsx'

// Simulated: fictional Finch content, no account and no API. A press takes 600 ms, then answers by itself.
const meta = {
  title: 'Next/Surface/SurfaceHost',
  component: SurfaceHost,
  decorators: [column],
  args: { specs: demoSpecs(), candidates: DEMO_CANDIDATES, handlers: simulatedHandlers() },
} satisfies Meta<typeof SurfaceHost>
export default meta
type Story = StoryObj<typeof meta>

/** The three fixture specs: the action card, the pill card, and the focus view that opens on the action card. */
export const AllThree: Story = {}

export const PillCard: Story = { args: { specs: [pillCardSpec()] } }

export const ActionCard: Story = { args: { specs: [actionCardSpec(), focusViewSpec()] } }

/** Writes refuse in words where they were asked, and the card keeps its actions. */
export const RefusedAction: Story = { args: { handlers: simulatedHandlers({ delayMs: 50, refuse: true }) } }

/** A spec that fails validation: the plain ordered list, with the quiet line that the surface could not be shown. */
export const InvalidSpecFallsBackToList: Story = { args: { specs: [invalidSpec()] } }

/** An action the pilot does not serve is refused in words, with no handler called. */
export const UnservedAction: Story = {
  args: {
    specs: [pillCardSpec()],
    candidates: [
      { ...(DEMO_CANDIDATES[1] ?? { id: 'reply:5d21c8a0' }), actions: [{ name: 'regenerate', label: 'Regenerate' }] },
    ],
  },
}
