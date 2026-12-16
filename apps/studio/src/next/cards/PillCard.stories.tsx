import type { Meta, StoryObj } from '@storybook/react-vite'
import { PillCard } from './PillCard.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = { title: 'Next/Cards/PillCard', component: PillCard } satisfies Meta<typeof PillCard>
export default meta

/** A saved note, said in one sentence, with its scope line. */
export const Default: StoryObj<typeof meta> = {}
