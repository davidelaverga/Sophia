import type { Meta, StoryObj } from '@storybook/react-vite'
import { ActionCard } from './ActionCard.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = { title: 'Next/Cards/ActionCard', component: ActionCard } satisfies Meta<typeof ActionCard>
export default meta

/** A sentence with a quiet pill and the primary pill, ink. */
export const Default: StoryObj<typeof meta> = {}
