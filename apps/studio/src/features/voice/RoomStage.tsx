// renderRoom → RoomStage (frontend bindings): the Studio's stage. Sophia's light holds the room and the
// people sit around her; when someone shares video it takes the stage and her light moves into a tile
// of her own. The lens bar and lens body are this viewer's own (viewer-state.ts).
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react'
import type { Snapshot } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Command } from '../../app/commands.ts'
import { useCommands } from '../../app/useCommands.ts'
import { useProjectGo } from '../studio/project-go.tsx'
import { countdown, nextSession, sessionLabel } from '../access/access-view.ts'
import { reachesSophia } from '../conversation/chat-view.ts'
import { useVoiceMeters } from './useVoiceMeters.ts'
import { SophiaLight, type SophiaLightHandle } from '../light/SophiaLight.tsx'
import { Presences } from './Presences.tsx'
import { useReloadOffer, type WayBack } from './useReloadOffer.ts'
import { canShareScreen, partGone, RoomDock } from './RoomDock.tsx'
import { DOCK } from './dock-words.ts'
import { HerName } from './HerName.tsx'
import { Ledge } from './Ledge.tsx'
import { Stays, useStays } from './use-stays.ts'
import { ROOM_KEYS } from './room-keys.ts'
import {
  type FloorView,
  arrivedResults,
  floorView,
  orderParticipants,
  RECONNECTING,
  type RoomLine,
  roomLine,
  runningWork,
  stageMode,
  type StageMode,
  soleWorkingTask,
} from './room-view.ts'
import { useFaces, useTable } from './table.ts'
import { observedSophia } from './observed-sophia.ts'
import { lightSound, type SophiaView } from './sophia-view.ts'
import { anchorOf, measureStage, sameGeometry, type StageGeometry } from './stage-geometry.ts'
import type { ProjectRoom } from './useProjectRoom.ts'

type Participant = ProjectRoom['participants'][number]
type Looking = Snapshot['room']['sophia']['looking'] | undefined
import { useWorkWords } from './useWorkWords.ts'
import type { VideoFeed } from './livekit-room.ts'
import { VideoStage } from './VideoStage.tsx'
import { useCameraFlip } from './camera-flip.ts'
import { Account, figureIn, useFigureParts } from './figures.tsx'
import { useNow } from '../../app/use-now.ts'

interface Props {
  /** The phone side panel covers the stage, including its dock and corner controls. */
  inert?: boolean
  room: ProjectRoom
  snapshot: Snapshot | undefined
  projectId: string
  identity: Identity
  lensBar: ReactNode
  lensBody: ReactNode
  /** Sophia's line, when the room's own rules do not apply (a guest knows nothing of the floor). */
  line?: RoomLine
  /** The stage's bottom-right corner, level with the dock (the Studio puts its chat and brief there). */
  corner?: ReactNode
  /** What is being said, just above the dock (StageCaptions), when the page shows it there. */
  captions?: ReactNode
  /** A report shown to everyone, presented on this stage (useStagePresent); null when it isn't. */
  presented?: ReactNode
  /** Who shows what to everyone, when this stage doesn't present it: under her line, or over the video. */
  showing?: ReactNode
}

/** The next session on the room's calendar, in a few words, or null. */
function sessionNote(snapshot: Snapshot | undefined, now: number): string | null {
  const next = nextSession(snapshot?.sessions ?? [], now)
  return next ? `${next.title} · ${sessionLabel(next, now)} · ${countdown(next, now)}` : null
}

/** The same, for where there is little room to say it. */
function soonNote(snapshot: Snapshot | undefined, now: number): string | null {
  const next = nextSession(snapshot?.sessions ?? [], now)
  return next ? `${next.title} ${countdown(next, now)}` : null
}
/** Only when, where its name would leave no room for that. */
function whenNote(snapshot: Snapshot | undefined, now: number): string | null {
  const next = nextSession(snapshot?.sessions ?? [], now)
  const says = next ? countdown(next, now) : ''
  return says ? says.charAt(0).toUpperCase() + says.slice(1) : null
}
const sharesOf = (room: ProjectRoom, snapshot: Snapshot | undefined) => ({
  feeds: room.feeds,
  points: room.points,
  point: pointsFor(room) ?? null,
  onStop: () => void room.setScreenShare(false),
  looking: snapshot?.room.sophia.looking,
})

