import type { Meta, StoryObj } from '@storybook/react-vite'
import { Card } from './Card.tsx'
import { PillButton } from './PillButton.tsx'
import { ScopeLine } from './ScopeLine.tsx'
import { Sentence } from './Sentence.tsx'
import { Tile } from './Tile.tsx'
import { column, noop, withRuntime } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/Card',
  component: Card,
  decorators: [column, withRuntime({ source: 'simulated' })],
  args: {
    candidateId: 'approval-wanted:7f3a0c1e',
    weight: 'action',
    lead: false,
    onOpen: noop,
    body: (
      <>
        <Sentence
          icon="version"
          parts={[{ text: 'Finch ' }, { text: 'B2', strong: true }, { text: ' is ready for your approval.' }]}
        />
        <ScopeLine
          scope={{ kind: 'project', title: 'Finch', sharedWith: 3 }}
          state={{ tone: 'wait', words: 'Waiting on you' }}
          due={null}
        />
      </>
    ),
    evidence: <Tile label="Version B2" sub="Interactive prototype" kind="version" onOpen={noop} />,
    actions: (
      <>
        <PillButton label="Open B2" primary={false} busy={false} onPress={noop} />
        <PillButton label="Review and approve" primary busy={false} onPress={noop} />
      </>
    ),
  },
} satisfies Meta<typeof Card>
export default meta
type Story = StoryObj<typeof meta>

/** The action card of the contract. The evidence label sits in its foot. */
export const Default: Story = {}

export const Lead: Story = { args: { lead: true } }

/** After a refusal: the card says so in words and keeps its actions. */
export const Refused: Story = {
  decorators: [
    withRuntime({
      state: {
        phase: 'refused',
        by: null,
        again: false,
        action: 'approveVersion',
        words: 'Finch asks for a second approver. Nothing changed.',
      },
      source: 'simulated',
    }),
  ],
}

export const Sending: Story = {
  decorators: [withRuntime({ state: { phase: 'sending', action: 'approveVersion', by: null }, source: 'simulated' })],
}
