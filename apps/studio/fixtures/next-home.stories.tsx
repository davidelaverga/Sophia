import type { Meta, StoryObj } from '@storybook/react-vite'
import { NextHome } from '../src/next/home/NextHome.tsx'
import type { NextHomeProps } from '../src/next/home/NextHome.tsx'
import { FIVE, at, need, NOW, project } from '../src/next/home/test-support.ts'
import { storeIn } from '../src/next/home/expired.ts'
import { noop } from '../src/next/surface/story-support.tsx'

// Simulated: fictional people and the project Finch, no account and no API. A press answers by itself.
const kept = new Map<string, string>()
const props: NextHomeProps = {
  state: { kind: 'ready', needs: FIVE, now: NOW },
  account: 'story',
  projects: [project()],
  source: 'simulated',
  navigate: noop,
  markSeen: () => Promise.resolve(),
  onRetry: () => undefined,
  onStopWaiting: () => undefined,
  onSignIn: () => undefined,
  letGoStore: storeIn({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }),
}

const meta = {
  title: 'Next/Home/NextHome',
  component: NextHome,
  args: props,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NextHome>
export default meta
type Story = StoryObj<typeof meta>

const more = [1, 2, 3].map((n) =>
  need({
    id: `mention:m${n}`,
    kind: 'mention',
    title: `Look at note ${n}`,
    detail: 'Mara mentioned you',
    ref: { kind: 'contribution', id: `m${n}`, within: null, resourceId: null },
  }),
)

/** Several needs: one leading, four beside it, the rest under Everything waiting. */
export const Ready: Story = { args: { state: { kind: 'ready', needs: [...FIVE, ...more], now: NOW } } }

/** Nothing waits: the light and one quiet line, no card. */
export const Empty: Story = { args: { state: { kind: 'ready', needs: [], now: NOW } } }

/** The read has gone on past six seconds: the slow note and a way out. */
export const Slow: Story = { args: { state: { kind: 'slow' } } }

/** The service refused the person: the closed door, never an empty Home. */
export const Refused: Story = { args: { state: { kind: 'refused', status: 403 } } }

/** One need two hours past its deadline stays under Everything waiting; one five days past is not shown. */
export const Expired: Story = {
  args: {
    state: {
      kind: 'ready',
      now: NOW,
      needs: [
        ...FIVE,
        need({ id: 'decision:late', kind: 'decision', title: 'Is the launch copy final?', expiresAt: at(-120) }),
        need({ id: 'decision:old', kind: 'decision', title: 'Book the venue?', expiresAt: at(-5 * 24 * 60) }),
      ],
    },
  },
}
