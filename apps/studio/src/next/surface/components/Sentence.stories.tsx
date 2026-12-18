import type { Meta, StoryObj } from '@storybook/react-vite'
import { Sentence } from './Sentence.tsx'
import { column } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/Sentence',
  component: Sentence,
  decorators: [column],
  args: {
    icon: 'version',
    parts: [{ text: 'Finch ' }, { text: 'B2', strong: true }, { text: ' is ready for your approval.' }],
  },
} satisfies Meta<typeof Sentence>
export default meta
type Story = StoryObj<typeof meta>

/** One sentence, its fact in weight 600. */
export const Default: Story = {}

/** With no icon. */
export const NoIcon: Story = { args: { icon: null } }
