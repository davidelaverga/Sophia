import type { Meta, StoryObj } from '@storybook/react-vite'
import { PillButton } from './PillButton.tsx'
import { column, noop } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/PillButton',
  component: PillButton,
  decorators: [column],
  args: { label: 'Approve B2', primary: true, busy: false, onPress: noop },
} satisfies Meta<typeof PillButton>
export default meta
type Story = StoryObj<typeof meta>

/** The primary pill is ink. */
export const Primary: Story = {}

export const Quiet: Story = { args: { primary: false, label: 'Open B2' } }

/** Busy: it says Sending… and waits, still focused. */
export const Busy: Story = { args: { busy: true } }

/** No action bound: it waits and cannot be pressed. */
export const Unbound: Story = { render: (args) => <PillButton {...args} onPress={undefined} /> }
