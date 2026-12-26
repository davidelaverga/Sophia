// LiveKit's place on the fixture page: the fixtures' Vite config resolves the room controller's
// `import('./livekit-room.ts')` (useProjectRoom) to this module, so the real controller runs over a connection
// that reaches no server. It records what it is asked, in order, and can refuse a device or drop the call, as
// LiveKit would report them. What Sophia sends goes through the Studio's own listener (sophia-channel.ts), as bytes
// from her participant on the reply topic. Who else is in the room, what Sophia's participant says and the video
// feeds come from fake-people.ts. Nothing else in the Studio is replaced.
import { RoomEvent, Track, type Room } from 'livekit-client'
import type { RoomQualification } from '@sophia/contracts'
import { CHAT_REPLY_TOPIC, encodeChatPacket, type ChatPacket } from '@sophia/contracts/room-chat'
import type { CallEnd } from '../src/features/voice/call-end.ts'
import { chosenBackground, type BackgroundId } from '../src/features/voice/background-preference.ts'
import { chosenDevices, type DeviceKind, type MediaDevice } from '../src/features/voice/device-preference.ts'
import type { RoomCallbacks, RoomConnection } from '../src/features/voice/livekit-room.ts'
import type { RoomParticipant } from '../src/features/voice/room-view.ts'
import { hearsMuted } from '../src/features/voice/muted-speech.ts'
import { listenToReactions } from '../src/features/voice/reaction-channel.ts'
import { HAND_TOPIC, decodeHand, encodeHand, handSignal, type HandSignal } from '../src/features/voice/hand-signal.ts'
import {
  encodePoint,
  POINT_TOPIC,
  pointSignal,
  type Point,
  type PointSignal,
} from '../src/features/voice/point-signal.ts'
import { REACTION_TOPIC } from '../src/features/voice/reactions.ts'
import { listenToSophia } from '../src/features/voice/sophia-channel.ts'
import { watchQualification } from '../src/features/voice/voice-qualification.ts'
import {
  allowSound,
  feeds,
  nameOf,
  ownFeed,
  onPeopleChange,
  others,
  personId,
  setSophia,
  sophiaSignal,
  soundBlocked,
  viewerSpeaks,
} from './fake-people.ts'
import { VIEWER_NAME } from './demo.ts'
import { TRACKS } from './data.ts'

/** What the room's connection was asked, in order: `connect`, `microphone:on`, `text:off`, `leave`… */
export const asked: string[] = []

/** Leaving waits while held, as a real disconnect can (room-recap checks). */
export const leaving: { held: boolean; fails: boolean; waiting: (() => void)[] } = {
  held: false,
  fails: false,
  waiting: [],
}

/** Turning the microphone on waits while held, as a browser still asking for it does (push-to-talk checks). */
export const enabling: { held: boolean; waiting: (() => void)[] } = { held: false, waiting: [] }

/**
 * Connecting waits while held (`window.fixture.holdConnect`), as LiveKit's connect takes its seconds: the connection is
 * made (`connect` recorded) and handed over once let go.
 */
export const connecting: { held: boolean; waiting: (() => void)[] } = { held: false, waiting: [] }

/** A connection, handed over now or once connecting is let go. */
function handedOver(connection: RoomConnection): Promise<RoomConnection> {
  if (!connecting.held) return Promise.resolve(connection)
  return new Promise((hand) => connecting.waiting.push(() => hand(connection)))
}

/**
 * Turning the microphone off waits while held (`window.fixture.holdMute`), as LiveKit's mute does while a republish
 * settles; a change asked after it waits its turn, as LiveKit's mute lock makes it.
 */
export const disabling: { held: boolean; waiting: (() => void)[] } = { held: false, waiting: [] }
let micTurn: Promise<void> | null = null

/** A microphone change in that order: a held turn-off waits for its release, and what comes after waits for it. */
function inTurn(apply: () => void, held: boolean): Promise<void> {
  const mine = (micTurn ?? Promise.resolve())
    .then(() => (held ? new Promise<void>((resolve) => disabling.waiting.push(resolve)) : undefined))
    .then(apply)
  micTurn = mine
  void mine.then(() => {
    if (micTurn === mine) micTurn = null
  })
  return mine
}

/**
 * A microphone on its way while held arrives when released (`window.fixture.holdMicrophone`), whatever came meanwhile:
 * LiveKit still publishes a late enable after a turn-off stopped waiting for it.
 */
