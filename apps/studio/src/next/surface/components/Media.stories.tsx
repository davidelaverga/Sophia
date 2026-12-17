import type { Meta, StoryObj } from '@storybook/react-vite'
import { Media } from './Media.tsx'
import { column } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/Media',
  component: Media,
  decorators: [column],
  args: { alt: 'The Finch home screen, version B2', caption: 'B2, home screen' },
} satisfies Meta<typeof Media>
export default meta
type Story = StoryObj<typeof meta>

/** A frame, not a picture: this slice loads no image and says so. */
export const Default: Story = {}

export const NoCaption: Story = { args: { caption: null } }
