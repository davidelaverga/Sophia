import type { Meta, StoryObj } from '@storybook/react-vite'
import { People } from './People.tsx'
import { column } from '../story-support.tsx'

// Simulated: fictional people, no account and no API.
const meta = {
  title: 'Next/Surface/People',
  component: People,
  decorators: [column],
  args: { names: ['Mara Quinn', 'Ines Vale'], more: 0 },
} satisfies Meta<typeof People>
export default meta
type Story = StoryObj<typeof meta>

/** Two people in the room, by their initials. */
export const Default: Story = {}

/** Four named and the rest counted. */
export const WithMore: Story = {
  args: { names: ['Mara Quinn', 'Ines Vale', 'Sam', 'Noor Haddad'], more: 3 },
}

/** One name, an emoji and a name with no letter: each still draws a chip. */
export const Odd: Story = { args: { names: ['ana', '😀', '  '], more: 0 } }