const arrival = (apply: () => void) =>
  new Promise<void>((resolve) =>
    enabling.waiting.push(() => {
      apply()
      resolve()
    }),
  )

/**
 * `refuse=camera`: the browser refuses the camera, as a blocked permission does; `refuse=switch`, a device switch;
 * `refuse=connect`, LiveKit's connect, as a network that can't reach the room does (stale-part-call.md).
 */
const refused = new URLSearchParams(window.location.search).get('refuse')
/** `backgrounds=unsupported`: the device can't draw a camera background (call-backgrounds.md). */
const noBackgrounds = new URLSearchParams(window.location.search).get('backgrounds') === 'unsupported'

/** Whether the device can draw a camera background, as livekit-room.ts asks. */
export const backgroundsSupported = (): boolean => !noBackgrounds

/** `devices=blocked`: the browser refuses access, so no device can be listed (call-devices.md). */
const deviceFixture = new URLSearchParams(window.location.search).get('devices')

/**
 * `part=gone`: LiveKit's part of the Studio is gone from the host, as after a deploy (stale-part-call.md). As the build's
 * preload helper does, Vite says so on the page (`vite:preloadError`, the error as its payload) and the import
 * rejects with that TypeError.
 */
const partGone = new URLSearchParams(window.location.search).get('part') === 'gone'
function gone(): Promise<never> {
  const err = new TypeError('Failed to fetch dynamically imported module')
  window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: err }))
  return Promise.reject(err)
}

/** A connect that fails: its part gone (`part=gone`), or refused as an unreachable room is (`refuse=connect`). */
const notConnected = (): Promise<never> =>
  partGone ? gone() : Promise.reject(new Error('could not establish signal connection'))

/** Two of each kind, the browser's default first where it has one, as Chrome lists them. */
const DEVICES: Record<DeviceKind, MediaDevice[]> = {
  audioinput: [
    { id: 'default', label: 'Default — MacBook Microphone' },
    { id: 'usb-mic', label: 'USB headset' },
  ],
  audiooutput: [
    { id: 'default', label: 'Default — MacBook Speakers' },
    { id: 'usb-out', label: 'USB headset' },
  ],
  videoinput: [
    { id: 'cam-built-in', label: 'FaceTime HD Camera' },
    { id: 'cam-desk', label: 'Desk camera' },
  ],
}

/** The devices of a kind, as LiveKit lists them; refused, as a blocked permission rejects. */
export function listDevices(kind: DeviceKind): Promise<MediaDevice[]> {
  if (partGone) return gone()
  if (deviceFixture === 'blocked') return Promise.reject(blocked())
  if (deviceFixture === 'slow-camera' && kind === 'videoinput')
    return new Promise((resolve) => setTimeout(() => resolve(DEVICES[kind]), 60_000))
  return Promise.resolve(DEVICES[kind])
}

/** A device switch, as the connection records it; `refuse=switch` refuses it, as a device in use does. */
function switchDevice(kind: DeviceKind, id: string): Promise<void> {
  asked.push(`device:${kind}:${id}`)
  return refused === 'switch' ? Promise.reject(blocked()) : Promise.resolve()
}

/** Allow audio, as the connection records it: every voice reaches this browser from now on (fake-people.ts). */
function startAudio(): Promise<void> {
  asked.push('audio:start')
  allowSound()
  return Promise.resolve()
}

/** A typed line to Sophia, as the connection records it. */
function sendChat(): Promise<void> {
  asked.push('chat')
  return Promise.resolve()
}

/** A camera background, as the connection records it; `refuse=background` refuses it, as a device without WebGL. */
function setBackground(id: BackgroundId): Promise<void> {
  asked.push(`background:${id}`)
  return refused === 'background' ? Promise.reject(new Error('No WebGL')) : Promise.resolve()
}

/** The devices the last call opened with, as LiveKit was given them (`window.fixture.devicesOnJoin`). */
export const joined: { devices: Partial<Record<DeviceKind, string>> | null; background: BackgroundId | null } = {
  devices: null,
  background: null,
}

/** The open connection's callbacks, for what the page makes LiveKit say to the call (`linkLost`). */
let callbacks: RoomCallbacks | null = null

