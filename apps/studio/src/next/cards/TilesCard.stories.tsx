import type { Meta, StoryObj } from '@storybook/react-vite'
import { TilesCard } from './TilesCard.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = { title: 'Next/Cards/TilesCard', component: TilesCard, args: { who: 'Mara' } } satisfies Meta<
  typeof TilesCard
>
export default meta

/** A sentence and two tiles that show what it rests on. */
export const Default: StoryObj<typeof meta> = {}
