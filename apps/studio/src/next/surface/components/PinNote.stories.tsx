import type { Meta, StoryObj } from '@storybook/react-vite'
import { PinNote } from './PinNote.tsx'
import { column, noop } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/PinNote',
  component: PinNote,
  decorators: [column],
  args: {
    index: 1,
    text: 'Can the logo sit a little lower?',
    author: 'Ines',
    versionLabel: 'B2',
    resolved: false,
    onSelect: noop,
  },
} satisfies Meta<typeof PinNote>
export default meta
type Story = StoryObj<typeof meta>

/** The marker is a button, pressed while the note is selected. */
export const Open: Story = {}

export const Resolved: Story = { args: { resolved: true, index: 2, author: 'Mara' } }