/** A connection made: recorded, with the devices it opens with (roomOptions in livekit-room.ts reads the same). */
function connected(cb: RoomCallbacks): void {
  asked.push('connect')
  linkDown = false // a new connection starts with its link up
  joined.devices = chosenDevices()
  joined.background = chosenBackground()
  callbacks = cb
}

/** The call's link is lost for a while, or back, as LiveKit's Reconnecting and Reconnected events say it. */
export function linkLost(lost: boolean): void {
  linkDown = lost
  callbacks?.onStatus(lost ? 'reconnecting' : 'live')
  // Back, as LiveKit's Reconnected: the hand signal clears this person's hand and asks the room (raise-hand.md).
  if (!lost) emit(RoomEvent.Reconnected)
}

/**
 * Whether the link is down (`linkLost`). The microphone the connection keeps for a dropped call (`micWas`) is then left
 * as it was, the strictest a room module could be: a change made while LiveKit reconnects may not be in it, so the
 * checks hold the room controller to what this person chose since (call-rejoin.md, the review's P1).
 */
let linkDown = false

let ended: RoomCallbacks['onEnded'] | null = null
/** The room events this call's Sophia listener waits on, by name. */
let listeners = new Map<string, ((...args: unknown[]) => void)[]>()
/** Sophia's participant as LiveKit shows it: the identity and the standing the API signs. */
const SOPHIA = { identity: 'sophia', metadata: JSON.stringify({ sophia: true }) }

function emit(event: RoomEvent, ...args: unknown[]): void {
  for (const fn of listeners.get(event) ?? []) fn(...args)
}

/** A packet from Sophia, as the bytes her bridge publishes on the reply topic. */
function fromSophia(packet: ChatPacket): void {
  emit(RoomEvent.DataReceived, encodeChatPacket(packet), SOPHIA, undefined, CHAT_REPLY_TOPIC)
}

/**
 * The call ends without this person leaving: lost by default, as LiveKit reports a connection gone. `selfLeft`: LiveKit
 * left the room itself (CLIENT_INITIATED), as it does when the page is hidden for good or frozen.
 */
export function dropCall(why: CallEnd = 'dropped', selfLeft = false): void {
  linkDown = false // the link is gone with the call: the next connection's is its own
  ended?.(why, selfLeft)
}

/** The bridge tells this reader a result is ready, as its chat notice arrives (SMC-M03 S6). */
export function deliverNotice(packet: Parameters<NonNullable<RoomCallbacks['onNotice']>>[0]): void {
  fromSophia(packet)
}

/** A live caption of what is said aloud reaches this member, as the bridge sends one (CX-0023). */
export function deliverCaption(packet: Parameters<NonNullable<RoomCallbacks['onCaption']>>[0]): void {
  fromSophia(packet)
}

/**
 * Someone in the room reacts (`window.fixture.reactFrom`): the bytes their browser would publish on the reaction topic,
 * whatever emoji the check gives, so the Studio's own listener decides what shows (reaction-channel.ts).
 */
export function reactFrom(name: string, emoji: string): void {
  const bytes = new TextEncoder().encode(JSON.stringify({ kind: 'reaction', emoji }))
  emit(RoomEvent.DataReceived, bytes, { identity: `person-${name}`, name, metadata: '{}' }, undefined, REACTION_TOPIC)
}

/** The `n`th other person in the room reacts, as themselves (next-lively.ts). */
export function reactBy(n: number, emoji: string): void {
  const bytes = new TextEncoder().encode(JSON.stringify({ kind: 'reaction', emoji }))
  emit(
    RoomEvent.DataReceived,
    bytes,
    { identity: personId(n), name: nameOf(personId(n)), metadata: '{}' },
    undefined,
    REACTION_TOPIC,
  )
}

/** The `n`th other person raises their hand, or lowers it, as their own page would say it (next-lively.ts). */
export function handBy(n: number, hand: boolean): void {
  const member = { identity: personId(n), metadata: JSON.stringify({ role: 'editor' }) }
  emit(RoomEvent.DataReceived, encodeHand(hand), member, undefined, HAND_TOPIC)
}

/** The `n`th other person points at a place of a shared screen, or no more, as their own page would say it (next-call.ts). */
export function pointBy(n: number, at: Point | null): void {
  const member = { identity: personId(n), metadata: JSON.stringify({ role: 'editor' }) }
  emit(RoomEvent.DataReceived, encodePoint(at), member, undefined, POINT_TOPIC)
}

