// invoke / mic → RoomAudio (frontend bindings): one LiveKit room connection, outside React. The room is
// transport only: joining, muting, sharing a camera or a screen, or leaving never touches project work
// (architecture 06 §2). Video is attached by the Studio's tiles through `feeds()`.
//
// Sophia (the media bridge, identity `sophia`, standing signed by the API) is not one of the people: she is
// read separately through `sophia()`, from the attributes the bridge sets and from whether her sound actually
// reaches this browser (S1-05A §6.5).
//
// Under a voice qualification grant, which the room token names to its principal alone (A45), the page also tells
// itself its own microphone and Sophia's playback (voice-qualification.ts); without one, nothing of it is attached.
import {
  ConnectionQuality,
  ConnectionState,
  DefaultReconnectPolicy,
  DisconnectReason,
  LocalVideoTrack,
  Room,
  createLocalVideoTrack,
  RoomEvent,
  Track,
  VideoPresets,
  setLogLevel,
  type RoomOptions,
  type Participant,
  type RemoteTrack,
  type TrackPublication,
} from 'livekit-client'
import {
  CHAT_INPUT_TOPIC,
  encodeChatPacket,
  type ChatCaption,
  type ChatInput,
  type ChatNotice,
  type ChatReply,
} from '@sophia/contracts/room-chat'
import type { RoomQualification } from '@sophia/contracts'
import type { CallEnd } from './call-end.ts'
import { RECONNECT_DELAYS_MS } from './call-rejoin.ts'
import type { BackgroundProcessorWrapper } from '@livekit/track-processors'
import { audioElements } from './audio-elements.ts'
import { chosenBackground, type BackgroundId } from './background-preference.ts'
import { backgroundPicture } from './background-pictures.ts'
import { cameraBackground } from './camera-background.ts'
import { deviceChange } from './device-change.ts'
import { incomingCameras } from './incoming-cameras.ts'
import { micWhileConnected } from './mic-while-connected.ts'
import { hearsMuted, hearWhileMuted, mutedWatch } from './muted-speech.ts'
import { chosenDevices, deviceName, type DeviceKind, type MediaDevice } from './device-preference.ts'
import { followingSignal } from './following-signal.ts'
import { POINT_TOPIC, pointSignal, type Point } from './point-signal.ts'
import { HAND_TOPIC, handSignal, type Publish } from './hand-signal.ts'
import { NEXT } from '../../app/next.ts'
import { VISION } from '../../app/vision.ts'
import { standingOf, type RoomParticipant } from './room-view.ts'
import { MEDIAPIPE_BASE, SEGMENTER_FILE } from './mediapipe-path.ts'
import { peopleVolume, type Level } from './people-volume.ts'
import { listenToReactions, type Heard } from './reaction-channel.ts'
import { encodeReaction, REACTION_TOPIC, type ReactionEmoji } from './reactions.ts'
import { isSophia, listenToSophia } from './sophia-channel.ts'
import { sophiaVoice } from './sophia-voice.ts'
import type { SophiaSignal } from './sophia-view.ts'
import { connectWithLevels } from './voice-levels.ts'
import { watchQualification } from './voice-qualification.ts'

// LiveKit logs every connection step at info level. A deployed Studio keeps warnings and errors in the
// console; local development keeps the full trace.
if (!import.meta.env.DEV) setLogLevel('warn')

export type RoomStatus = 'live' | 'reconnecting'

/** LiveKit's reason for a disconnect, as the ending a person can act on; any other is a lost connection. */
const ENDS: Partial<Record<DisconnectReason, CallEnd>> = {
  [DisconnectReason.DUPLICATE_IDENTITY]: 'elsewhere',
  [DisconnectReason.PARTICIPANT_REMOVED]: 'removed',
  [DisconnectReason.ROOM_DELETED]: 'closed',
  [DisconnectReason.ROOM_CLOSED]: 'closed',
}

/** One video a tile can show: someone's camera or shared screen. */
export interface VideoFeed {
  /** Stable per person and source, for React keys. */
  key: string
  identity: string
  source: 'camera' | 'screen'
  local: boolean
  attach: (el: HTMLVideoElement) => void
  detach: (el: HTMLVideoElement) => void
}

