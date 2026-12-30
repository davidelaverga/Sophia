// A real talk with Sophia: the microphone goes out and her voice comes in (OpenAI's live voice, begun by live/server.mjs), each word with
// when it was said. What it means is not known here: it is told to whoever listens (live-self.ts).
import { ask, whyOf } from './live-ask.ts'

export interface Hears {
  /** She can be talked with. */
  joined: () => void
  /** Some words of either, as they came. */
  words: (who: 'you' | 'sophia', delta: string, from: number, to: number) => void
  /** She hands over a request. */
  asked: (id: string) => void
  /** Her sound begins, or is over. */
  sounds: (on: boolean) => void
  /** The connection is weak, or good again. */
  weak: (on: boolean) => void
  /** The microphone is gone. */
  unplugged: () => void
  /** The talk is over; why, where nobody ended it. */
  over: (why: string | null) => void
}
interface Meter {
  read: () => number
  ends: () => void
}
interface Talk {
  peer: RTCPeerConnection
  mic: MediaStream
  sound: HTMLAudioElement
  line: RTCDataChannel
  call: string | null
  timers: number[]
  meters: Meter[]
  hears: Hears
}

let talk: Talk | null = null
let [mine, hers] = [0, 0]
/** How loud whoever speaks is now. */
export const loudness = (): number => Math.min(1, Math.max(mine, hers) * 5)
export const herLoudness = (): number => hers
export const isTalking = (): boolean => talk !== null

/** What is heard of it now, 0…1. */
function meterOf(stream: MediaStream): Meter {
  const sound = new AudioContext()
  const ear = sound.createAnalyser()
  sound.createMediaStreamSource(stream).connect(ear)
  const wave = new Float32Array(ear.fftSize)
  return {
    read: () => {
      ear.getFloatTimeDomainData(wave)
      return Math.sqrt(wave.reduce((all, v) => all + v * v, 0) / wave.length)
    },
    ends: () => void sound.close(),
  }
}

const HEARD = 0.008
/** So long without a sound, and she has stopped: shorter than that is a breath. */
const BREATH = 620
const send = (value: object): void => {
  if (talk?.line.readyState === 'open') talk.line.send(JSON.stringify(value))
}

/** Something she is told: only to know it, to say it now, or how to go on. */
export function tells(how: 'knows' | 'says' | 'does', content: string, id: string | null = null): void {
  const type = { knows: 'thinking', says: 'commentary', does: 'instructions' }[how]
  send({ type: `session.${type}.append`, content: content.slice(0, 1700), delegation_id: id })
}
export const mutes = (on: boolean): void => {
  for (const track of talk?.mic.getAudioTracks() ?? []) track.enabled = !on
}

/* ── Cut in: she is silent here at once, and there as soon as it knows ── */
const QUIET = btoa(String.fromCharCode(...new Uint8Array(4800)))
let cut = false
let uncuts = 0
let cutAt = 0
/** Should it not end there, she stays silent here until she pauses by herself, and no longer than this. */
const LONGEST = 15_000
/** Whether what comes from her now belongs to what was cut off. */
export const isCut = (): boolean => cut
export function cutsHer(): void {
  if (!talk) return
  cut = true
  talk.sound.muted = true
  // A clip played in her place ends what she says; this one has no sound (a tenth of a second).
  send({ type: 'session.output_audio.fixture.play', audio: QUIET })
  window.clearTimeout(uncuts)
  cutAt = performance.now()
  uncuts = window.setTimeout(uncut, LONGEST)
}
function uncut(): void {
  window.clearTimeout(uncuts)
  cut = false
  if (talk) talk.sound.muted = false
}

interface Event {
  type: string
  delta?: string
  start_ms?: number
  end_ms?: number
  delegation?: { id: string }
  error?: { message?: string }
}
type Heard = (e: Event, is: Talk) => void
const words =
  (who: 'you' | 'sophia'): Heard =>
  (e, { hears }) =>
    hears.words(who, e.delta ?? '', e.start_ms ?? 0, e.end_ms ?? 0)
const HEARS: Readonly<Record<string, Heard>> = {
  'session.started': (_e, { hears }) => hears.joined(),
  'session.input_transcript.delta': words('you'),
  'session.output_transcript.delta': words('sophia'),
  'session.delegation.created': ({ delegation }, { hears }) => {
    if (delegation) hears.asked(delegation.id)
  },
  // What is still on its way of what was cut off is let go by.
  'session.output_audio.fixture.played': () => void window.setTimeout(uncut, 250),
  'session.closed': () => ends('The voice service ended the talk.'),
  error: ({ error }, { line }) => console.warn(`The voice: ${error?.message ?? 'an error'} (${line.readyState})`),
}

/** Ended by hand (`why` null), or because it can't go on. */
export function ends(why: string | null = null): void {
  const was = talk
  if (!was) return
  talk = null
  ;[mine, hers, cut] = [0, 0, false]
  if (was.line.readyState === 'open') was.line.send(JSON.stringify({ type: 'session.close' }))
  for (const timer of was.timers) window.clearInterval(timer)
  for (const meter of was.meters) meter.ends()
  for (const track of was.mic.getTracks()) track.stop()
  was.sound.srcObject = null
  window.setTimeout(() => was.peer.close(), 200)
  if (was.call) ask('ended', { call: was.call }).catch(() => undefined)
  was.hears.over(why)
}