/**
 * Measured whenever the layout can have moved: the stage resized, or who is where changed (`layout`
 * names the people and videos on the stage). State changes only when something actually moved.
 */
function useStageGeometry(
  stage: RefObject<HTMLElement | null>,
  holder: string | null,
  mode: StageMode,
  layout: string,
) {
  const [geometry, setGeometry] = useState<StageGeometry>({ target: null, attention: null })
  const [resized, setResized] = useState(0)
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return undefined
    const observer = new ResizeObserver(() => setResized((n) => n + 1))
    observer.observe(el)
    // A video layout moves Sophia's tile when its frame changes (a note above the dock, another row).
    for (const part of el.querySelectorAll('.gallery, .present, [data-sophia-tile]')) observer.observe(part)
    return () => observer.disconnect()
  }, [stage, mode, layout])
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const next = measureStage(el, holder, mode)
    setGeometry((prev) => (sameGeometry(prev, next) ? prev : next))
  }, [stage, holder, mode, layout, resized])
  return geometry
}

/**
 * When the floor changes hands, it travels from the last holder, through Sophia, to the next. The person
 * who passes it sees it leave at once (`passed`, on the receipt); everyone else sees it when the room's
 * record changes. Either way it travels once.
 */
function useFloorHandoff(
  stage: RefObject<HTMLElement | null>,
  light: RefObject<SophiaLightHandle | null>,
  holder: string | null,
) {
  const previous = useRef(holder)
  const travel = useCallback(
    (next: string | null) => {
      const from = previous.current
      previous.current = next
      const el = stage.current
      if (!el || !from || !next || from === next) return
      const a = anchorOf(el, from)
      const b = anchorOf(el, next)
      if (a && b) light.current?.handoff(a, b)
    },
    [stage, light],
  )
  useEffect(() => travel(holder), [holder, travel])
  return travel
}

/** The work's note goes to Tasks; with one task working, to that task (named in the address). Null outside a shell. */
function useWorkGo(snapshot: Snapshot | undefined): (() => void) | null {
  const go = useProjectGo()
  if (!go) return null
  const only = soleWorkingTask(snapshot)
  return () => {
    go(only === null ? { view: 'work' } : { view: 'work', taskId: only })
    // No task named, no card to take the focus: the view's own item in the nav does, never the page (Codex on #242).
    if (only === null)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => document.querySelector<HTMLElement>('.view-nav a[aria-current]')?.focus()),
      )
  }
}

function SophiaLine({
  line,
  session,
  onWork,
}: {
  line: RoomLine
  session: string | null
  onWork: (() => void) | null
}) {
  return (
    <div className="sophia-line">
      <p className="line-text" aria-live="polite">
        <span key={line.text} className="arrive">
          {line.text}
        </span>
      </p>
      {line.note && line.goes === 'work' && onWork ? (
        // One key for the press, its words changing under it (3 sources read, then 4): the focus stays (Codex on #242).
        <p key="work" className="line-note arrive">
          <button type="button" className="text-button" onClick={onWork}>
            {line.note}
          </button>
        </p>
      ) : (
        line.note && (
          <p key={line.note} className="line-note arrive">
            {line.note}
          </p>
        )
      )}
      {line.presses && <div className="line-presses arrive">{line.presses}</div>}
      {session && <p className="line-session">{session}</p>}
    </div>
  )
}

/**
 * With the command key (room-keys.ts): J joins; in the room, D, E and Shift+E toggle the microphone, the camera and
 * the screen (the dock's tips show them). A stray letter never starts sending.
 */
