// invoke / mic / finishExchange → the room dock (frontend bindings): one floating control for the room.
// Before joining it offers to join; in the room it holds microphone, camera, screen, the input floor
// and leave. Nothing here changes project work. Its height (a note, a second row on a phone) is the room's
// --dock-h, so the words and the video above always clear it.
import { MAP } from '../../app/map.ts'
import { haveDoor } from '../map/foot.ts'
import { useQueryClient } from '@tanstack/react-query'
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { ExchangeReceipt, Snapshot } from '@sophia/contracts'
import { Icon, SwapLabel, Tip } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { transferInputFloor, type ApiError } from '../../api/client.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import type { DeviceKind } from './device-preference.ts'
import { BeforeJoin } from './BeforeJoin.tsx'
import { DeviceCheck } from './DeviceCheck.tsx'
import { DOCK, offersFloor } from './dock-words.ts'
import { FootMore } from './FootMore.tsx'
import { JoinWords } from './JoinWords.tsx'
import { DeviceMenu } from './DeviceMenu.tsx'
import { micOnJoin, useMicOnJoin } from './mic-preference.ts'
import { usePushToTalk } from './usePushToTalk.ts'
import { useMirror } from './mirror-preference.ts'
import { callClock, callClockWords } from './call-clock.ts'
import { noteRole, RELOADED_IN_CALL } from './call-end.ts'
import { STALE_PART } from './part-gone.ts'
import { StalePart } from './StalePart.tsx'
import { ShortcutScope } from '../../app/shortcuts.ts'
import { useNow } from '../../app/use-now.ts'
import { useFocusKept } from '../../app/useFocusKept.ts'
import { PassMenu } from './PassMenu.tsx'
import { ReactMenu } from './ReactMenu.tsx'
import { CallPip } from './CallPip.tsx'
import { Reactions } from './Reactions.tsx'
import { roomKey } from './room-keys.ts'
import { shortName, type FloorView, type RoomParticipant } from './room-view.ts'
import { LookingIndicator, SophiaControls, StopLooking } from './SophiaControls.tsx'
import type { SophiaView } from './sophia-view.ts'
import { SOUND_BLOCKED, soundView } from './sound-view.ts'
import type { ProjectRoom } from './useProjectRoom.ts'
import { DockMore } from './DockMore.tsx'
import type { WayBack } from './useReloadOffer.ts'
import { facesOf, type RoomPresence } from './room-presence.ts'
import { useRoomPresence } from './useRoomPresence.ts'
import { DockWord } from './DockWord.tsx'
import { useFigureParts } from './figures.tsx'
import { FLOOR } from './floor-words.ts'
import { HearMe } from './HearMe.tsx'
import { Toggle } from './DockToggle.tsx'
import { useDockFit } from './useDockFit.ts'
import { useProjectGo } from '../studio/project-go.tsx'
import { useMedia } from '../../app/useMedia.ts'

interface Props {
  room: ProjectRoom
  floor: FloorView
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  /** Sophia as observed: what the dock offers her (sophia-view.ts). */
  sophia: SophiaView
  /** The floor was passed and the receipt says to whom: the stage shows it leave at once. */
  onPassed: (nextActorId: string) => void
  /** A reload in the call: the way back, held by the stage so J and the palette join as Join does (useReloadOffer). */
  back: WayBack
}

/** Screen sharing needs getDisplayMedia, which phones do not offer; an insecure page has no mediaDevices. */
export const canShareScreen = 'mediaDevices' in navigator && 'getDisplayMedia' in navigator.mediaDevices

/** What each device opener lists (call-devices.md): beside the microphone, the camera, and Join. */
const AUDIO: readonly DeviceKind[] = ['audioinput', 'audiooutput']
const VIDEO: readonly DeviceKind[] = ['videoinput']