export interface RoomConnection {
  sendChat: (packet: ChatInput) => Promise<void>
  setTextMode: (on: boolean) => void
  /** Sophia is read, not heard: the call is in text mode now. */
  textMode: () => boolean
  participants: () => RoomParticipant[]
  /** The `sophia` participant as observed here, or null when she is not in the room. */
  sophia: () => SophiaSignal | null
  /** The browser blocked audio until the person interacts (autoplay). */
  audioBlocked: () => boolean
  /** How loud this person is now, 0…1, read in this browser only (voice-levels.ts); 0 when it can't be read. */
  voiceLevel: (identity: string) => number
  /** How loud Sophia is now, 0…1, the same way. */
  sophiaLevel: () => number
  startAudio: () => Promise<void>
  feeds: () => VideoFeed[]
  setMicrophone: (on: boolean) => Promise<void>
  setCamera: (on: boolean) => Promise<void>
  setScreenShare: (on: boolean) => Promise<void>
  /** Draw a background behind this person on camera, now or when it next turns on (call-backgrounds.md). */
  setBackground: (id: BackgroundId) => Promise<void>
  /** Switch the call's microphone, speaker or camera to a listed device (call-devices.md). */
  switchDevice: (kind: DeviceKind, id: string) => Promise<void>
  /** What this person follows, said to the members in the call (following-signal.ts); sent only when it changes. */
  setFollowing: (versionId: string | null) => Promise<void>
  /** A reaction to everyone in the call, on its own topic (call-reactions.md). */
  sendReaction: (emoji: ReactionEmoji) => Promise<void>
  /** Raise or lower this person's hand, said to everyone in the call (raise-hand.md). */
  setHand: (raised: boolean) => Promise<void>
  /** Where each person points on a shared screen, by identity (point-signal.ts); and this person, there or no more. */
  points: () => ReadonlyMap<string, Point>
  setPoint: (point: Point | null) => void
  /** How loud a person is in this browser alone, their voice and their screen's sound (people-volume.md). */
  setVolume: (identity: string, level: Level) => void
  /** Others' cameras come to this browser, or not (incoming-video.md); a screen shared always comes. */
  setIncomingVideo: (on: boolean) => void
  leave: () => Promise<void>
  /**
   * Whether this person's microphone was on while the call was last connected: what a dropped call comes back with
   * (call-rejoin.md). LiveKit unpublishes the tracks before it says the call ended, so the end itself can't tell.
   */
  micWas: () => boolean
  /**
   * Whether LiveKit reads the room connected now: not while it resumes its signal (SignalReconnecting, which the dock
   * doesn't show) or reconnects. A live call's beat counts only then (call-rejoin.md).
   */
  connected: () => boolean
}

export interface RoomCallbacks {
  onChat?: (packet: ChatReply) => void
  /** A finished result's card, for every member present, whether they hear Sophia or read her (S6, CX-0022). */
  onNotice?: (packet: ChatNotice) => void
  /** A live caption of what is said aloud, for every member present (CX-0023). */
  onCaption?: (packet: ChatCaption) => void
  /** Captions under way may never get their end here: Sophia left or joined again, or this connection is reconnecting. */
  onCaptionsLost?: () => void
  /** Someone in the room reacted (call-reactions.md). */
  onReaction?: (heard: Heard) => void
  /** Another member raised their hand, by the name the room shows: once per raise (hand-and-sync-announced.md). */
  onHandRaised?: (name: string) => void
  /** Speech heard on this person's microphone while it is off (muted-speech.md). */
  onSpeakingMuted?: () => void
  /** An admin stopped this person's screen share, and it stopped here (A31): never their own stop or the browser's. */
  onHostStoppedScreen?: () => void
  /** An admin turned this person's camera off: never their own press. */
  onHostStoppedCamera?: () => void
  /** Someone joined, left, spoke, muted or shared video: re-read `participants()` and `feeds()`. */
  onChange: () => void
  onStatus: (status: RoomStatus) => void
  /** The call is over, and why (call-end.ts). Leaving on purpose ends it too; the caller knows it asked. */
  /** `selfLeft`: LiveKit left the room itself (CLIENT_INITIATED), as on `pagehide` or `freeze`, not a lost link. */
  onEnded: (why: CallEnd, selfLeft?: boolean) => void
}

