// What is heard of a talk aloud besides the two who talk, for whoever isn't looking: she is there, she is gone, one's own microphone is off or
// lost. As calm as she is: a breath of a note that comes slowly, far under her voice, in the one chord, and is gone into the room. Made here,
// with no file, and only through a talk.
import type { Near } from '../../features/personal/face/told.ts'
import type { Mode, Self } from './store.ts'

export type Sound = 'joined' | 'ended' | 'letGo' | 'fell' | 'broke'
export interface Heard extends Pick<Self, 'talks' | 'muted' | 'deaf'> {
  near: Near
  mode: Mode
}
/** What keeps the two from hearing each other, the first of them; null while they do. */
const apart = ({ near, deaf, muted }: Heard): 'broke' | 'fell' | 'letGo' | null =>
  near === 'far' ? 'broke' : deaf === 'gone' ? 'fell' : muted ? 'letGo' : null

/** What that change sounds as; null where it is only seen. That it is one's turn is heard already: she is silent. Pure. */
export function soundOf(was: Heard, is: Heard): Sound | null {
  if (!is.talks) return was.talks ? 'ended' : null
  const now = apart(is)
  if (now) return now === apart(was) && was.talks ? null : now
  return !was.talks || apart(was) ? 'joined' : null
}

/** A note of it: how high, when, how loud beside the others, how long it takes to come, and to go. */
export interface Note {
  hz: number
  at: number
  loud: number
  comes: number
  goes: number
}
const [D3, A3, D4, F4, A4] = [146.83, 220, 293.66, 369.99, 440]
const note = (hz: number, at: number, loud: number, comes: number, goes: number): Note => ({
  hz,
  at,
  loud,
  comes,
  goes,
})
/** What comes together rises, and what parts sinks; none of it hurries. */
export const NOTES: Readonly<Record<Sound, readonly Note[]>> = {
  joined: [note(D4, 0, 0.7, 0.14, 1.5), note(A4, 0.2, 0.55, 0.18, 2)],
  ended: [note(A4, 0, 0.5, 0.14, 1.3), note(D4, 0.24, 0.65, 0.18, 2)],
  letGo: [note(D4, 0, 0.6, 0.09, 0.9)],
  fell: [note(F4, 0, 0.6, 0.12, 1.1), note(D4, 0.26, 0.65, 0.16, 1.6)],
  broke: [note(A3, 0, 0.5, 0.26, 1.9), note(D3, 0.16, 0.5, 0.34, 2.4)],
}
/** All of it at its loudest: her voice is five times that. */
export const LOUD = 0.03
/** Nothing of it is higher than this, in hertz: what is sharp in a sound is over it. */
const SOFT = 1100

/** Each thing it goes through on its way out: rounded off, and into a room. */
interface Way {
  out: AudioContext
  to: AudioNode
}
/** A small quiet room, for what is heard to end in: noise that goes out by itself, less and less of it bright. */
function room(out: AudioContext, seconds: number): AudioBuffer {
  const length = Math.ceil(out.sampleRate * seconds)
  const buffer = out.createBuffer(2, length, out.sampleRate)
  for (const side of [0, 1]) {
    const wave = buffer.getChannelData(side)
    let soft = 0
    for (let i = 0; i < length; i += 1) {
      const left = 1 - i / length
      soft += (Math.random() * 2 - 1 - soft) * (0.05 + 0.22 * left)
      wave[i] = soft * left ** 3
    }
  }
  return buffer
}
function begins(): Way {
  const out = new AudioContext()
  const [soft, dry, wet, far] = [out.createBiquadFilter(), out.createGain(), out.createGain(), out.createConvolver()]
  soft.type = 'lowpass'
  soft.frequency.value = SOFT
  soft.Q.value = 0.3
  dry.gain.value = 0.62
  wet.gain.value = 0.55
  far.buffer = room(out, 2.6)
  soft.connect(dry).connect(out.destination)
  soft.connect(far).connect(wet).connect(out.destination)
  return { out, to: soft }
}
/** Its own note, and a little of the one an octave over it, that goes sooner: as wood and felt do. */
const OVER = [
  [1, 1, 1],
  [2, 0.16, 0.5],
] as const
function plays({ out, to }: Way, { hz, at, loud, comes, goes }: Note): void {
  const begin = out.currentTime + 0.02 + at
  for (const [times, part, lasts] of OVER) {
    const [tone, volume] = [out.createOscillator(), out.createGain()]
    tone.frequency.value = hz * times
    volume.gain.setValueAtTime(0, begin)
    volume.gain.setTargetAtTime(LOUD * loud * part, begin, comes / 2.4)
    volume.gain.setTargetAtTime(0, begin + comes * 1.6, (goes * lasts) / 4)
    tone.connect(volume).connect(to)
    tone.start(begin)
    tone.stop(begin + comes * 1.6 + goes * 1.6)
  }
}

let way: Way | null = null
let on = true
/** Whether it is heard: the page's own sound may be off. */
export const heard = (is: boolean): void => {
  on = is
}
/** The first of a page comes with the press that begins the talk: before one, a browser plays nothing. */
export function sounds(sound: Sound): void {
  if (!on || typeof AudioContext === 'undefined') return
  way ??= begins()
  void way.out.resume()
  for (const one of NOTES[sound]) plays(way, one)
}