/** The dock's height, notes included, as --dock-h on the room around it. */
function useDockHeight(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const wrap = ref.current
    const room = wrap?.closest<HTMLElement>('.room-stage')
    if (!wrap || !room) return undefined
    const observer = new ResizeObserver(() => {
      room.style.setProperty('--dock-h', `${String(Math.ceil(wrap.getBoundingClientRect().height))}px`)
    })
    observer.observe(wrap)
    return () => {
      observer.disconnect()
      room.style.removeProperty('--dock-h')
    }
  }, [ref])
}

/**
 * The room's note (noteRole): a failure said at once, an alert added with its words; the connection's three said
 * politely, from a line there before it speaks (a live region added with its words is often not read), out of sight
 * while it says nothing.
 */
export function DockNote({ note, className }: { note: string | null; className: string }) {
  const polite = note !== null && noteRole(note) === 'status'
  // A part gone after a deploy: the line with its Reload (stale-part-call.md).
  const stale = note === STALE_PART
  return (
    <>
      {note && !polite && (
        <p className={className} role="alert">
          {note}
        </p>
      )}
      <p className={stale ? `${className} dock-stale` : polite ? className : 'sr-only'} role="status">
        {stale ? <StalePart takeFocus /> : polite ? note : null}
      </p>
    </>
  )
}

/**
 * Its part gone after a deploy (stale-part-call.md): only Reload is offered, beside the note. Try again could never
 * succeed in this tab, which keeps the failed part until a reload (Luis 2026-10-22).
 */
export const partGone = (room: ProjectRoom): boolean => room.error === STALE_PART

export function RoomDock(props: Props) {
  const { room } = props
  const live = room.status === 'live' || room.status === 'reconnecting'
  const wrap = useRef<HTMLDivElement>(null)
  useDockHeight(wrap)
  // Join, then the microphone once in; Leave, then Join once out: the call's anchor takes a focus a key's press lost
  // (a mouse's leaves it on the page, where Space is push-to-talk).
  useFocusKept(wrap, '[data-call-anchor]', true)
  useDockFit(wrap)
  const micOn = !!room.participants.find((p) => p.local)?.micOn
  const talking = usePushToTalk(micOn, room, live)
  const note = room.mediaError ?? room.error
  const sound = soundView(room, props.sophia)
  const { back, said } = useWayBack(props, note, live)
  // Who is in before this person joins (one-truth.md): Join shows them, as Home and Work's card do.
  const presence = useRoomPresence(props.projectId, props.identity, !live)
  return (
    <>
      {/* Beside the dock, not in it: the dock's measured height (--dock-h) is the dock's alone. */}
      <Reactions shown={room.reactions} />
      <div ref={wrap} className="dock-wrap">
        <LookingIndicator text={props.sophia.looking}>
          {props.snapshot && (
            <StopLooking snapshot={props.snapshot} projectId={props.projectId} identity={props.identity} />
          )}
        </LookingIndicator>
        {/* What stopped a device, or why this person is out of the call: a failed join, or a call that ended. */}
        <DockNote note={said} className="dock-note" />
        <Asking for={room.asking} />
        <SoundBlocked shown={sound.notice} room={room} />
        {/* Speech on a muted microphone (muted-speech.md): said while it is still off. */}
        {live && room.mutedHint && !micOn && (
          <p className="dock-note" role="status">
            You’re muted. Hold Space to talk, or turn the microphone on.
          </p>
        )}
        {/* Space held while muted (push-to-talk.md): said while it lasts. */}
        {talking && (
          <p className="dock-note" role="status">
            Talking. Let go of Space to mute again.
          </p>
        )}
        {MAP && <div className="door-at" ref={haveDoor} />}
        <nav className="dock" aria-label="Room controls">
          {live ? (
            <LiveControls {...props} sophiaAllow={sound.sophiaAllow} />
          ) : (
            <RestControls room={room} presence={presence} onJoin={back.join} />
          )}
        </nav>
      </div>
    </>
  )
}

