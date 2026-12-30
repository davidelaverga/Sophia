import type { Meta, StoryObj } from '@storybook/react-vite'
import { ChangeList } from './ChangeList.tsx'
import { column, noop } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/ChangeList',
  component: ChangeList,
  decorators: [column],
  args: {
    groups: [
      { level: 'page', name: 'Home', changes: ['New order of sections'] },
      { level: 'section', name: 'Header', changes: ['Shorter title', 'Larger logo'] },
      { level: 'component', name: 'Logo', changes: ['Sits lower'] },
    ],
    onOpenChange: noop,
  },
} satisfies Meta<typeof ChangeList>
export default meta
type Story = StoryObj<typeof meta>

/** From component up to page, whatever order they came in. */
export const Default: Story = {}

export const Unbound: Story = { render: (args) => <ChangeList {...args} onOpenChange={undefined} /> }
