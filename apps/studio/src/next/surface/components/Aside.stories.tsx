import type { Meta, StoryObj } from '@storybook/react-vite'
import { Aside } from './Aside.tsx'
import { column } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/Aside',
  component: Aside,
  decorators: [column],
  args: { text: 'Two more things wait on you in Finch: a permission and a mention.' },
} satisfies Meta<typeof Aside>
export default meta
type Story = StoryObj<typeof meta>

/** One private line, marked in words as seen by this person alone. */
export const Default: Story = {}

/** The longest line the catalog allows (200 characters) still reads as one aside. */
export const Longest: Story = {
  args: { text: `${'A long private line that only this person is told. '.repeat(4).slice(0, 199).trimEnd()}.` },
}