/** What the browser is asking this person for: once it is seen to take a moment. */
const TAKES = 350
function Asking({ for: device }: { for: ProjectRoom['asking'] }) {
  const [late, setLate] = useState<ProjectRoom['asking']>(null)
  useEffect(() => {
    if (!device) {
      setLate(null)
      return undefined
    }
    const timer = setTimeout(() => setLate(device), TAKES)
    return () => clearTimeout(timer)
  }, [device])
  const says = late && DOCK.asks[late]
  return says ? (
    <p className="dock-note" role="status">
      {says}
    </p>
  ) : null
}

interface JoinProps {
  room: ProjectRoom
  presence: RoomPresence
  onJoin: (() => void) | null
}

/** Out of the call: what a join would turn on, where that is said, Join itself, and the check before it. */
function RestControls({ room, presence, onJoin }: JoinProps) {
  const gone = partGone(room)
  return (
    <>
      {DOCK.said && !room.textMode && !gone && <BeforeJoin empty={presence.known && presence.people.length === 0} />}
      {!gone && <JoinButton {...{ room, presence, onJoin }} />}
      <CheckOpener room={room} />
      <TextMode on={room.textMode} onVoice={() => void room.setTextMode(false)} />
      <RejoinLeave room={room} />
      <FootMore />
    </>
  )
}

/** A press on a line that goes with it: the focus goes first to the call's anchor in the dock (the microphone). */
const handingFocus = (act: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
  e.currentTarget
    .closest('.dock-wrap')
    ?.querySelector<HTMLElement>('[data-call-anchor]')
    ?.focus({ preventScroll: true })
  act()
}

/**
 * The browser blocked the call's sound (sound-blocked-others.md): said as a polite status, mounted with the dock so its
 * words are announced when they come, and out of the layout while it says nothing (theme.css). It never takes the
 * focus; a press hands it to the microphone beside it.
 */
function SoundBlocked({ shown, room }: { shown: boolean; room: ProjectRoom }) {
  return (
    <p className={shown ? 'dock-note dock-sound' : 'dock-sound'} role="status">
      {shown && (
        <>
          <span>{SOUND_BLOCKED}</span>
          <span className="dock-sound-acts">
            <button type="button" className="text-button" onClick={handingFocus(() => void room.startAudio())}>
              Allow audio
            </button>
            <button type="button" className="text-button" onClick={handingFocus(room.putSoundNoticeAway)}>
              Not now
            </button>
          </span>
        </>
      )}
    </p>
  )
}

/**
 * While a dropped call's one try back in waits or runs (call-rejoin.md), Leave stays beside Join: it stops the try, and
 * the room rests. The focus goes to Join beside it once the room has.
 */
export function RejoinLeave({ room }: { room: ProjectRoom }) {
  return room.rejoining ? <StopRejoin room={room} /> : null
}

/**
 * The focus on this Leave when the try ends goes on to the call's own Leave (`data-dock-key`), drawn in its place, or
 * to Try again when the try failed, instead of to the page. Read before the button leaves the page, so the focus is
 * still known.
 */
function useFocusOnToLeave(button: RefObject<HTMLButtonElement | null>) {
  useLayoutEffect(() => {
    const el = button.current
    return () => {
      if (!el || document.activeElement !== el) return
      const dock = el.closest('.dock-wrap, .mini-dock')
      // Back in, the call's Leave; a try that failed, Try again.
      requestAnimationFrame(() => {
        const next = dock?.querySelector<HTMLElement>('[data-dock-key="leave"]:not(:disabled)')
        const anchor = dock?.querySelector<HTMLElement>('[data-call-anchor]:not(:disabled)')
        ;(next ?? anchor)?.focus({ preventScroll: true })
      })
    }
  }, [button])
}