const onOff = (on: boolean | undefined) => (on ? 'off' : 'on')
/** A command's action while the room allows it; none otherwise, so it is not offered. */
const when = (ok: boolean, run: () => void) => (ok ? run : undefined)

/**
 * The stage's commands (docs/plans/commands.md): join (`join`: as Join does, after a reload as the call was); in the
 * room the microphone, the camera and the screen.
 */
function roomCommands(
  room: ProjectRoom,
  me: Participant | undefined,
  speaks: boolean,
  join: (() => void) | null,
): Command[] {
  return [
    {
      id: 'join',
      words: DOCK.join(null),
      group: 'room',
      also: ['call', 'meet'],
      key: ROOM_KEYS.join,
      run: join ?? undefined,
    },
    {
      id: 'microphone',
      words: `Microphone ${onOff(me?.micOn)}`,
      group: 'room',
      also: ['mute', 'unmute', 'mic'],
      key: ROOM_KEYS.microphone,
      run: when(speaks, () => void room.setMicrophone(!me?.micOn)),
    },
    {
      id: 'camera',
      words: `Camera ${onOff(me?.cameraOn)}`,
      group: 'room',
      also: ['video'],
      key: ROOM_KEYS.camera,
      run: when(speaks, () => void room.setCamera(!me?.cameraOn)),
    },
    {
      id: 'screen',
      words: me?.screenOn ? 'Stop sharing the screen' : 'Share the screen',
      group: 'room',
      also: ['present'],
      key: ROOM_KEYS.screen,
      run: when(speaks && canShareScreen, () => void room.setScreenShare(!me?.screenOn)),
    },
  ]
}

function useRoomKeys(room: ProjectRoom, back: WayBack) {
  const me = room.participants.find((p) => p.local)
  const speaks = room.status === 'live' || room.status === 'reconnecting'
  // Its part gone after a deploy, only the note's Reload is offered: no key or palette joins (stale-part-call.md).
  const joins = room.ready && (room.status === 'idle' || room.status === 'failed') && !partGone(room)
  useCommands(roomCommands(room, me, speaks, joins ? (back.join ?? (() => void room.join())) : null))
}

const conversationMode = (room: ProjectRoom) => (room.textMode ? 'text' : 'voice')
const OPENING: RoomLine = { text: 'Opening the project…', note: null }
/**
 * In text mode the room says so once typing actually reaches Sophia. Until then it keeps its usual line, which says
 * what she waits for. The words name a state: "Chat with Sophia" is the button that starts it.
 */
function conversationLine(
  room: ProjectRoom,
  snapshot: Snapshot | undefined,
  floor: FloorView,
  work: { running: number; doing: string | null },
  sophia: SophiaView,
): RoomLine {
  // Until the project has loaded there is no room to describe: "The room is ready" would be a guess.
  if (!room.ready) return OPENING
  const typing = room.textMode && room.status === 'live' && floor.mine && reachesSophia(snapshot?.room.sophia)
  return typing
    ? { text: 'Chatting with Sophia', note: null }
    : roomLine(room.status, floor, work.running, sophia, work.doing)
}

/**
 * With video on the stage: the gallery, a shared screen or a report presented, and over it the card shown and, while
 * the call reconnects, the word (reconnecting-on-video.md): Sophia's line says it only without video.
 */
function OnVideo({
  showing,
  room,
  faces,
  looking,
  ...stage
}: Omit<ComponentProps<typeof VideoStage>, 'feeds' | 'flip' | 'ofScreen'> & {
  showing: ReactNode
  room: ProjectRoom
  faces: boolean
  looking: Looking
}) {
  const parts = useFigureParts()
  const ofScreen =
    faces && parts
      ? (feed: VideoFeed) => ({
          caption: <parts.ScreenSays {...{ feed, looking }} people={room.participants} />,
          over: (
            <parts.PointsOver
              on={feed.identity}
              people={room.participants}
              points={room.points}
              onPoint={pointsFor(room)}
            />
          ),
        })
      : undefined
  const reconnecting = room.status === 'reconnecting'
  // On a phone, your own tile switches cameras (camera-flip.md): the dock's device menus aren't there.
  const flip = useCameraFlip(room, !!room.participants.find((p) => p.local)?.cameraOn)
  return (
    <>
      <VideoStage {...stage} feeds={room.feeds} flip={flip} ofScreen={ofScreen} />
      {(showing || reconnecting) && (
        <div className="stage-over-video">
          {reconnecting && (
            <p className="stage-reconnecting" role="status">
              <span className="connection-dot" aria-hidden />
              {RECONNECTING}
            </p>
          )}
          {showing}
        </div>
      )}
    </>
  )
}

