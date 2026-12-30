import type { Meta, StoryObj } from '@storybook/react-vite'
import { FocusView } from './FocusView.tsx'
import { PillButton } from './PillButton.tsx'
import { ScopeLine } from './ScopeLine.tsx'
import { Sentence } from './Sentence.tsx'
import { Tile } from './Tile.tsx'
import { StageList } from './StageList.tsx'
import { column, noop, withRuntime } from '../story-support.tsx'

// Simulated: fictional Finch content, no account and no API.
const meta = {
  title: 'Next/Surface/FocusView',
  component: FocusView,
  decorators: [column, withRuntime({ source: 'simulated' })],
  args: {
    title: 'Approve Finch B2',
    onClose: noop,
    body: (
      <>
        <ScopeLine
          scope={{ kind: 'project', title: 'Finch', sharedWith: 3 }}
          state={{ tone: 'wait', words: 'Waiting on you' }}
          due={null}
        />
        <Sentence icon="version" parts={[{ text: 'Approving sends ' }, { text: 'B2', strong: true }]} />
        <StageList
          stages={[
            { name: 'Designed', state: 'done', at: null },
            { name: 'Built', state: 'unknown', at: null },
          ]}
        />
      </>
    ),
    evidence: <Tile label="Version B2" sub="Interactive prototype" kind="version" onOpen={noop} />,
    actions: <PillButton label="Approve B2" primary busy={false} onPress={noop} />,
  },
} satisfies Meta<typeof FocusView>
export default meta
type Story = StoryObj<typeof meta>

/** Esc closes it (the host then returns focus to the card's opener). */
export const Default: Story = {}