function StopRejoin({ room }: { room: ProjectRoom }) {
  const button = useRef<HTMLButtonElement>(null)
  useFocusOnToLeave(button)
  const stop = (e: React.MouseEvent<HTMLButtonElement>) => {
    const group = e.currentTarget.parentElement
    void room.leave().then(() => {
      requestAnimationFrame(() =>
        group?.querySelector<HTMLElement>('[data-call-anchor]')?.focus({ preventScroll: true }),
      )
    })
  }
  return (
    <button
      ref={button}
      type="button"
      className="round leave has-tip"
      aria-label="Leave the room"
      data-dock-key="leave"
      onClick={stop}
    >
      <Icon name="leave" />
      <Tip label="Leave the room" />
    </button>
  )
}

/** How the next join starts, as Join's tip says it: in text mode (kept after a lost connection), or by voice. */
export const joinTip = (textMode: boolean) =>
  textMode
    ? 'You join typing to Sophia, with your microphone off'
    : micOnJoin()
      ? 'You join with your microphone on'
      : 'You join with your microphone off'

/** By its words; on a phone as the two beside it, under what stands for it. */
const SeeFirst = () => (
  <>
    <Icon name="eye" />
    <span className="dock-state">See yourself first</span>
    <span className="dock-under" aria-hidden>
      See yourself
    </span>
  </>
)

/**
 * Beside Join: the check before joining (device-check.md), the camera's picture, the voice's meter and the devices.
 * Its sheet goes over the page, not inside the dock, whose blur would hold a fixed sheet within its own box.
 */
function CheckOpener({ room }: { room: ProjectRoom }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="device-menu device-check-open">
      <button
        type="button"
        className="device-open has-tip"
        aria-label="Check audio and video"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {DOCK.said ? <SeeFirst /> : <Icon name="chevron" />}
        <Tip label={DOCK.said ? 'See and hear yourself first' : 'Check audio and video'} />
      </button>
      {open &&
        createPortal(
          <DeviceCheck
            list={room.listDevices}
            onChoose={(kind, id) => void room.switchDevice(kind, id)}
            onClose={() => setOpen(false)}
            onJoin={(chosen) => {
              setOpen(false)
              void room.join(chosen)
            }}
          />,
          document.body,
        )}
    </span>
  )
}

/**
 * A reload in the call: the way back, offered once (call-way-back.md), and what the dock's one polite line says: its
 * note, else the reload, once that line is in the page (a live region born full is often not read).
 */
function useWayBack({ back }: Props, note: string | null, live: boolean) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const offered = back.offer !== null && !live && mounted
  return { back, said: note ?? (offered ? RELOADED_IN_CALL : null) }
}

/** Join, with who is in; after a reload in the call, as the call was (`onJoin`, useReloadOffer). */
function JoinButton({ room, presence, onJoin }: JoinProps) {
  // Its tip says the microphone's default (joinTip): drawn again as Settings changes it (Codex P2 on #398).
  useMicOnJoin()
  const label = room.status === 'joining' ? 'joining' : room.status === 'failed' ? 'retry' : 'join'
  // Who is in, as Work's card shows it: their initials where the dot was, a guest's ringed apart (A73), and their names
  // for a screen reader.
  const faces = facesOf(presence)
  const who = useId()
  const words = presence.known ? presence.words : null
  return (
    <>
      <button
        type="button"
        className="pill primary has-tip"
        // Where a switch beside it that goes away hands the focus (TextMode).
        data-call-anchor
        disabled={room.status === 'joining' || !room.ready}
        aria-describedby={words ? who : undefined}
        onClick={() => (onJoin ? onJoin() : void room.join())}
      >
        {faces.length > 0 && !DOCK.said ? (
          <span className="join-faces" aria-hidden>
            {faces.map((face, i) => (
              <span key={`${face.initial}-${String(i)}`} className="join-face" data-guest={face.guest || undefined}>
                {face.initial}
              </span>
            ))}
          </span>
        ) : (
          <span className="pill-dot" aria-hidden />
        )}
        <SwapLabel
          value={label}
          labels={{
            join: <JoinWords who={presence.known ? presence.people.map((p) => p.name) : null} />,
            joining: 'Joining…',
            retry: 'Try again',
          }}
        />
        <Tip label={joinTip(room.textMode)} keys={roomKey('join')} />
      </button>
      {/* Outside the button, so its name stays «Join the room», and hidden, so it is read once, as its description. */}
      {words && (
        <span id={who} hidden>
          {words}
        </span>
      )}
    </>
  )
}