/**
 * How the stage has the call. On the pilot whoever is at the table stays there, whatever they send: a screen goes to the board and a camera to
 * their own seat (features/map/call); unless this person sees them as faces, or there is no room to be drawn (table.ts).
 */
function useStageMode({ feeds, status }: ProjectRoom, presented: boolean): { mode: StageMode; faces: boolean } {
  const [table, chosen] = [useTable() && DOCK.said, useFaces()]
  // Only whoever is in the call sees faces: out of it nobody is there.
  const faces = table && chosen && (status === 'live' || status === 'reconnecting')
  if (table && !faces) return { mode: 'light', faces }
  const by = presented ? 'present' : stageMode(feeds)
  return { mode: faces && by === 'light' ? 'gallery' : by, faces }
}

/** How the room looks is chosen from the faces too, at the same place of the foot. */
function FacesTools({ faces, projectId }: { faces: boolean; projectId: string }) {
  const parts = useFigureParts()
  return parts && faces ? <parts.RoomTools room={projectId} onJoin={null} faces /> : null
}

/**
 * What the stage shows, from the room and the project: who is where and who holds the floor, its mode (a report shown
 * to everyone presents as a shared screen does), and what Sophia is doing.
 */
function useStageModel({ room, snapshot, projectId, identity, presented }: Props) {
  const people = orderParticipants(room.participants)
  const holder = snapshot?.room.inputActorId ?? null
  const floor = floorView(holder, room.participants)
  const { mode, faces } = useStageMode(room, presented !== undefined && presented !== null)
  const running = runningWork(snapshot)
  const sophia = observedSophia(room, snapshot, floor, running > 0)
  const doing = useWorkWords(snapshot, projectId, identity, mode === 'light')
  // Who is where, in one word for the stage's geometry: it moves when people or feeds do.
  const layout = [...people.map((p) => p.identity), ...room.feeds.map((f) => f.key)].join(' ')
  const live = room.status === 'live' || room.status === 'reconnecting'
  return { people, holder, floor, mode, faces, running, sophia, doing, layout, live }
}

/** A task's result arriving blooms her light once (orb-result.md); the first snapshot only sets what was there. */
function useResultArrival(work: Snapshot['work'] | undefined, light: RefObject<SophiaLightHandle | null>) {
  const before = useRef<Snapshot['work'] | null>(null)
  useEffect(() => {
    if (!work) return
    if (arrivedResults(before.current, work).length > 0) light.current?.arrive()
    before.current = work
  }, [work, light])
}

interface StageLightProps {
  light: RefObject<SophiaLightHandle | null>
  room: ProjectRoom
  sophia: SophiaView
  geometry: StageGeometry
  working: boolean
  holder: FloorView['holder']
}

/**
 * Her light on the stage: what she does, where and toward whom, her voice while she is heard and the holder's while she
 * listens (in text mode neither: she is read, not heard; orb-hears.md), and where she is (orb-presence.md).
 */
function StageLight({ light, room, sophia, geometry, working, holder }: StageLightProps) {
  const heard = holder?.present ? holder.identity : null
  const { voiceLevel, sophiaLevel, textMode } = room
  // Stable while the holder is: the engine's update doesn't run again on every render.
  const hearing = useCallback(() => (heard ? voiceLevel(heard) : 0), [heard, voiceLevel])
  return (
    <SophiaLight
      ref={light}
      mode={sophia.light}
      target={geometry.target}
      attention={geometry.attention}
      working={working}
      voice={textMode ? null : sophiaLevel}
      hearing={textMode ? null : hearing}
      presence={sophia.presence === 'here' ? null : sophia.presence}
      sound={lightSound(sophia)}
    />
  )
}

