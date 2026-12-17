import type { Meta, StoryObj } from '@storybook/react-vite'
import { StageList } from './StageList.tsx'
import { column } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/StageList',
  component: StageList,
  decorators: [column],
  args: {
    stages: [
      { name: 'Designed', state: 'done', at: '9:40' },
      { name: 'Reviewed', state: 'now', at: null },
      { name: 'Built', state: 'unknown', at: null },
      { name: 'Returned', state: 'next', at: null },
    ],
  },
} satisfies Meta<typeof StageList>
export default meta
type Story = StoryObj<typeof meta>

/** Unknown reads "not confirmed" and has its own shape: it never looks done. */
export const Default: Story = {}