/** Their connection carries little, or nothing for a moment, as the server measures it. */
const isWeak = ({ connectionQuality: is }: Participant) =>
  is === ConnectionQuality.Poor || is === ConnectionQuality.Lost

const toView = (p: Participant, local: boolean): RoomParticipant => ({
  identity: p.identity,
  // No name is no name: the views say the one word for it (person-name.ts), never an id.
  name: p.name ?? '',
  speaking: p.isSpeaking,
  micOn: p.isMicrophoneEnabled,
  cameraOn: p.isCameraEnabled,
  screenOn: p.isScreenShareEnabled,
  local,
  standing: standingOf(p.metadata),
  ...(isWeak(p) ? { weak: true } : {}),
  ...(p.joinedAt ? { joinedAt: p.joinedAt.getTime() } : {}),
})

function sophiaSignal(p: Participant | undefined): SophiaSignal | null {
  if (!p) return null
  const track = p.getTrackPublication(Track.Source.Microphone)
  return {
    input: p.attributes['sophia.input'],
    output: p.attributes['sophia.output'],
    audible: !!track?.track && !track.isMuted && p.isSpeaking,
  }
}

type Feeds = (p: Participant, local: boolean) => VideoFeed[]

/**
 * Feeds are cached per track: a tile keeps the same feed object while the track lives, so re-reading
 * the room never detaches and reattaches a playing video.
 */
function videoFeeds(): Feeds {
  const cache = new Map<string, { track: object; feed: VideoFeed }>()
  const feedOf = (p: Participant, pub: TrackPublication | undefined, source: VideoFeed['source'], local: boolean) => {
    const track = pub?.videoTrack
    if (!track || pub.isMuted) return null
    const key = `${p.identity}:${source}`
    const cached = cache.get(key)
    if (cached?.track === track) return cached.feed
    const feed: VideoFeed = {
      key,
      identity: p.identity,
      source,
      local,
      attach: (el) => void track.attach(el),
      detach: (el) => void track.detach(el),
    }
    cache.set(key, { track, feed })
    return feed
  }
  return (p, local) =>
    [
      feedOf(p, p.getTrackPublication(Track.Source.Camera), 'camera', local),
      feedOf(p, p.getTrackPublication(Track.Source.ScreenShare), 'screen', local),
    ].filter((f): f is VideoFeed => f !== null)
}

/** Others' cameras, taken or let go (incoming-cameras.ts), over this room's publications. */
function incomingVideo(room: Room, onChange: () => void): Pick<RoomConnection, 'setIncomingVideo'> {
  const cameras = incomingCameras(
    () => [...room.remoteParticipants.values()].flatMap((person) => [...person.trackPublications.values()]),
    onChange,
  )
  room.on(RoomEvent.TrackPublished, cameras.published)
  return { setIncomingVideo: cameras.set }
}

/**
 * The room's voices (and a shared screen's sound), in hidden audio elements this room owns (audio-elements.ts). While
 * the call reads Sophia, her voice has no element at all (text-mode-quiet.md): LiveKit's startAudio would unmute one.
 */