/**
 * The people around her light: gathered around it as the figures they made where those are offered (figures.tsx), or at
 * its sides.
 */
function Around(props: {
  stage: RefObject<HTMLElement | null>
  people: Participant[]
  floor: FloorView
  revision: number
  account: string
  room: ProjectRoom
  snapshot: Snapshot | undefined
}) {
  const parts = useFigureParts()
  const { stage, account, room, snapshot, ...said } = props
  if (!parts) return <Presences {...said} />
  return (
    <parts.InTheRoom
      {...said}
      stage={stage}
      figure={figureIn(account)}
      level={room.voiceLevel}
      sophiaSpeaks={!room.textMode && room.sophia?.output === 'playing'}
      reactions={room.reactions}
      written={snapshot?.discussion}
      feeds={room.feeds}
    />
  )
}

/**
 * How the room is, as the page says it; and where there is a room, that on its board, with what was asked in this call and
 * what is being done, and the ways about it (features/map/set).
 */
function OnTheBoard(props: Props & RoomParts) {
  const { stage, people, room, snapshot, projectId, identity, floor, sophia, work } = props
  const parts = useFigureParts()
  const onWork = useWorkGo(snapshot)
  const line = props.line ?? conversationLine(room, snapshot, floor, work, sophia)
  // The time, again every half minute: enough for "starts in 12 min".
  const now = useNow(30_000)
  const session = sessionNote(snapshot, now)
  // On the pilot how she is is beside her name, and the board has what the room knows in the call too.
  const rests = DOCK.said && room.status === 'live' && (!sophia.inConversation || sophia.light !== 'rest')
  const said = {
    text: line.text,
    note: line.note,
    session,
    soon: soonNote(snapshot, now),
    when: whenNote(snapshot, now),
    rests,
    bar: props.lensBar !== null,
  }
  return (
    <>
      <SophiaLine {...{ line, session, onWork }} />
      {parts && (
        <>
          <parts.MeetingBoard
            {...{ stage, said }}
            pressed={line.presses !== undefined}
            project={snapshot && identity.role !== 'guest' ? { projectId, identity, snapshot } : null}
            call={inCall(room) ? { people, since: room.liveSince ?? 0 } : null}
            shares={{
              ...sharesOf(room, snapshot),
              people,
              report: props.presented,
            }}
          />
          <parts.RoomPlaces stage={stage} isRoom={parts.onRoom} busy={false} />
          {/* A guest has no panels: the foot goes to the end all the same. */}
          {identity.role === 'guest' && (
            <div className="stage-corner" aria-hidden>
              <span className="panel-toggles" />
            </div>
          )}
          <parts.RoomTools room={projectId} onJoin={joins(room) ? () => void room.join() : null} faces={inCall(room)} />
        </>
      )}
    </>
  )
}
/** A guest's token carries media only (livekit.ts): where they point would be seen by nobody but them, so it isn't offered. */
const pointsFor = (room: ProjectRoom) =>
  room.participants.some((p) => p.local && p.standing === 'guest') ? undefined : room.point
const joins = (room: ProjectRoom) =>
  room.ready && (room.status === 'idle' || room.status === 'failed') && !partGone(room)

const calledSince = (room: ProjectRoom) => (inCall(room) ? room.liveSince : null)
const inCall = ({ status, liveSince }: ProjectRoom) =>
  (status === 'live' || status === 'reconnecting') && liveSince !== null

interface RoomParts {
  stage: RefObject<HTMLElement | null>
  people: Participant[]
  floor: FloorView
  sophia: SophiaView
  work: { running: number; doing: string | null }
}