/** The last hand this page sent, as its bytes (raise-hand.md). */
let handSent: Uint8Array | null = null

/** A hand packet sent, as the connection records it: `hand:up`, `hand:down` or `hand:ask`, and to whom if named. */
function sendHand(data: Uint8Array, to?: string[]): Promise<void> {
  const packet = decodeHand(data)
  const word = !packet ? 'other' : 'ask' in packet ? 'ask' : packet.hand ? 'up' : 'down'
  // A refused send is recorded with a «!» and goes nowhere (`failHandSends`).
  const turnedDown = handRefusals > 0
  handRefusals -= 1
  asked.push(`hand:${word}${turnedDown ? '!' : ''}${to ? `:${to.join(',')}` : ''}`)
  if (turnedDown) return Promise.reject(new Error('Data channel not ready'))
  if (packet && 'hand' in packet) handSent = data
  return Promise.resolve()
}

/** How many of the next hand sends are refused (`window.fixture.failHandSends`). */
let handRefusals = 0

/** The next `n` hand sends are refused, as a data channel still coming back after a reconnect refuses them. */
export function failHandSends(n: number): void {
  handRefusals = n
}

/**
 * What this page last sent of its hand, delivered as from the `n`th other person (`window.fixture.echoHand`): the bytes
 * their page receives from them, read by the Studio's own listener (hand-signal.ts).
 */
export function echoHand(n: number): void {
  if (!handSent) return
  // A member, as the API signs the others here (fake-people.ts): only a member can send a hand.
  const member = { identity: personId(n), metadata: JSON.stringify({ role: 'editor' }) }
  emit(RoomEvent.DataReceived, handSent, member, undefined, HAND_TOPIC)
}

/** A reaction sent, as the connection records it. */
function sendReaction(emoji: string): Promise<void> {
  asked.push(`reaction:${emoji}`)
  return Promise.resolve()
}

/** Sophia's participant leaves the room, as when her bridge lost its link or restarted. */
/** Speech heard on this person's muted microphone (muted-speech.md): the room says it, while the microphone is off. */
let mutedSpeech: () => void = () => undefined
export function speakWhileMuted(): void {
  mutedSpeech()
}

let hostMute: () => void = () => undefined
/**
 * An admin mutes this viewer from the room's server (host-controls.md): the microphone goes off as LiveKit reports it,
 * and this device's own choice (mic-preference.ts) is left as it was.
 */
export function muteByHost(): void {
  hostMute()
}

let hostScreenStop: () => void = () => undefined
/**
 * An admin stops this viewer's screen share from the room's server (A31, host-more.md): the server mutes it, and this
 * page stops sharing, as livekit-room.ts's `stopsWhenHostStops` does.
 */
export function stopScreenByHost(): void {
  hostScreenStop()
}

let hostCameraStop: () => void = () => undefined
/** An admin turns this viewer's camera off from the room's server: it is muted there, and no press of theirs did it. */
export function stopCameraByHost(): void {
  hostCameraStop()
}

let browserScreenEnd: () => void = () => undefined
/** The browser's own «Stop sharing» bar ends this viewer's share: LiveKit unpublishes it; no mute, nobody else acted. */
export function endScreenInBrowser(): void {
  browserScreenEnd()
}

export function sophiaLeaves(): void {
  setSophia(null)
  emit(RoomEvent.ParticipantDisconnected, SOPHIA)
}

const blocked = () => new DOMException('Permission denied', 'NotAllowedError')

/** The standing the API signed into this viewer's token: a member's, unless the page says (the guest's, join.tsx). */
let signed: RoomParticipant['standing'] = 'admin'

/** The viewer's token is signed with this standing from the next connection on, as the API signs a guest's. */
export function signViewerAs(standing: RoomParticipant['standing']): void {
  signed = standing
}

/** The viewer's identity in the call. */
export const VIEWER_ID = '00000000-0000-4000-8000-0000000000a1'

/** How loud each voice is now, by identity (`window.fixture.voiceLevel`): 0 until a check says otherwise. */
const levels = new Map<string, number>()

/** A voice's level from now on: `sophia`, the viewer (0) or the `n`th other person. */
export function setVoiceLevel(who: 'sophia' | number, level: number): void {
  levels.set(who === 'sophia' ? 'sophia' : who === 0 ? VIEWER_ID : personId(who), level)
}

