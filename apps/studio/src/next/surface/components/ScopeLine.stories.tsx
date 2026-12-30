import type { Meta, StoryObj } from '@storybook/react-vite'
import { ScopeLine } from './ScopeLine.tsx'
import { column } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/ScopeLine',
  component: ScopeLine,
  decorators: [column],
  args: {
    scope: { kind: 'project', title: 'Finch', sharedWith: 3 },
    state: { tone: 'wait', words: 'Waiting on you' },
    due: null,
  },
} satisfies Meta<typeof ScopeLine>
export default meta
type Story = StoryObj<typeof meta>

/** Who sees it, and its state in words. */
export const Project: Story = {}

export const Private: Story = {
  args: { scope: { kind: 'private' }, state: { tone: 'ok', words: 'Seen' }, due: '2 h left' },
}

export const Stopped: Story = { args: { state: { tone: 'stop', words: 'Refused' } } }