function remoteAudio(room: Room) {
  const elements = audioElements<RemoteTrack, HTMLMediaElement>((el, whose) => {
    el.dataset.sophiaRoomAudio = whose
    document.body.append(el)
  })
  // Off lets a member's sound go at once: detached, startAudio can't unmute it before their track stops coming.
  const volume = peopleVolume<HTMLMediaElement>(elements.drop)
  const stop = (track: RemoteTrack) => {
    for (const el of elements.stop(track)) volume.remove(el)
  }
  const sophia = sophiaVoice<RemoteTrack>({ attach: (track) => elements.play(track, 'sophia'), detach: stop })
  room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant) => {
    if (track.kind !== Track.Kind.Audio) return
    if (isSophia(participant)) sophia.add(track)
    // A member's sound plays at the level given them here (people-volume.md); Sophia's keeps the call's.
    else volume.add(elements.play(track, 'member'), participant.identity)
  })
  room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
    if (track.kind !== Track.Kind.Audio) return
    sophia.remove(track)
    stop(track)
  })
  // A sound someone Off publishes (their screen's, or their voice after a rejoin) isn't taken (people-volume.md).
  room.on(RoomEvent.TrackPublished, (publication, participant) => {
    if (!isSophia(participant)) volume.published(publication, participant.identity)
  })
  return { clear: elements.clear, setRead: sophia.setRead, volume }
}

/** Whether this person asked for it to be on, and hasn't asked for it to be off since. */
interface Wanted {
  on: boolean
}

/**
 * A screen share the host stopped (A31, host-more.md) stops here too: the server can only mute it, so this person's
 * share ends, and the browser's capture with it, rather than sending a black screen. The room is told, to say so: only
 * the server mutes a share, as this person's own stop and the browser's «Stop sharing» bar unpublish it.
 */
function stopsWhenHostStops(room: Room, cb: RoomCallbacks): Wanted {
  const camera: Wanted = { on: false }
  room.on(RoomEvent.TrackMuted, (publication, participant) => {
    if (participant !== room.localParticipant) return
    // Their own press mutes it as well: then they no longer want it on.
    if (publication.source === Track.Source.Camera && camera.on) {
      camera.on = false
      cb.onHostStoppedCamera?.()
    }
    if (publication.source !== Track.Source.ScreenShare) return
    void room.localParticipant.setScreenShareEnabled(false).catch(() => undefined)
    cb.onHostStoppedScreen?.()
  })
  return camera
}

const CHANGES = [
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.ActiveSpeakersChanged,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.ParticipantAttributesChanged,
  RoomEvent.AudioPlaybackStatusChanged,
  RoomEvent.ConnectionQualityChanged,
] as const

/**
 * Tells Sophia whether this person reads or hears her (SMC-M03 S6): when it changes, and again whenever she joins or
 * the connection comes back, because her bridge keeps it only while both are in the room. Each one is also the hello
 * after which the bridge sends this page the result cards the exchange has shown (CX-0022). Best effort: a signal
 * that is lost leaves this person a listener, who still finds the result on its work card.
 */
function modeSignal(room: Room, textOnly: () => boolean): () => void {
  const send = () => {
    room.localParticipant
      .publishData(encodeChatPacket({ kind: 'mode', textMode: textOnly() }), {
        reliable: true,
        destinationIdentities: ['sophia'],
        topic: CHAT_INPUT_TOPIC,
      })
      .catch(() => undefined)
  }
  room.on(RoomEvent.ParticipantConnected, (p) => {
    if (isSophia(p)) send()
  })
  room.on(RoomEvent.Reconnected, send)
  return send
}

/** Packets on a topic of their own: to everyone in the call, or to the identities named alone (hand-signal.ts). */
const publishOn =
  (room: Room, topic: string): Publish =>
  (data, to) =>
    room.localParticipant.publishData(data, { reliable: true, topic, ...(to ? { destinationIdentities: to } : {}) })

/**
 * On the pilot, the figures people made, told to each other (figure/told.ts): a part of its own, asked for as the call begins. A build
 * without the pilot has nothing of it, and a page that can't have it shows everyone as their light.
 */
const figures =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? (room: Room) =>
        void import('../figure/told.ts')
          .then(({ FIGURE_TOPIC, figureSignal }) => figureSignal(room, publishOn(room, FIGURE_TOPIC)))
          .catch(() => undefined)
    : null

/** The people in the call, Sophia apart. */
const remotePeople = (room: Room) => [...room.remoteParticipants.values()].filter((p) => !isSophia(p))

/**
 * Who is in the call as the room shows them, with what each said on their own topic: what a member follows
 * (following-signal.ts) and a raised hand (hand-signal.ts); and how this person says their own.
 */
