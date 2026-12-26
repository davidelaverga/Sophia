// What is heard of a talk aloud besides the two who talk, for whoever isn't looking: she is there, she is gone, one's own microphone is off or
// lost, it is one's turn. A string plucked: made here, with no file, and only through a talk.
import type { Near } from '../../features/personal/face/told.ts'
import type { Mode, Self } from './store.ts'

export type Sound = 'joined' | 'ended' | 'letGo' | 'fell' | 'broke' | 'yourTurn'
export interface Heard extends Pick<Self, 'talks' | 'muted' | 'deaf'> {
  near: Near
  mode: Mode
}
/** What keeps the two from hearing each other, the first of them; null while they do. */
const apart = ({ near, deaf, muted }: Heard): 'broke' | 'fell' | 'letGo' | null =>
  near === 'far' ? 'broke' : deaf === 'gone' ? 'fell' : muted ? 'letGo' : null
const listens = ({ mode }: Heard) => mode === 'listen' || mode === 'wait'

/** What that change sounds as; null where it is only seen. Pure. */
export function soundOf(was: Heard, is: Heard): Sound | null {
  if (!is.talks) return was.talks ? 'ended' : null
  const now = apart(is)
  if (now) return now === apart(was) && was.talks ? null : now
  if (!was.talks || apart(was)) return 'joined'
  return was.mode === 'speak' && listens(is) ? 'yourTurn' : null
}

/** A note: how high, when, how loud, and how soon it is gone. */
type Note = readonly [hz: number, at: number, loud: number, rings: number]
const [LOW, MID, HIGH, TOP] = [146.8, 220, 329.6, 493.9]
/** What comes together goes up, and what goes goes down. */
const NOTES: Readonly<Record<Sound, readonly Note[]>> = {
  joined: [
    [HIGH, 0, 0.7, 1.1],
    [TOP, 0.1, 0.8, 1.4],
  ],
  ended: [
    [TOP, 0, 0.6, 0.9],
    [HIGH, 0.12, 0.6, 1.2],
  ],
  letGo: [[MID, 0, 0.7, 0.35]],
  fell: [
    [MID, 0, 0.9, 0.3],
    [LOW, 0.13, 1, 0.5],
  ],
  broke: [
    [LOW, 0, 1, 0.16],
    [LOW * 0.75, 0.05, 1, 0.5],
  ],
  yourTurn: [[TOP, 0, 0.32, 0.9]],
}

/** A string as it sounds plucked: a little noise that goes round and round, each time a little less. */
function plucked(out: AudioContext, hz: number, rings: number): AudioBuffer {
  const rate = out.sampleRate
  const buffer = out.createBuffer(1, Math.ceil(rate * rings), rate)
  const wave = buffer.getChannelData(0)
  const round = Math.max(2, Math.round(rate / hz))
  const less = 0.001 ** (round / (rate * rings))
  // Rounded off, so that it is a soft finger and not a pick.
  let soft = 0
  for (let i = 0; i < wave.length; i += 1) {
    if (i < round) {
      soft += (Math.random() * 2 - 1 - soft) * 0.32
      wave[i] = soft
    } else wave[i] = (((wave[i - round] ?? 0) + (wave[i - round + 1] ?? 0)) / 2) * less
  }
  return buffer
}

const LOUD = 0.5
let out: AudioContext | null = null
let on = true
/** Whether it is heard: the page's own sound may be off. */
export const heard = (is: boolean): void => {
  on = is
}
/** The first of a page comes with the press that begins the talk: before one, a browser plays nothing. */
export function sounds(sound: Sound): void {
  if (!on || typeof AudioContext === 'undefined') return
  out ??= new AudioContext()
  const { currentTime: now, destination } = out
  void out.resume()
  for (const [hz, at, loud, rings] of NOTES[sound]) {
    const [note, volume] = [out.createBufferSource(), out.createGain()]
    note.buffer = plucked(out, hz, rings)
    volume.gain.value = loud * LOUD
    note.connect(volume).connect(destination)
    note.start(now + at)
  }
}
