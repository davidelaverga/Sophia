// What is shown to everyone, on the wall of the room (docs/plans/call-thread.md): a screen comes from the seat of whoever shares it, in sight of
// everyone, and goes back there once they stop. It is the call's own video, laid on the wall by hang.ts; over it who points where, and,
// once it is opened, where this person's own hand would. A report that is shown hangs there as one does, and opened it is read.
import { useEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { Icon, Tip } from '@sophia/ui'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { VideoView } from '../../voice/VideoStage.tsx'
import type { Rect } from '../make/laid.ts'
import { FAR, Hand, partly } from './Hand.tsx'
import type { Pointed } from './shown.ts'
import { useHung, useLast, usePicture, WIDE } from './use-hung.ts'

export interface WallProps {
  /** The call's video; or, with none, what else is shown to everyone (`children`). */
  feed: VideoFeed | null
  children?: ReactNode
  person: RoomParticipant | undefined
  stage: RefObject<HTMLElement | null>
  /** Where it hangs for its shape. */
  at: (shape: number) => Rect
  /** It is over: it goes back to whoever shared it. */
  over: boolean
  onGone: () => void
  /** This is the one that is looked at, whether it has the board now or not; it has it; and it is opened. */
  first: boolean
  main: boolean
  opened: boolean
  /** Sophia sees it; and their connection carries little. */
  sees: boolean
  weak: boolean
  points: readonly Pointed[]
  /** By a press on it, somewhere: as parts of it. */
  onPress: (at: { x: number; y: number }) => void
  onShape: (shape: number) => void
  acts: { also: readonly { id: string; label: string }[]; onAlso: (id: string) => void; onBack: () => void }
}

/** Where on it, as parts of its width and its height, whichever way it hangs. */
function placeOf({ nativeEvent, currentTarget: { offsetWidth, offsetHeight } }: PointerEvent<HTMLElement>) {
  const { offsetX, offsetY } = nativeEvent
  return {
    x: Math.min(1, Math.max(0, offsetX / offsetWidth)),
    y: Math.min(1, Math.max(0, offsetY / offsetHeight)),
  }
}

/** A press on it: opened, it points there; and the hand says so while it is over it. */
function Press({ label, opened, onPress }: { label: string; opened: boolean; onPress: WallProps['onPress'] }) {
  const hand = useRef<HTMLSpanElement>(null)
  const over = (e: PointerEvent<HTMLElement>) => {
    const { x, y } = placeOf(e)
    Object.assign(hand.current?.style ?? {}, { left: partly(x), top: partly(y) })
    hand.current?.toggleAttribute('data-left', x > FAR)
  }
  return (
    <>
      <button
        type="button"
        className="wall-press"
        aria-label={label}
        onPointerMove={opened ? over : undefined}
        onPointerUp={(e) => e.button === 0 && onPress(placeOf(e))}
        // By the keyboard there is no place on it: opened, it points at the middle.
        onKeyDown={(e) => e.key === 'Enter' && onPress({ x: 0.5, y: 0.5 })}
      />
      {opened && (
        <span ref={hand} className="wall-point wall-hand" aria-hidden>
          <b>Press to point here</b>
        </span>
      )}
    </>
  )
}

const whose = (person: RoomParticipant | undefined) =>
  person ? (person.local ? 'your' : `${shortName(person.name)}’s`) : 'the'
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** What a press on it does, by its name. */
const pressOf = ({ feed, person, main, opened }: WallProps): string =>
  `${opened ? 'Point at' : main ? 'Open' : 'Look at'} ${whose(person)} ${feed ? 'screen' : 'report'}`

/** What is over the picture while it is shared. A page that is opened is read, and pressed, itself. */
function Over(is: WallProps) {
  const { feed, opened, points, onPress } = is
  return (
    <>
      {!(opened && !feed) && <Press label={pressOf(is)} {...{ opened, onPress }} />}
      {points.map((p) => (
        <Hand key={p.who + String(p.mine)} {...p} />
      ))}
    </>
  )
}

/** Whose it is, under it, while something else has the board. */
function besideSays({ feed, person, first }: WallProps): string {
  if (!feed) return 'A report shown to everyone'
  if (person?.local) return first ? 'You’re presenting' : 'You share this too'
  const who = person ? shortName(person.name) : 'Someone'
  return first ? `${who} is presenting` : `${who} shares too`
}

interface ActsProps {
  box: RefObject<HTMLElement | null>
  at: RefObject<HTMLSpanElement | null>
  acts: WallProps['acts']
}
/** What is pressed over it once it is opened: the others that are shared, all of the window for it (Esc leaves that as the browser's own
 * does), and the way back. */
function Acts({ box, at, acts }: ActsProps) {
  return (
    <span ref={at} className="wall-acts">
      <span>
        {acts.also.map(({ id, label }) => (
          <button key={id} type="button" className="pill" onClick={() => acts.onAlso(id)}>
            {label}
          </button>
        ))}
        {document.fullscreenEnabled && (
          <button
            type="button"
            className="round has-tip"
            aria-label="Full screen"
            onClick={() => void box.current?.requestFullscreen()}
          >
            <Icon name="expand" />
            <Tip label="Full screen" side="bottom" align="end" />
          </button>
        )}
        <button type="button" className="pill" onClick={acts.onBack}>
          Back to the room
        </button>
      </span>
    </span>
  )
}

/** How it stands, for its sheet (shared.css). */
function marksOf({ main, opened, sees, weak, over }: WallProps) {
  const marks = {
    'data-main': main,
    'data-opened': opened,
    'data-sees': sees && main,
    'data-weak': weak,
    'data-over': over,
  }
  return Object.fromEntries(Object.entries(marks).filter(([, is]) => is))
}

/** What is seen of it: the video, or the page; and until there is a picture, that one is coming. */
function Seen({ feed, person, over, began, children }: WallProps & { began: boolean }) {
  if (!feed) return <div className="wall-page">{children}</div>
  if (over) return null
  return (
    <>
      <VideoView feed={feed} fit="contain" />
      {!began && <p className="wall-waits">{`${capital(whose(person))} window is on its way`}</p>}
    </>
  )
}

export function OnTheWall(props: WallProps) {
  const { feed, over, main, opened, onShape } = props
  const [box, last] = [useRef<HTMLElement>(null), useRef<HTMLCanvasElement>(null)]
  const { shape, began } = usePicture(box, feed)
  useLast(box, last, feed !== null && began && !over)
  useEffect(() => onShape(shape), [shape, onShape])
  const beside = useHung(box, props, shape)
  return (
    <>
      <figure ref={box} className="wall" {...marksOf(props)} style={{ width: WIDE, height: WIDE / shape }}>
        <canvas ref={last} className="wall-last" aria-hidden />
        <Seen {...props} began={began} />
        {!over && <Over {...props} />}
      </figure>
      {!over && !main && (
        <span ref={beside.name} className="wall-name">
          <b>{besideSays(props)}</b>
        </span>
      )}
      {!over && opened && <Acts {...{ box, acts: props.acts }} at={beside.acts} />}
    </>
  )
}