function peopleSignals(room: Room, cb: Pick<RoomCallbacks, 'onChange' | 'onHandRaised'>) {
  const { onChange } = cb
  figures?.(room)
  const following = followingSignal(room, onChange, { resync: VISION })
  const onRaised = (identity: string) => {
    const p = room.remoteParticipants.get(identity)
    if (p) cb.onHandRaised?.(toView(p, false).name)
  }
  const hands = handSignal(room, publishOn(room, HAND_TOPIC), onChange, { onRaised })
  const { localParticipant: me } = room
  const pointing = pointSignal(
    room,
    () => me.identity,
    (data) => me.publishData(data, { reliable: true, topic: POINT_TOPIC }),
    onChange,
  )
  const other = (p: Participant) => ({
    ...toView(p, false),
    following: following.of(p.identity),
    handRaised: hands.raised(p.identity),
  })
  return {
    participants: () => [
      { ...toView(room.localParticipant, true), handRaised: hands.mine() },
      ...remotePeople(room).map(other),
    ],
    setFollowing: (versionId: string | null) => Promise.resolve(following.set(versionId)),
    setHand: hands.set,
    points: pointing.all,
    setPoint: pointing.set,
  }
}

/**
 * The devices of each kind, for a menu (call-devices.md). LiveKit asks for access first where the browser keeps the
 * names back; a refusal rejects, and the menu says how to give it.
 */
export async function listDevices(kind: DeviceKind): Promise<MediaDevice[]> {
  const devices = await Room.getLocalDevices(kind, true)
  return devices.map((d, i) => ({ id: d.deviceId, label: deviceName(kind, d.label, i) }))
}

/** The camera's capture: 720p, from the camera chosen for calls on this device (wanted, not required). */
function cameraCapture() {
  const camera = chosenDevices().videoinput
  return { resolution: VideoPresets.h720.resolution, ...(camera && { deviceId: camera }) }
}

/**
 * The room's options, with the devices chosen for calls on this device (call-devices.md): wanted, not required, so a
 * device unplugged since gives way to another.
 */
function roomOptions(): RoomOptions {
  const chosen = chosenDevices()
  return {
    adaptiveStream: true,
    dynacast: true,
    // 720p cameras and simulcast keep a small room light on bandwidth; tiles receive only what they show.
    videoCaptureDefaults: cameraCapture(),
    ...(chosen.audioinput && { audioCaptureDefaults: { deviceId: chosen.audioinput } }),
    ...(chosen.audiooutput && { audioOutput: { deviceId: chosen.audiooutput } }),
    publishDefaults: { simulcast: true },
    // LiveKit's own tries to keep a cut call, written out (call-rejoin.ts): once spent, the call ends as `dropped` and
    // the room tries once more itself, with a fresh token.
    reconnectPolicy: new DefaultReconnectPolicy([...RECONNECT_DELAYS_MS]),
  }
}

/** A device switch, as LiveKit answers it: false for one that didn't take, which the person hears of as a refusal. */
const switchTo = (room: Room, kind: DeviceKind, id: string) =>
  room.switchActiveDevice(kind, id).then((took) => {
    if (!took) throw new Error(`The ${kind} didn’t switch`)
  })

/**
 * Whether this device can draw a camera background: what @livekit/track-processors 0.8.1 asks of it (WebGL2, offscreen
 * canvases and video frames, and a way to process a track), asked without loading it.
 */
export function backgroundsSupported(): boolean {
  const transformer =
    typeof OffscreenCanvas !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof createImageBitmap !== 'undefined' &&
    !!document.createElement('canvas').getContext('webgl2')
  const processing =
    ('MediaStreamTrackGenerator' in globalThis && 'MediaStreamTrackProcessor' in globalThis) ||
    'captureStream' in HTMLCanvasElement.prototype
  return transformer && processing
}

/** Where the processor finds MediaPipe: the Studio's own copy (mediapipe-assets.ts), never a third party's. */
const MEDIAPIPE = { tasksVisionFileSet: MEDIAPIPE_BASE, modelAssetPath: `${MEDIAPIPE_BASE}/${SEGMENTER_FILE}` }

