// The call at the foot of every place of a project (docs/plans/call-thread.md): who is heard, what is shown, and what waits on this
// person, before their own microphone and Leave. It is the same three things in the room and out of it, in the same order: in the
// room, which says who and what itself, without their words; out of it with them, and a press on any goes to it.
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Snapshot } from '@sophia/contracts'
import { Tip } from '@sophia/ui'
import { useForYou } from '../../../app/for-you.ts'
import { Account } from '../../voice/figures.tsx'
import { FaceOf } from './FaceOf.tsx'
import type { Line } from './now.ts'
import type { VideoFeed } from '../../voice/livekit-room.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { toldOf, useCallNow, type CallNow as Going, type News } from './use-call-now.ts'
import type { ProjectRoom } from '../../voice/useProjectRoom.ts'
import { useVoiceMeters } from '../../voice/useVoiceMeters.ts'
import { VideoView } from '../../voice/VideoStage.tsx'
import { useFaces, useTable } from '../../voice/table.ts'
import { HerHere } from './HerHere.tsx'
import { lookAt, useLooks } from './looks.ts'
import { SEES, SEES_NOT } from './shown.ts'
import { seesIt } from './use-shown.ts'
import './call-now.css'

export interface Goes {
  /** Into the room; null for whoever is in it. */
  room: (() => void) | null
  /** Where what waits on them is answered; null for whoever is there. */
  yours: (() => void) | null
}

/** Pressed where it goes somewhere, and only said where it doesn't. */
function Part({
  name,
  tip,
  onGo,
  children,
}: {
  name: string
  tip: string
  onGo: (() => void) | null
  children: ReactNode
}) {
  return onGo ? (
    <button type="button" className={`${name} has-tip`} data-goes onClick={onGo}>
      {children}
      <Tip label={tip} />
    </button>
  ) : (
    <span className={`${name} has-tip`}>
      {children}
      <Tip label={tip} />
    </span>
  )
}

const tipOf = (line: Line, people: readonly RoomParticipant[], goes: boolean): string => {
  const all = people.map((p) => (p.local ? 'you' : shortName(p.name))).join(', ')
  return goes ? 'Go to the room' : line.is === 'rest' ? all : line.says
}

/** What the foot said and showed last, in whatever place that was: it comes in only as it changes, and never because one goes elsewhere. */
const last = { line: '', screen: '' }
function useComes(what: keyof typeof last, is: string): true | undefined {
  const [comes] = useState(() => last[what] !== is)
  useEffect(() => {
    last[what] = is
  }, [what, is])
  return comes || undefined
}

function Says({ line }: { line: Line }) {
  return (
    <span className="now-line" data-is={line.is} data-comes={useComes('line', line.says)}>
      {line.says}
    </span>
  )
}

function Who({ now, goes }: { now: Going; goes: Goes }) {
  const { faces, more, heard, line, people } = now
  return (
    <Part name="now-who" tip={tipOf(line, people, goes.room !== null)} onGo={goes.room}>
      <span className="now-faces">
        {faces.map((p) => (
          <FaceOf key={p.identity} person={p} heard={heard.includes(p.identity)} />
        ))}
        {more > 0 && <span className="now-more">{`+${String(more)}`}</span>}
      </span>
      <Says key={line.says} line={line} />
    </Part>
  )
}

export const presents = (person: RoomParticipant | undefined): string =>
  person?.local ? 'You’re presenting' : person ? `${shortName(person.name)} is presenting` : 'A screen is shared'

/** In the room its picture at the foot has it on the board, opens it, and goes back from that; from anywhere else it goes to it. */
const NEXT = { aside: 'near', near: 'open', open: 'near' } as const
const NEXT_SAYS = { aside: 'See it on the board', near: 'Open it', open: 'Back to the room' } as const
function useGoesTo({ room }: Goes): { tip: string | null; go: (() => void) | null } {
  const [looks, table, faces] = [useLooks(), useTable(), useFaces()]
  if (room)
    return {
      tip: 'See it in the room',
      go: () => {
        lookAt('near')
        room()
      },
    }
  return table && !faces ? { tip: NEXT_SAYS[looks], go: () => lookAt(NEXT[looks]) } : { tip: null, go: null }
}

function Picture({ feed }: { feed: VideoFeed }) {
  return (
    <span className="now-screen" data-comes={useComes('screen', feed.key)}>
      <VideoView feed={feed} fit="cover" />
    </span>
  )
}

const Back = ({ onGo }: { onGo: () => void }) => (
  <button type="button" className="now-shown now-back" aria-label="Back to the room" data-goes onClick={onGo}>
    <span className="now-goes" data-short="Go back">
      Back to the room
    </span>
  </button>
)