/** What was cut off has ended by itself: what comes next is heard again. */
function endsCut(at: number, came: number): void {
  if (cut && at - cutAt > 500 && at - came > 350) uncut()
}
/** Her sound, as it is heard: when it begins and when it is over. */
function listens(is: Talk): void {
  let [on, last, came] = [false, 0, 0]
  is.timers.push(
    window.setInterval(() => {
      const at = performance.now()
      const comes = is.meters[1]?.read() ?? 0
      if (comes > HEARD) came = at
      endsCut(at, came)
      ;[mine, hers] = [is.meters[0]?.read() ?? 0, is.sound.muted ? 0 : comes]
      if (hers > HEARD) last = at
      const now = hers > HEARD || (on && at - last < BREATH)
      if (now === on) return
      on = now
      is.hears.sounds(on)
    }, 40),
  )
}
/** The server is told that the page is still here, and says whether it may go on. */
function signs(is: Talk): void {
  let missed = 0
  is.timers.push(
    window.setInterval(() => {
      ask('goes', { call: is.call }).then(
        ({ ok }) => {
          missed = 0
          if (!ok && talk === is) ends('The spending limit of this test is reached. Start it again to go on.')
        },
        () => {
          missed += 1
          if (missed > 1 && talk === is) ends('The program of this test on your computer doesn’t answer.')
        },
      )
    }, 5000),
  )
}
function watches(is: Talk): void {
  const { peer, mic, hears } = is
  peer.addEventListener('connectionstatechange', () => {
    if (talk !== is) return
    if (peer.connectionState === 'failed')
      ends(
        is.line.readyState === 'connecting'
          ? 'No connection to the voice came about. Your network may not allow it.'
          : 'The connection to the voice was lost.',
      )
    else hears.weak(peer.connectionState === 'disconnected')
  })
  for (const track of mic.getAudioTracks())
    track.addEventListener('ended', () => {
      if (talk === is) hears.unplugged()
    })
}

const gathered = (peer: RTCPeerConnection) =>
  new Promise<void>((done) => {
    const look = () => {
      if (peer.iceGatheringState === 'complete') done()
    }
    peer.addEventListener('icegatheringstatechange', look)
    window.setTimeout(done, 3000)
    look()
  })
const SOUND = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
const micOf = () => navigator.mediaDevices.getUserMedia({ audio: SOUND })

/** Why there is no talk, and whether it is the microphone. */
export class NoTalk extends Error {
  /** The microphone is not allowed, or there is none that can be used. */
  readonly mic: 'blocked' | 'none' | null
  constructor(why: string, mic: NoTalk['mic'] = null) {
    super(why)
    this.mic = mic
  }
}
function noMic(e: unknown): NoTalk {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError')
    return new NoTalk(
      'Your browser is blocking the microphone. Allow it from the address bar, and try again.',
      'blocked',
    )
  if (name === 'NotFoundError') return new NoTalk('No microphone was found. Connect one, and try again.', 'none')
  return new NoTalk('The microphone can’t be used. Another program may have it.', 'none')
}

/** `alone`: she only talks, and nothing is made (live-talk.ts). */
export async function begins(hears: Hears, alone = false): Promise<void> {
  if (talk) return
  const mic = await micOf().catch((e: unknown) => {
    throw noMic(e)
  })
  const peer = new RTCPeerConnection()
  const sound = new Audio()
  sound.autoplay = true
  const is: Talk = {
    peer,
    mic,
    sound,
    line: peer.createDataChannel('oai-events'),
    call: null,
    timers: [],
    meters: [],
    hears,
  }
  talk = is
  is.meters.push(meterOf(mic))
  for (const track of mic.getTracks()) peer.addTrack(track, mic)
  peer.addEventListener('track', ({ streams: [stream] }) => {
    if (!stream) return
    sound.srcObject = stream
    is.meters[1] = meterOf(stream)
  })
  is.line.addEventListener('message', ({ data }) => {
    if (talk !== is) return
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as the service's own reference has it
    const e = JSON.parse(String(data)) as Event
    HEARS[e.type]?.(e, is)
  })
  watches(is)
  listens(is)
  try {
    await peer.setLocalDescription(await peer.createOffer())
    await gathered(peer)
    const { sdp, call } = await ask('voice', { sdp: peer.localDescription?.sdp, alone })
    // Ended while it was still beginning: the server is told, for it counts from now on.
    if (talk !== is) return void ask('ended', { call })
    is.call = call
    await peer.setRemoteDescription({ type: 'answer', sdp })
    signs(is)
  } catch (e) {
    const why = e instanceof NoTalk ? e.message : whyOf(e)
    if (talk === is) {
      hears.over = () => undefined
      ends()
    }
    throw new NoTalk(why)
  }
}

/** The microphone is there again, or another one. */
export async function micAgain(): Promise<void> {
  const is = talk
  if (!is) return
  const mic = await micOf().catch((e: unknown) => {
    throw noMic(e)
  })
  const [track] = mic.getAudioTracks()
  const sender = is.peer.getSenders().find((one) => one.track?.kind === 'audio')
  if (!track || !sender) throw new NoTalk('The microphone can’t be used.', 'none')
  await sender.replaceTrack(track)
  for (const old of is.mic.getTracks()) old.stop()
  is.mic = mic
  is.meters[0]?.ends()
  is.meters[0] = meterOf(mic)
  track.addEventListener('ended', () => {
    if (talk === is) is.hears.unplugged()
  })
}