/**
 * Text mode, said wherever it holds and left from there: Sophia is not heard and the microphone is off, which the
 * chat panel explains but a closed panel does not. Out of the call it says how the next join starts (text mode
 * outlives a lost connection). One press goes back to voice; the pill goes with it, and the focus moves to the
 * anchor beside it (`data-call-anchor`: the microphone in the call, Join out of it) instead of the page.
 */
export function TextMode({ on, onVoice }: { on: boolean; onVoice: () => void }) {
  if (!on) return null
  const toVoice = (e: React.MouseEvent<HTMLButtonElement>) => {
    const group = e.currentTarget.parentElement
    onVoice()
    requestAnimationFrame(() => group?.querySelector<HTMLElement>('[data-call-anchor]')?.focus({ preventScroll: true }))
  }
  return (
    <button type="button" className="pill has-tip" aria-pressed data-dock-key="text" onClick={toVoice}>
      <DockWord icon="keyboard" under="Text mode">
        Text mode
      </DockWord>
      <Tip label="Sophia answers in the chat and is not heard. Press for voice" />
    </button>
  )
}

/** On the pilot the microphone shows the voice that goes through it. */
const heardAs = (me: RoomParticipant | undefined) => (DOCK.said && me?.speaking ? me.identity : undefined)

function MediaToggles({ room, me }: { room: ProjectRoom; me: RoomParticipant | undefined }) {
  const mirror = useMirror()
  return (
    <>
      <Toggle
        on={!!me?.micOn}
        label="Microphone"
        keys={roomKey('microphone')}
        icons={['mic', 'micOff']}
        anchor
        said={DOCK.said ? DOCK.mic(!!me?.micOn) : undefined}
        voice={heardAs(me)}
        onToggle={() => void room.setMicrophone(!me?.micOn)}
      />
      <DeviceMenu
        kinds={AUDIO}
        label="Audio settings"
        list={room.listDevices}
        onChoose={(kind, id) => void room.switchDevice(kind, id)}
      />
      <TextMode on={room.textMode} onVoice={() => void room.setTextMode(false)} />
      <Toggle
        on={!!me?.cameraOn}
        label="Camera"
        keys={roomKey('camera')}
        icons={['camera', 'cameraOff']}
        said={DOCK.said ? DOCK.camera(!!me?.cameraOn) : undefined}
        under={DOCK.said ? (me?.cameraOn ? 'Cam on' : 'Cam off') : undefined}
        onToggle={() => void room.setCamera(!me?.cameraOn)}
      />
      <DeviceMenu
        kinds={VIDEO}
        label="Video settings"
        list={room.listDevices}
        onChoose={(kind, id) => void room.switchDevice(kind, id)}
        background={{ supported: room.backgroundsSupported, onChoose: (id) => void room.setBackground(id) }}
        mirror={mirror}
        incoming={{ on: room.incomingVideo, toggle: () => room.setIncomingVideo(!room.incomingVideo) }}
      />
    </>
  )
}

function ScreenToggle({ room, me }: { room: ProjectRoom; me: RoomParticipant | undefined }) {
  if (!canShareScreen) return null
  return (
    <Toggle
      on={!!me?.screenOn}
      label={me?.screenOn ? 'Stop sharing' : 'Share your screen'}
      under={DOCK.said ? (me?.screenOn ? 'Stop' : 'Share') : undefined}
      keys={roomKey('screen')}
      icons={['screen', 'screen']}
      onToggle={() => void room.setScreenShare(!me?.screenOn)}
    />
  )
}