/** The camera's background (camera-background.ts), drawn by LiveKit's processor loaded on first use. */
/** How long a camera with a background waits for its processor's first drawn frame before it stays off. */
const FIRST_FRAME_MS = 10_000

/**
 * The camera's background (camera-background.ts), drawn by LiveKit's processor loaded on first use. A camera with one is
 * made unpublished and published once a frame is drawn, so the processor's first raw frame never leaves.
 */
function background(room: Room) {
  const drawn = new WeakMap<object, Set<() => void>>()
  return cameraBackground<BackgroundProcessorWrapper, LocalVideoTrack>({
    camera: () => {
      const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track
      return track instanceof LocalVideoTrack ? track : null
    },
    make: async (effect) => {
      const { BackgroundProcessor } = await import('@livekit/track-processors')
      const waiting = new Set<() => void>()
      const processor = BackgroundProcessor({
        ...effect,
        assetPaths: MEDIAPIPE,
        // Each frame drawn tells whoever waits for one.
        onFrameProcessed: () => {
          for (const told of waiting) told()
          waiting.clear()
        },
      })
      drawn.set(processor, waiting)
      return processor
    },
    chosen: chosenBackground(),
    picture: backgroundPicture,
    create: (processor) => createLocalVideoTrack({ ...cameraCapture(), processor }),
    publish: async (track) => {
      await room.localParticipant.publishTrack(track, { source: Track.Source.Camera, simulcast: true })
    },
    unpublish: async (track) => {
      await room.localParticipant.unpublishTrack(track, true)
    },
    drawnFrame: (processor) =>
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('No frame drawn')), FIRST_FRAME_MS)
        drawn.get(processor)?.add(() => {
          clearTimeout(timer)
          resolve()
        })
      }),
  })
}

type DeviceControls = Pick<
  RoomConnection,
  'setMicrophone' | 'setCamera' | 'setBackground' | 'setScreenShare' | 'switchDevice'
>

/**
 * While this person's microphone is off in the call, listen for speech on it, to say «You're muted»
 * (muted-speech.md): on any change of the microphone, a host's mute included, and never once the call is over.
 */
function mutedMicrophone(room: Room, onSpeaking: () => void, textMode: () => boolean | null): () => void {
  const watch = mutedWatch((deviceId) => hearWhileMuted(deviceId, onSpeaking))
  const sync = () =>
    watch.set(
      hearsMuted({
        connected: room.state === ConnectionState.Connected,
        micOn: room.localParticipant.isMicrophoneEnabled,
        textMode: textMode(),
      }),
      room.getActiveDevice('audioinput'),
    )
  // A switched microphone is a new one to listen on; a call that begins muted listens from the start (Codex on #357).
  for (const event of [
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.LocalTrackPublished,
    RoomEvent.ActiveDeviceChanged,
    RoomEvent.Reconnected,
  ])
    room.on(event, sync)
  room.on(RoomEvent.Disconnected, watch.end)
  sync()
  return sync
}

/** This person's devices in the call, each as LiveKit leaves it, not as its answer says (deviceChange). */
function deviceControls(
  room: Room,
  after: (change: Promise<unknown>) => Promise<void>,
  micChanged: () => void,
  camera: Wanted,
): DeviceControls {
  const me = room.localParticipant
  const drawn = background(room)
  return {
    setMicrophone: (on) =>
      after(deviceChange(me.setMicrophoneEnabled(on), () => me.isMicrophoneEnabled === on)).finally(micChanged),
    // The chosen background goes with the capture, so the room never sees what is behind (camera-background.ts).
    // With a background, the camera is made, drawn and only then published (camera-background.ts).
    // The camera's own on and off take their turns with background choices, so neither races the other (Codex on #342).
    setCamera: (on) => {
      camera.on = on
      const plain = () => deviceChange(me.setCameraEnabled(on), () => me.isCameraEnabled === on)
      return after(on ? drawn.turnOn(plain) : drawn.turnOff(plain))
    },
    setBackground: (id) => after(drawn.set(id)),
    // The browser asks which screen, window or tab; its own "Stop sharing" ends the share too.
    setScreenShare: (on) =>
      after(
        deviceChange(
          me.setScreenShareEnabled(on, { audio: true, selfBrowserSurface: 'exclude' }),
          () => me.isScreenShareEnabled === on,
        ),
      ),
    switchDevice: (kind, id) => after(switchTo(room, kind, id)),
  }
}

