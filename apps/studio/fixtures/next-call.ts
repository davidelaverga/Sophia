// What goes on in the call of the pilot's fixture page, done from outside it (`window.call`): someone shares a window or turns a camera on,
// theirs freezes, they come and go, ask for the one who looks, or point at what is shown; and `fx=call=…` for what is so as it opens.
// Simulated: nobody is there, and nothing reaches a server.
import { seeFigure } from '../src/features/figure/kept.ts'
import type { Look } from '../src/features/figure/look.ts'
import {
  browserAsks,
  deliverCaption,
  handBy,
  pointBy,
  reactBy,
  setVoiceLevel,
  stopScreenByHost,
  stopCameraByHost,
  VIEWER_ID,
} from './fake-livekit.ts'
import { personComes, personId, personLeaves, setSpeaking, turnVideo, weakens } from './fake-people.ts'
import { cameraTakes, freeze, pictureTalks } from './fake-pictures.ts'
import { loud } from './next-talk.ts'
import type { Written } from './next-lively.ts'

type Source = 'camera' | 'screen'

let talk: ReturnType<typeof setInterval> | undefined
/** They are heard from now on, until someone else is or nobody. */
function speaks(n: number | null): void {
  clearInterval(talk)
  for (let i = 1; i <= 21; i += 1) setVoiceLevel(i, 0)
  setSpeaking(n)
  pictureTalks(n === null ? [] : [n])
  if (n !== null) talk = setInterval(() => setVoiceLevel(n, loud(performance.now())), 60)
}

let said = 0
const call = {
  shares: (n: number, on = true) => turnVideo(n, 'screen', on),
  camera: (n: number, on = true) => turnVideo(n, 'camera', on),
  /** Cameras turned on from now on give their first picture after so long. */
  cameraTakes,
  freezes: (n: number, source: Source, on = true) => freeze(`${personId(n)}:${source}`, on),
  speaks,
  comes: personComes,
  leaves: personLeaves,
  hand: handBy,
  /** Their figure is heard of, or put away, as their own page tells it (figure/told.ts). */
  figure: (n: number, look: Look | null) => seeFigure(personId(n), look),
  /** Someone points at a place of the screen of another, or of the viewer's (0); or no more. */
  points: (n: number, on: number, x: number, y: number) =>
    pointBy(n, { on: on === 0 ? VIEWER_ID : personId(on), x, y }),
  pointsNoMore: (n: number) => pointBy(n, null),
  /** Their connection carries little, or is well again. */
  weak: weakens,
  reacts: reactBy,
  hostStopsScreen: stopScreenByHost,
  hostStopsCamera: stopCameraByHost,
  /** The browser asks this person for so long before it gives their camera, or the window they share. */
  browserAsks: (ms: number) => {
    browserAsks.ms = ms
  },
  /** Their words, said aloud, as the bridge writes them down while Sophia hears someone. */
  asks: (n: number, text: string) => {
    said += 1
    deliverCaption({
      kind: 'caption',
      id: `00000000-0000-4000-8000-${String(700 + said).padStart(12, '0')}`,
      exchangeId: '00000000-0000-4000-8000-000000000600',
      speaker: 'member',
      actorId: personId(n),
      sequence: 1,
      state: 'final',
      text,
    })
  },
  writes: (n: number, text: string, toSophia = false) =>
    dispatchEvent(new CustomEvent<Written>('fixture.says', { detail: { by: personId(n), text, toSophia } })),
}

declare global {
  interface Window {
    call?: typeof call
  }
}
/** The page has it from now on. */
export function startCall(): void {
  window.call = call
}