/** What keeps the stage's figures alive, around her or in their tiles; nothing where they aren't offered. */
function Figures(props: {
  stage: RefObject<HTMLElement | null>
  room: ProjectRoom
  people: Participant[]
  geometry: StageGeometry
  account: string
  faces: boolean
}) {
  const parts = useFigureParts()
  const { stage, room, people, geometry, account, faces } = props
  if (!parts) return null
  const sophia = !room.textMode && room.sophia?.output === 'playing'
  return (
    <>
      <parts.StageFigures
        {...{ stage, sophia }}
        ids={people.map(figureIn(account))}
        level={room.voiceLevel}
        her={geometry.target}
      />
      {/* Whoever goes from the table to a tile of their own is seen to, and back. */}
      <parts.FacesWay {...{ stage, faces }} />
    </>
  )
}

/** Everyone around her light, what the board says, and what sits under it as the lens has it: with video there is nothing for that to change. */
function AtTheTable(props: Props & RoomParts & { account: string }) {
  const { stage, people, floor, account, room, snapshot, lensBar, lensBody, showing } = props
  return (
    <>
      <div className="stage-top">{lensBar}</div>
      <Around {...{ stage, people, floor, account, room, snapshot }} revision={snapshot?.room.revision ?? 0} />
      <OnTheBoard {...props} />
      <div className="stage-body">
        {showing}
        {lensBody}
      </div>
    </>
  )
}

/** A guest has no account, nor a figure of their own. */
const accountIn = (identity: Props['identity']) => (identity.role === 'guest' ? '' : accountOf(identity))

export function RoomStage(props: Props) {
  const { room, snapshot, projectId, identity, corner, captions, presented, showing } = props
  const [stage, light] = [useRef<HTMLElement>(null), useRef<SophiaLightHandle>(null)]
  const { people, holder, floor, mode, faces, running, sophia, doing, layout, live } = useStageModel(props)
  const geometry = useStageGeometry(stage, floor.holder?.present ? floor.holder.identity : null, mode, layout)
  const passed = useFloorHandoff(stage, light, holder)
  useResultArrival(snapshot?.work, light)
  useVoiceMeters(stage, people, room.voiceLevel)
  // A reload in the call: the way back, for Join, J and the palette alike (call-way-back.md).
  const back = useReloadOffer(projectId, identity, room)
  useRoomKeys(room, back)
  const stays = useStays({ projectId, identity, snapshot, floor, since: calledSince(room) })
  const account = accountIn(identity)
  return (
    <Account.Provider value={account}>
      <Stays.Provider value={stays}>
        <section
          ref={stage}
          className="room-stage"
          data-ledge={DOCK.said ? '' : undefined}
          inert={props.inert}
          data-mode={mode}
          data-conversation-mode={conversationMode(room)}
          data-live={live || undefined}
          data-faces={faces || undefined}
          aria-label="Project room"
        >
          <StageLight {...{ light, room, sophia, geometry }} working={running > 0} holder={floor.holder} />
          {mode === 'light' ? (
            <AtTheTable {...props} {...{ stage, people, floor, sophia, account, work: { running, doing } }} />
          ) : (
            <>
              <OnVideo
                {...{ mode, people, room, floor, showing, faces }}
                shown={presented}
                looking={snapshot?.room.sophia.looking}
              />
              <FacesTools faces={faces} projectId={projectId} />
            </>
          )}
          {/* With video there is no table: her name is over the dock while they are in the call. */}
          <HerName {...{ sophia, floor, room }} atTable={mode === 'light'} />
          <Figures {...{ stage, room, people, geometry, account }} faces={faces} />
          {captions}
          <RoomDock
            room={room}
            floor={floor}
            projectId={projectId}
            identity={identity}
            snapshot={snapshot}
            sophia={sophia}
            onPassed={passed}
            back={back}
          />
          {corner && <div className="stage-corner">{corner}</div>}
          <Ledge />
        </section>
      </Stays.Provider>
    </Account.Provider>
  )
}
