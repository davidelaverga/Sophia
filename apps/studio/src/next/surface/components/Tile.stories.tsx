import type { Meta, StoryObj } from '@storybook/react-vite'
import { Tile } from './Tile.tsx'
import { column, noop } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/Tile',
  component: Tile,
  decorators: [column],
  args: { label: 'Version B2', sub: 'Interactive prototype', kind: 'version', onOpen: noop },
} satisfies Meta<typeof Tile>
export default meta
type Story = StoryObj<typeof meta>

/** Evidence that opens its record. */
export const Default: Story = {}

/** No action bound: it is only told, not pressed. */
export const Unbound: Story = { render: (args) => <Tile {...args} onOpen={undefined} /> }

/** The time left, in large type over what it is for. */
export const Time: Story = { args: { label: '20 min', sub: 'left to decide', kind: 'time' } }

/** When it was asked. */
export const Asked: Story = { args: { label: '1 h ago', sub: 'asked', kind: 'asked' } }

/** Someone's own words, quoted, and when they wrote them. */
export const Quote: Story = {
  args: { label: '“Can you check the door plan before Friday?”', sub: '5 min ago', kind: 'quote' },
}