function Shown({ now, goes }: { now: Going; goes: Goes }) {
  const { screen, others } = now.screens
  const { tip, go } = useGoesTo(goes)
  // Shared again, it comes in again.
  useEffect(() => {
    if (!screen) last.screen = ''
  }, [screen])
  // From anywhere else there is always the way back, in the same place.
  if (!screen) return goes.room && <Back onGo={goes.room} />
  const says = presents(now.people.find((p) => p.identity === screen.identity))
  const more = others.length > 0 ? ` and ${String(others.length)} more` : ''
  return (
    <Part name="now-shown" tip={tip ?? says} onGo={go}>
      <Picture key={screen.key} feed={screen} />
      <span className="now-line">{says + more}</span>
      {goes.room && <span className="now-goes">See it</span>}
    </Part>
  )
}

/** Come before the board, where nobody is in sight: who is heard, and whose it is that is opened over the words beside it. */
function Out({ now, seen }: { now: Going; seen: string }) {
  const [looks, faces] = [useLooks(), useFaces()]
  const { line, people, screens } = now
  const { screen } = screens
  const opened = screen && looks === 'open' && !faces
  const says = line.is !== 'rest' && line.says
  if (!opened && !says) return null
  return (
    <span className="now-out" aria-hidden>
      {says && <span className="now-out-line">{says}</span>}
      {opened && (
        <span className="now-out-shown">
          {presents(people.find((p) => p.identity === screen.identity))} <em>{seen}</em>
        </span>
      )}
    </span>
  )
}

/** For so long it is told what has come up, unless one is about to press it. */
const TELLS = 9000

/** The foot says one thing at a time: what it says already is said first. */
const LOOKS = 300
function useTurn(): boolean {
  const [turn, setTurn] = useState(false)
  useEffect(() => {
    if (turn) return undefined
    const look = () => setTurn(document.querySelector('.toast[data-shown]') === null)
    look()
    const looks = setInterval(look, LOOKS)
    return () => clearInterval(looks)
  }, [turn])
  return turn
}

function Told(props: { news: News; now: Going; seen: string; onGo: () => void }) {
  return useTurn() ? <Tells {...props} /> : null
}

function Tells({ news, now, seen, onGo }: { news: News; now: Going; seen: string; onGo: () => void }) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held) return undefined
    const timer = setTimeout(() => toldOf(news.key), TELLS)
    return () => clearTimeout(timer)
  }, [held, news.key])
  const by = news.is === 'calls' ? news.calls.by : news.screen.identity
  const person = now.people.find((p) => p.identity === by)
  const name = person ? shortName(person.name) : 'Someone'
  const goes = () => {
    toldOf(news.key)
    onGo()
  }
  return (
    <div
      className="now-news"
      role="status"
      data-is={news.is}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {news.is === 'shares' ? (
        <span className="now-news-screen">
          <VideoView feed={news.screen} fit="contain" />
        </span>
      ) : (
        person && <FaceOf person={person} heard={false} />
      )}
      <p>
        <strong>{news.is === 'shares' ? presents(person) : `${name} asks for you`}</strong>
        <span>{news.is === 'calls' ? news.calls.text : seen}</span>
      </p>
      <span className="now-news-acts">
        <button type="button" className="pill primary" onClick={goes}>
          {news.is === 'shares' ? 'See it' : 'Go to the room'}
        </button>
        <button type="button" className="pill" onClick={() => toldOf(news.key)}>
          Not now
        </button>
      </span>
    </div>
  )
}

interface Props {
  room: ProjectRoom
  snapshot: Snapshot | undefined
  projectId: string
  goes: Goes
}

/** `account`: whose figure this person's is, where the page hasn't said it. */
export function CallNow({ account, ...props }: Props & { account?: string }) {
  const kept = useContext(Account)
  return (
    <Account.Provider value={kept || (account ?? '')}>
      <Now {...props} />
    </Account.Provider>
  )
}

function Now({ room, snapshot, projectId, goes }: Props) {
  const now = useCallNow(room, snapshot, goes.room === null)
  const box = useRef<HTMLDivElement>(null)
  useVoiceMeters(box, now.people, room.voiceLevel)
  const yours = useForYou(projectId) ?? 0
  const looking = snapshot?.room.sophia.looking
  const seen = seesIt(looking, now.news?.is === 'shares' ? now.news.screen : now.screens.screen) ? SEES : SEES_NOT
  return (
    <div ref={box} className="now" role="group" aria-label="The call">
      {now.news && goes.room && <Told key={now.news.key} news={now.news} {...{ now, seen }} onGo={goes.room} />}
      {goes.room ? <HerHere {...{ room, snapshot }} /> : <Out {...{ now, seen }} />}
      <Who {...{ now, goes }} />
      <Shown {...{ now, goes }} />
      {yours > 0 && (
        <Part
          name="now-yours"
          tip={goes.yours ? 'What waits on you, in Tasks' : 'They are here, before the rest'}
          onGo={goes.yours}
        >
          <span aria-hidden className="now-dot" />
          {String(yours)}
          <span className="now-words"> {yours === 1 ? 'waits' : 'wait'} on you</span>
        </Part>
      )}
    </div>
  )
}
