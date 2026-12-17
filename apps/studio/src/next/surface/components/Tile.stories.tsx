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