/** The levels as the room's connection reads them (voice-levels.ts in the Studio). */
const voices = {
  voiceLevel: (identity: string) => levels.get(identity) ?? 0,
  sophiaLevel: () => levels.get('sophia') ?? 0,
}

/** The viewer as LiveKit lists the local participant, devices off until the call turns them on. */
const viewer = (): RoomParticipant => ({
  identity: VIEWER_ID,
  name: VIEWER_NAME,
  speaking: false,
  micOn: false,
  cameraOn: false,
  screenOn: false,
  local: true,
  standing: signed,
})

/** What the page said it follows, last (following-signal.ts sends only a change). */
let said: string | null = null
/** Others' cameras come to this page, or not (incoming-video.md): as the connection records it. */
let incoming = true
const mine = (me: RoomParticipant) => [
  ...(me.cameraOn ? [ownFeed(me.identity)] : []),
  ...(me.screenOn ? [ownFeed(me.identity, 'screen')] : []),
]
const theirs = () => feeds().filter((f) => incoming || f.source !== 'camera')

/** What the page says it follows, as the room's connection records it: only a change is sent. */
function sayFollowing(versionId: string | null): Promise<void> {
  if (versionId !== said) asked.push(`following:${versionId ?? ''}`)
  said = versionId
  return Promise.resolve()
}

/**
 * Detached audio elements kept to attach again, as LiveKit keeps them (`recycledElements`, livekit-client 2.22.3): one
 * at most, and the next audio track attached without an element takes it, whoever's it is and in whichever call.
 */
const recycled: HTMLAudioElement[] = []

/** The voices on the page (`voicesArrive`), each with its track: they go when they leave or the call ends. */
const voiceElements = new Map<HTMLAudioElement, { trackSid: string; who: object }>()

type Voice = 'sophia' | 'member'

/** The grant a room token may name (A45), for its principal alone. */
type Grant = RoomQualification

/** Whose voice: its first track and its participant. */
const VOICES: Record<Voice, { trackSid: string; who: object }> = {
  sophia: { trackSid: TRACKS.sophia, who: SOPHIA },
  member: { trackSid: TRACKS.member, who: { identity: personId(1), metadata: '{}' } },
}

/** How many times each voice arrived: each later arrival is a track published anew, `<first sid>-2`, `-3`… */
const arrived: Record<Voice, number> = { sophia: 0, member: 0 }

/** As LiveKit's `attach()` and remoteAudio: a recycled element if one is free, else a new one, marked whose voice. */
function attachVoice(voice: Voice): void {
  const { who } = VOICES[voice]
  arrived[voice] += 1
  const trackSid = arrived[voice] === 1 ? VOICES[voice].trackSid : `${VOICES[voice].trackSid}-${arrived[voice]}`
  const free = recycled.findIndex((e) => e.parentElement === null)
  const [kept] = free === -1 ? [] : recycled.splice(free, 1)
  const el = kept ?? document.createElement('audio')
  el.dataset.sophiaRoomAudio = voice
  document.body.append(el)
  voiceElements.set(el, { trackSid, who })
  emit(RoomEvent.TrackSubscribed, { kind: Track.Kind.Audio, attachedElements: [el] }, { trackSid }, who)
}

/**
 * Sophia's voice and the first other person's reach this page, in this order, as LiveKit attaches a subscribed track
 * (remoteAudio in livekit-room.ts): an audio element each, marked whose it is as remoteAudio marks it. They carry no
 * sound of their own; a check gives them one.
 */
export function voicesArrive(order: readonly Voice[] = ['sophia', 'member']): void {
  for (const voice of order) attachVoice(voice)
}

/**
 * The voices' tracks are unsubscribed, in the order they came, as remoteAudio and LiveKit's `detach()` do it: each
 * element paused, removed and kept to attach again if none is kept yet, then its track's TrackUnsubscribed.
 */
export function voicesLeave(): void {
  for (const [el, { trackSid, who }] of voiceElements) {
    el.pause()
    if (!recycled.some((e) => e.parentElement === null)) recycled.push(el)
    el.remove()
    emit(RoomEvent.TrackUnsubscribed, { kind: Track.Kind.Audio, attachedElements: [] }, { trackSid }, who)
  }
  voiceElements.clear()
}