/**
 * Raise hand (raise-hand.md): one name and pressed while raised, as the dock's other toggles keep theirs; its tip says
 * what a press does now, «Lower hand» while raised.
 */
function HandButton({ raised, onRaise }: { raised: boolean; onRaise: (raised: boolean) => void }) {
  return (
    <button
      type="button"
      className="round has-tip"
      aria-pressed={raised}
      aria-label="Raise hand"
      onClick={() => onRaise(!raised)}
    >
      <Icon name="handRaise" />
      <Tip label={raised ? 'Lower hand' : 'Raise hand'} />
    </button>
  )
}

/** A phone's width, where the dock is one row of seven squares (phone-dock.md). */
const PHONE = '(max-width: 600px)'

/**
 * React, and Raise hand beside it (raise-hand.md); on a phone the hand is React's menu's first item instead, so the
 * dock keeps its one row.
 */
function Signals({ room, me }: { room: ProjectRoom; me: RoomParticipant | undefined }) {
  const phone = useMedia(PHONE)
  const hand = me ? { raised: !!me.handRaised, onRaise: room.setHand } : undefined
  return (
    <>
      <ReactMenu onReact={room.react} hand={phone ? hand : undefined} />
      {!phone && hand && <HandButton {...hand} />}
    </>
  )
}

/** How long this person's call has run, before Leave (room-basics.md): its time, and in words for a screen reader. */
function CallClock({ since }: { since: number | null }) {
  const now = useNow(1000)
  if (since === null) return null
  const ran = now - since
  return (
    <span className="dock-time" role="timer" aria-label={callClockWords(ran)}>
      {callClock(ran)}
    </span>
  )
}

/** What goes on in the call, the same as at the foot of every other section (features/map/call): on the pilot. */
function GoesOn(is: Pick<Props, 'room' | 'snapshot' | 'projectId'>) {
  const [parts, go] = [useFigureParts(), useProjectGo()]
  // Kept out of sight for its call the room is seen by nobody: that is told where the person is (CallPill.tsx).
  const seen = useContext(ShortcutScope)
  return parts && DOCK.said && seen ? (
    <parts.CallNow {...is} goes={{ room: null, yours: go && (() => go({ view: 'work' })) }} />
  ) : null
}

/** `sophiaAllow`: her own Allow audio, where the dock's line about the call's sound doesn't offer it (sound-view.ts). */
function LiveControls(props: Props & { sophiaAllow: boolean }) {
  const { room, floor, projectId, identity, snapshot, sophia, onPassed, sophiaAllow } = props
  const me = room.participants.find((p) => p.local)
  return (
    <>
      <GoesOn {...{ room, snapshot, projectId }} />
      <MediaToggles room={room} me={me} />
      {/* In the row while it fits; behind More controls where even its icons don't (dock-fold.md). */}
      <DockMore>
        <ScreenToggle room={room} me={me} />
        {/* A guest's token carries media only (livekit.ts): a reaction or a hand would reach nobody (guest-reactions.md). */}
        {me?.standing !== 'guest' && <Signals room={room} me={me} />}
        {/* Keep the call in view (call-picture-in-picture.md): only where the browser has a way. */}
        <CallPip room={room} />
      </DockMore>
      {snapshot && me && offersFloor(floor, sophia.exchange) && (
        <>
          <span className="dock-sep" aria-hidden />
          <FloorControl
            floor={floor}
            me={me.identity}
            context={{ projectId, identity, snapshot }}
            onPassed={onPassed}
          />
        </>
      )}
      {snapshot && (
        <>
          <span className="dock-sep" aria-hidden />
          <SophiaControls
            view={sophia}
            floor={floor}
            snapshot={snapshot}
            projectId={projectId}
            identity={identity}
            me={me}
            allowAudio={sophiaAllow}
            onAllowAudio={() => void room.startAudio()}
          />
        </>
      )}
      <span className="dock-sep" aria-hidden />
      <CallClock since={room.liveSince} />
      <button
        type="button"
        className="round leave has-tip"
        aria-label="Leave the room"
        data-dock-key="leave"
        onClick={() => void room.leave({ pressed: true })}
      >
        <Icon name="leave" />
        {DOCK.said && <span className="dock-state">{DOCK.leave}</span>}
        <Tip label="Leave the room" />
      </button>
      <FootMore />
    </>
  )
}

