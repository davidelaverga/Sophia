import type { Meta, StoryObj } from '@storybook/react-vite'

// Adverse: a deliberate contrast failure (pale grey on white), to show the accessibility check fails the run.
// Tagged `adverse`, so the normal story tests leave it out (.storybook/vitest.config.ts).
const meta = {
  title: 'Next/Adverse/ContrastFailure',
  tags: ['adverse'],
  render: () => (
    <p style={{ color: '#c8c8c8', background: '#ffffff', padding: 16 }}>Simulated · low contrast on purpose</p>
  ),
} satisfies Meta
export default meta

export const Fails: StoryObj<typeof meta> = {}