/** The viewer's microphone as LiveKit publishes it: its publication, and the MediaStreamTrack it carries. */
const MICROPHONE = {
  source: Track.Source.Microphone,
  trackSid: TRACKS.microphone,
  track: { mediaStreamTrack: { id: TRACKS.microphoneTrack } },
}

/**
 * The call's tracks as LiveKit keeps them (G7 voice receipts, voice-qualification.ts): the microphone is published the
 * first time it turns on (turned off, it is muted, not unpublished). When the call ends, the others' tracks go first,
 * their elements with them, then the microphone is unpublished.
 */
function callTracks() {
  let published = false
  return {
    microphoneOn: () => {
      if (published) return
      published = true
      emit(RoomEvent.LocalTrackPublished, MICROPHONE)
    },
    end: () => {
      voicesLeave()
      if (published) emit(RoomEvent.LocalTrackUnpublished, MICROPHONE)
      published = false
    },
  }
}

/** LiveKit's room as far as the listeners use it: `on` keeps what they listen for, for the page to emit. */
function fakeRoom(): Pick<Room, 'on'> {
  listeners = new Map()
  const room = {
    on: (event: string, fn: (...args: unknown[]) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), fn])
    },
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the one method the listeners use
  return room as unknown as Pick<Room, 'on'>
}

/** How long the browser asks for the camera, or for which window to share, before it is given (`window.call`, next-call.ts). */
export const browserAsks = { ms: 0 }

/**
 * The viewer's devices, switched as LiveKit does: what is asked is recorded, a refused one rejects, and a microphone
 * held on its way (`window.fixture.holdMicrophone`) arrives when released.
 */
function deviceSwitch(me: RoomParticipant, changed: () => void, micPublished: () => void) {
  return (name: 'microphone' | 'camera' | 'screen', key: 'micOn' | 'cameraOn' | 'screenOn') => (on: boolean) => {
    asked.push(`${name}:${on ? 'on' : 'off'}`)
    if (on && refused === name) return Promise.reject(blocked())
    const apply = () => {
      me[key] = on
      if (name === 'microphone' && on) micPublished()
      changed()
    }
    return name === 'microphone' ? spoken(on, apply) : given(on, apply)
  }
}

/** The microphone, held on its way or in its turn (`enabling`, `disabling`). */
function spoken(on: boolean, apply: () => void): Promise<void> {
  if (on && enabling.held) return arrival(apply)
  if (micTurn !== null || (!on && disabling.held)) return inTurn(apply, !on && disabling.held)
  apply()
  return Promise.resolve()
}

/** Once the browser has asked, where it does. */
async function given(asks: boolean, apply: () => void): Promise<void> {
  if (asks && browserAsks.ms > 0) await new Promise((resolve) => setTimeout(resolve, browserAsks.ms))
  apply()
}

/** Text mode, null until the call is told its mode just after it connects (enterCall), as the room is. */
type CallMode = { text: boolean | null }

/**
 * What reaches this viewer while the connection is open: speech heard on a muted microphone (only where the room
 * listens: hearsMuted), an admin's mute, an admin's stop of their screen, and the browser's own end of it.
 */
function fromTheServer(
  me: RoomParticipant,
  cb: RoomCallbacks,
  open: () => boolean,
  changed: () => void,
  mode: CallMode,
): void {
  mutedSpeech = () => {
    if (hearsMuted({ connected: open(), micOn: me.micOn, textMode: mode.text })) cb.onSpeakingMuted?.()
  }
  hostMute = () => {
    if (!open()) return
    me.micOn = false
    changed()
  }
  hostScreenStop = () => {
    if (!open() || !me.screenOn) return
    asked.push('screen:off')
    me.screenOn = false
    changed()
    cb.onHostStoppedScreen?.()
  }
  hostCameraStop = () => {
    if (!open() || !me.cameraOn) return
    me.cameraOn = false
    changed()
    cb.onHostStoppedCamera?.()
  }
  browserScreenEnd = () => {
    if (!open() || !me.screenOn) return
    me.screenOn = false
    changed()
  }
}

/** The microphone as last seen with the link up (see `linkDown`), told on each change, an admin's mute included. */
function keptMic(me: RoomParticipant, cb: RoomCallbacks) {
  let on = me.micOn
  return {
    changed: () => {
      if (!linkDown) on = me.micOn
      cb.onChange()
    },
    micWas: () => on,
  }
}

interface Signals {
  hands: HandSignal
  pointing: PointSignal
}