interface FloorProps {
  floor: FloorView
  /** This person's identity in the room. */
  me: string
  context: { projectId: string; identity: Identity; snapshot: Snapshot }
  onPassed: (nextActorId: string) => void
}

/** A refused floor change in words: the database's "Stale room revision" means someone moved it first. */
function floorRefusal(error: ApiError): string {
  if (error.code === 'stale_revision') return FLOOR.changed
  if (error.code === 'invalid_state') return FLOOR.taken
  return error.message
}

/**
 * Who may address Sophia, and the one action this person can take on it: take it, or pass it on. An open floor
 * beside "Take the floor" needs no words of its own; who holds it, or an open floor nobody here can take, does.
 */
function FloorControl({ floor, me, context, onPassed }: FloorProps) {
  const { projectId, identity, snapshot } = context
  const queryClient = useQueryClient()
  const admission = useAdmission<string, ExchangeReceipt>(async (key, nextActorId) => {
    try {
      return await transferInputFloor(identity.token, snapshot.room.id, key, {
        nextActorId,
        expectedRoomRevision: snapshot.room.revision,
      })
    } finally {
      void queryClient.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
    }
  })
  const pass = async (nextActorId: string) => {
    const receipt = await admission.submit(nextActorId)
    if (receipt) onPassed(receipt.inputActorId)
  }
  const busy = admission.state.status === 'sending'
  const holder = floor.holder ? (floor.mine ? 'You' : shortName(floor.holder.name)) : 'Open'
  // On the pilot whom she hears is beside her own name.
  const said = DOCK.said || (!floor.holder && floor.canTake)
  return (
    <div className="floor">
      {!said && (
        <>
          <span className="floor-label">Floor</span>
          <span key={holder} className="floor-name arrive">
            {holder}
          </span>
        </>
      )}
      <FloorAction floor={floor} me={me} busy={busy} onPass={(id) => void pass(id)} />
      {admission.state.status === 'rejected' && (
        <span className="floor-error" role="alert">
          {floorRefusal(admission.state.error)}
        </span>
      )}
    </div>
  )
}

interface ActionProps {
  floor: FloorView
  me: string
  busy: boolean
  onPass: (actorId: string) => void
}

function FloorAction({ floor, me, busy, onPass }: ActionProps) {
  const [only] = floor.passTargets
  if (floor.canTake) {
    return (
      <HearMe me busy={busy} onGo={() => onPass(me)}>
        <DockWord icon={DOCK.said ? 'ear' : 'floor'} said={DOCK.take} under="Sophia, hear me">
          {DOCK.take}
        </DockWord>
      </HearMe>
    )
  }
  if (floor.passTargets.length === 1 && only) {
    return (
      <button type="button" className="pill warm" disabled={busy} onClick={() => onPass(only.identity)}>
        <DockWord
          icon="pass"
          badge={shortName(only.name).charAt(0)}
          said={DOCK.pass(shortName(only.name))}
          under={`Hear ${shortName(only.name)}`}
        >
          {DOCK.pass(shortName(only.name))}
        </DockWord>
      </button>
    )
  }
  if (floor.passTargets.length > 1) return <PassMenu targets={floor.passTargets} busy={busy} onPass={onPass} />
  return null
}