/**
 * The room's end: LiveKit leaving by itself (the page hidden for good, or frozen) reads as a lost connection, said so,
 * but never tried back on its own (call-rejoin.md).
 */
function endsWith(room: Room, audio: { clear: () => void }, cb: RoomCallbacks): void {
  room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
    audio.clear()
    cb.onEnded((reason !== undefined && ENDS[reason]) || 'dropped', reason === DisconnectReason.CLIENT_INITIATED)
  })
}

/** A change asked of the room, then the page told it changed once it is done. */
const thenChanged =
  (cb: RoomCallbacks) =>
  async (change: Promise<unknown>): Promise<void> => {
    await change
    cb.onChange()
  }

/**
 * The call the token opens: its server, its token and, for a grant's principal only, the grant it names (A45), whose
 * voice receipts are watched after the room's audio, so Sophia's element is attached and marked when one looks for it.
 */
export async function connectRoom(
  serverUrl: string,
  token: string,
  cb: RoomCallbacks,
  qualification?: RoomQualification,
): Promise<RoomConnection> {
  const room = new Room(roomOptions())
  for (const event of CHANGES) room.on(event, cb.onChange)
  const mic = micWhileConnected(room, CHANGES)
  room.on(RoomEvent.Reconnecting, () => cb.onStatus('reconnecting'))
  room.on(RoomEvent.Reconnected, () => cb.onStatus('live'))
  // Text mode, null until the call is told its mode: until then the microphone isn't listened to (hearsMuted).
  let textMode: boolean | null = null
  const audio = remoteAudio(room)
  watchQualification(room, qualification)
  const camera = stopsWhenHostStops(room, cb)
  endsWith(room, audio, cb)
  listenToSophia(room, cb)
  listenToReactions(room, (heard) => cb.onReaction?.(heard))
  const signalMode = modeSignal(room, () => textMode === true)
  const signals = peopleSignals(room, cb)
  const sound = await connectWithLevels(room, serverUrl, token)
  const feedsOf = videoFeeds()
  const after = thenChanged(cb)
  const people = () => remotePeople(room)
  const hearMuted = mutedMicrophone(
    room,
    () => cb.onSpeakingMuted?.(),
    () => textMode,
  )
  return {
    sendChat: (packet) =>
      room.localParticipant.publishData(encodeChatPacket(packet), {
        reliable: true,
        destinationIdentities: ['sophia'],
        topic: CHAT_INPUT_TOPIC,
      }),
    setTextMode: (on) => {
      textMode = on
      audio.setRead(on)
      signalMode()
      hearMuted()
    },
    textMode: () => textMode === true,
    ...signals,
    sophia: () => sophiaSignal([...room.remoteParticipants.values()].find(isSophia)),
    audioBlocked: () => !room.canPlaybackAudio,
    ...sound.levels,
    startAudio: () => after(sound.startAudio()),
    feeds: () => [...feedsOf(room.localParticipant, true), ...people().flatMap((p) => feedsOf(p, false))],
    ...deviceControls(room, after, hearMuted, camera),
    sendReaction: (emoji) =>
      room.localParticipant.publishData(encodeReaction(emoji), { reliable: true, topic: REACTION_TOPIC }),
    setVolume: (identity, level) =>
      audio.volume.set(identity, level, room.remoteParticipants.get(identity)?.trackPublications.values() ?? []),
    ...incomingVideo(room, cb.onChange),
    leave: () => room.disconnect(),
    micWas: mic,
    connected: () => room.state === ConnectionState.Connected,
  }
}