/**
 * A new connection's room, as the Studio's own listeners hear it: Sophia's packets (sophia-channel.ts), reactions and,
 * under a grant, the voice receipts (voice-qualification.ts). Its listeners replace the last connection's.
 */
function listenAnew(cb: RoomCallbacks, qualification: RoomQualification | undefined): Signals {
  const room = fakeRoom()
  listenToSophia(room, cb)
  listenToReactions(room, (heard) => cb.onReaction?.(heard))
  watchQualification(room, qualification)
  handSent = null // a new connection has sent no hand yet
  // A raise said as a new one, by the name the room shows (hand-and-sync-announced.md), as livekit-room.ts does.
  const onRaised = (identity: string) => {
    const p = others().find((o) => o.identity === identity)
    if (p) cb.onHandRaised?.(p.name)
  }
  const changed = () => cb.onChange()
  return {
    hands: handSignal(room, sendHand, changed, { onRaised }),
    pointing: pointSignal(
      room,
      () => VIEWER_ID,
      () => Promise.resolve(),
      changed,
    ),
  }
}

/** Leaving, as LiveKit leaves: this page's end told first, then the call's tracks go; a slow or failed disconnect too. */
function leaveRoom(still: () => boolean, cb: RoomCallbacks, done: () => void): Promise<void> {
  asked.push('leave')
  // LiveKit says the room disconnected when this page leaves it too (CLIENT_INITIATED): the room controller decides
  // whether that end is still its call's.
  if (still()) cb.onEnded('dropped', true)
  done()
  // A slow disconnect (`window.fixture.holdLeave`): it ends when released.
  if (leaving.fails) return Promise.reject(new Error('Disconnect failed'))
  return leaving.held ? new Promise<void>((resolve) => leaving.waiting.push(resolve)) : Promise.resolve()
}

/** Everyone in the call as LiveKit lists them, with the hands the Studio's own signal heard (hand-signal.ts). */
const everyone = (me: RoomParticipant, hands: HandSignal) => () => [
  { ...me, speaking: viewerSpeaks(), handRaised: hands.mine() },
  ...others().map((p) => ({ ...p, handRaised: hands.raised(p.identity) })),
]

/** The token's server and secret reach no server here; only the grant it may name is read (A45). */
export function connectRoom(_url: string, _token: string, cb: RoomCallbacks, grant?: Grant): Promise<RoomConnection> {
  if (partGone || refused === 'connect') return notConnected()
  connected(cb)
  said = null // a new connection has said nothing yet, as following-signal.ts starts each one
  const me = viewer()
  const mode: CallMode = { text: null }
  let open = true
  const { hands, pointing } = listenAnew(cb, grant)
  const tracks = callTracks()
  // Nothing more is heard from a room this connection left or lost, as LiveKit emits nothing after a disconnect.
  onPeopleChange(() => {
    if (open) cb.onChange()
  })
  const mic = keptMic(me, cb)
  fromTheServer(me, cb, () => open, mic.changed, mode)
  const close = () => {
    open = false
    tracks.end()
  }
  ended = (why, selfLeft) => {
    if (!open) return
    close()
    cb.onEnded(why, selfLeft)
  }
  const device = deviceSwitch(me, mic.changed, tracks.microphoneOn)
  return handedOver({
    sendChat,
    setTextMode: (on) => {
      asked.push(`text:${on ? 'on' : 'off'}`)
      mode.text = on
    },
    textMode: () => mode.text === true,
    micWas: mic.micWas,
    connected: () => open && !linkDown,
    participants: everyone(me, hands),
    sophia: sophiaSignal,
    audioBlocked: soundBlocked,
    ...voices,
    startAudio,
    feeds: () => [...mine(me), ...theirs()],
    setMicrophone: device('microphone', 'micOn'),
    setCamera: device('camera', 'cameraOn'),
    setScreenShare: device('screen', 'screenOn'),
    switchDevice,
    setBackground,
    sendReaction,
    setHand: hands.set,
    points: pointing.all,
    setPoint: pointing.set,
    setIncomingVideo: (on) => {
      asked.push(`incoming:${on ? 'on' : 'off'}`)
      incoming = on
      cb.onChange()
    },
    setFollowing: sayFollowing,
    setVolume: (identity, level) => {
      asked.push(`volume:${identity}:${String(level)}`)
    },
    leave: () => leaveRoom(() => open, cb, close),
  })
}
