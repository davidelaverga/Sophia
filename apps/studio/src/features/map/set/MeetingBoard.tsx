// The board of the Studio's room (docs/plans/room-knows.md). Before a call it says what the room knows, in the order it matters to
// whoever came; while people talk, what was asked is beside that, and what they talk of comes first; and after it, what came of
// it. A line of it goes to what it is about, and a decision is answered on the board itself. It is written there as ink
// (ink.ts), and the page has the same words and the same presses for whoever has no pointer, or no board.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { DiscussionEntry } from '@sophia/contracts'
import { cameFor, comesFor, headOf as cameHead, noteOf } from '../../../app/came.ts'
import { useDocumentViewer } from '../../artifacts/DocumentViewer.tsx'
import { MESSAGE, showInAddress } from '../../resources/link.ts'
import { ADDRESS_NAMED } from '../../resources/useAddressed.ts'
import { useProjectGo } from '../../studio/project-go.tsx'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { staysLine } from '../../voice/stays.ts'
import { useStaysHere } from '../../voice/use-stays.ts'
import { useRoomPresence } from '../../voice/useRoomPresence.ts'
import { useNow } from '../../../app/use-now.ts'
import { askedSince, onBoard, ROW, type Asked } from './board.ts'
import { useDeciding } from './deciding.ts'
import { Flying, useLanded } from './Flying.tsx'
import { BACK, NEWS, type Asking, type Page, type Said, type Written } from './ink.ts'
import { cameLines, headOf, staysKnown, type Known, type Leads } from './knows.ts'
import { useSetPlace } from './now.ts'
import { boardOn } from './place.ts'
import { offer, type Pressable } from './pressing.ts'
import { useBoardSize, useInk, type Stage } from './use-ink.ts'
import { roomNow } from '../world/world.ts'
import { lineOf, madeOf, withMade } from '../make/lines.ts'
import { OfShown } from '../call/OfShown.tsx'
import { Shared } from '../call/Shared.tsx'
import type { Under } from '../call/shown.ts'
import { useShown, type Shares, type Shown } from '../call/use-shown.ts'
import { OfMade } from '../make/OfMade.tsx'
import { UnderHere } from '../make/Under.tsx'
import { Arrives } from '../make/Arrives.tsx'
import { useOpenMaking } from '../make/open.ts'
import { useMade, type Made } from '../make/use-made.ts'
import { useKnows, type Project } from './use-knows.ts'
import { useHersHere } from './use-hers-here.ts'
import { useWelcomed } from './use-welcomed.ts'
import './meeting-board.css'

/** The call this person is in: who is there, and since when. */
interface Call {
  people: readonly RoomParticipant[]
  since: number
}

/** So much of the board's foot is behind her light and the heads before it, and so much is over the lines (ink.ts); and
 * as if it had two of them where all of it is on the page. */
const FREE = { hers: 40, asked: 84, all: 66, page: 66 + 2 * ROW }

const NOBODY: readonly RoomParticipant[] = []
const nameIn =
  (people: readonly RoomParticipant[]) =>
  ({ actorId, authorName }: DiscussionEntry): string =>
    shortName(people.find((p) => p.identity === actorId)?.name ?? authorName ?? 'Someone')

interface Over extends Call {
  until: number
}
/** The call that is over, for as long as they stay here. */
function useOver(call: Call | null): Over | null {
  // As it was while they were in it: who was there has a name after it too.
  const [was, setWas] = useState(call)
  const [over, setOver] = useState<Over | null>(null)
  if (call !== was && (call?.since !== was?.since || (call && call.people.length > (was?.people.length ?? 0)))) {
    setWas(call)
    setOver(was && !call ? { ...was, until: Date.now() } : null)
  }
  return over
}

/** What was asked in the call, or in the one that is over. */
function useAsked({ snapshot }: Project, call: Call | null, over: Over | null): readonly Asked[] {
  const { discussion } = snapshot
  const [since, people] = [call?.since ?? over?.since ?? null, (call ?? over)?.people ?? NOBODY]
  return useMemo(() => {
    if (since === null) return []
    const until = over?.until ?? Number.POSITIVE_INFINITY
    return askedSince(
      discussion.filter((e) => Date.parse(e.createdAt) <= until),
      since,
      nameIn(people),
    )
  }, [discussion, since, over, people])
}

const linkTo = (view: string) => document.querySelector<HTMLAnchorElement>(`.view-nav a[href*="/${view}"]`)
/** What someone came for is opened itself: a report over the room, a message and the brief beside it, a task on its board. */
function useOpens(): (is: Leads) => void {
  const [go, viewer, stays] = [useProjectGo(), useDocumentViewer(), useStaysHere()]
  return (is) => {
    if (is.is === 'stays') stays?.setOpen(true)
    else if (is.is === 'report') viewer?.open({ artifactId: is.artifactId })
    else if (is.is === 'task') go?.({ view: 'work', todoId: is.todoId })
    else if (is.is === 'brief') go?.({ view: 'studio', brief: true })
    else {
      showInAddress(is.messageId, MESSAGE)
      window.dispatchEvent(new Event(ADDRESS_NAMED))
    }
  }
}
/** A line goes to what it is about; the links of the bar go wherever this has no address of its own. */
function useGoes(): (known: Known) => void {
  const [go, viewer, opens] = [useProjectGo(), useDocumentViewer(), useOpens()]
  return ({ taskId, artifactId, opens: is }) => {
    if (is) opens(is)
    else if (viewer && artifactId !== null) viewer.open({ artifactId })
    else if (go && taskId !== null) go({ view: 'work', taskId })
    else linkTo(taskId ? 'work' : 'knowledge')?.click()
  }
}

interface SaidProps {
  head: string | null
  note: string | null
  news: string | null
  /** It is what brought them from their Home. */
  came: boolean
  knows: readonly Known[]
  asking: Asking | null
  onPress: (key: string) => void
  onOver: (key: string | null) => void
}

/** The same, on the page: seen where the board isn't, and else there for the keyboard and to be heard. */
function OnThePage({ head, note, news, knows, asking, came, onPress, onOver }: SaidProps) {
  if (knows.length === 0 && !head && !asking) return null
  const press = (key: string, words: string, says: string | null) => (
    <button type="button" onClick={() => onPress(key)} onFocus={() => onOver(key)} onBlur={() => onOver(null)}>
      <span>{words}</span>
      {says && <em>{says}</em>}
    </button>
  )
  return (
    <section
      className="board-said"
      aria-label="On the board"
      data-asking={asking !== null || undefined}
      data-came={came || undefined}
    >
      {asking ? (
        <>
          {press(BACK, 'Back', null)}
          <h2>{asking.question}</h2>
          <div role="group" aria-label="Your choice">
            {asking.choices.map(({ key, label }) => (
              <span key={key}>{press(key, label, null)}</span>
            ))}
          </div>
          <p role="status">{asking.says}</p>
        </>
      ) : (
        <>
          {head && <h2>{head}</h2>}
          {note && <p>{note}</p>}
          <ul>
            {knows.map(({ key, text, says, why, about }) => (
              <li key={key} data-key={key} data-why={why} data-about={about || undefined}>
                {press(key, text, says)}
              </li>
            ))}
          </ul>
          {news !== null && press(NEWS, news, null)}
        </>
      )}
    </section>
  )
}

/** How much is new, where that isn't all on the board; and whoever came for something has the rest of it from there. */
function newsOf(all: readonly Known[], shown: readonly Known[], came: boolean): string | null {
  if (came && shown.length === all.length) return 'See what’s under way'
  // What she makes has its own line, and isn't among what came.
  const news = all.filter((k) => k.why === 'new' && madeOf(k.key) === null).length
  return news > 0 ? `${String(news)} new since you were here` : null
}

/** What of it is pointed at, and what is pressed: a decision has the board until it is answered, or left. */
interface Presses {
  made: Made
  knows: Pick<ReturnType<typeof useKnows>, 'all' | 'board'>
  onDecided: (known: Known) => void
  onNews: () => void
  onOver: (key: string | null) => void
}
function usePresses(project: Project, { made, knows: { all, board }, onDecided, onNews, onOver }: Presses) {
  const [open, setOpen] = useState<string | null>(null)
  const goes = useGoes()
  const close = useCallback(() => {
    setOpen(null)
    onOver(null)
  }, [onOver])
  const done = useCallback(
    (known: Known) => {
      onDecided(known)
      close()
    },
    [onDecided, close],
  )
  const { asking, choose } = useDeciding(project, board, open, done)
  const onPress = (key: string) => {
    if (made.press(key)) return onOver(null)
    const known = all.find((k) => k.key === key)
    if (key === BACK) close()
    else if (key === NEWS) onNews()
    else if (asking) choose(key)
    else if (known?.decisionId) setOpen(known.decisionId)
    else if (known) goes(known)
    return undefined
  }
  const isOpen = asking !== null
  useEffect(() => {
    if (!isOpen) return undefined
    const leave = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', leave, true)
    return () => window.removeEventListener('keydown', leave, true)
  }, [isOpen, close])
  return { asking, onPress }
}

interface KnowingProps {
  stage: Stage
  said: Said
  on: boolean
  /** What is shared with everyone, which has the board while it is looked at there. */
  shown: Shown
  project: Project
  call: Call | null
}

/** What there is room for down the board, in its pixels. */
function useRoom(asks: boolean, came: boolean): number {
  const place = useSetPlace()
  const tall = place?.which === 'wide' ? boardOn(place).h - FREE.hers : FREE.page + (came ? 2 * ROW : 0)
  return tall - (asks ? FREE.asked : FREE.all)
}

/** What is said before all of it: in the call that is how the room is. */
const headFor = (
  call: Call | null,
  over: Over | null,
  asked: readonly Asked[],
  all: readonly Known[],
  rests: boolean,
): string | null => {
  if (call && !rests) return null
  const left = asked.length > 0 || all.some((k) => k.why === 'kept')
  return !call && over && left ? 'After the call' : headOf(all)
}

/** Of the calls this person was in here, the one that counts: the one they are in, or the last one. */
function useCalls(call: Call | null) {
  const over = useOver(call)
  return { over, since: (call ?? over)?.since ?? null }
}

/** Nothing else is said with it. */
const NOTHING: readonly Known[] = []

/** What brought them, from their Home or from whoever invited them, has the board until they ask for the rest, or are in a call. */
function useCame(project: Project, calls: boolean, { all, board }: ReturnType<typeof useKnows>, said: Said) {
  const { projectId, identity } = project
  const welcomed = useWelcomed(project)
  const now = useNow(30_000)
  const [came, setCame] = useState(() => cameFor(projectId))
  const head = came && !calls ? cameHead(came, now) : null
  const there = useRoomPresence(projectId, identity, came?.meets !== undefined && !calls)
  const knows = useMemo(() => ({ all: came && head !== null ? cameLines(came) : all, board }), [came, head, all, board])
  const rest = () => {
    comesFor(null)
    setCame(null)
  }
  if (head === null && welcomed && !calls) {
    const is = { text: welcomed.head, note: welcomed.note, session: null, soon: null }
    return { knows: { all: NOTHING, board }, head: welcomed.head, said: is, rest: welcomed.rest }
  }
  if (head === null) return { knows, head, said, rest }
  // Said first it isn't said again beside it; and with nothing else to say it has the board.
  const people = there.known ? there.people.map((p) => shortName(p.name)) : null
  return { knows, head, said: { text: head, note: came && noteOf(came, people), session: null, soon: null }, rest }
}

/** Something came of what is said here: a ring of her light goes out from her as it is written. */
function useTold(all: readonly Known[]) {
  const noted = useStaysHere()?.noted.length ?? 0
  const done = all.filter((k) => k.why === 'done').length
  const was = useRef({ done, noted })
  useEffect(() => {
    if (done > was.current.done || noted > was.current.noted) roomNow()?.scene.rings()
    was.current = { done, noted }
  }, [done, noted])
}

/** What was decided here, and what Sophia noted from this person in the call or in the one that is over. */
function useOwn(decided: readonly Known[], talks: boolean): readonly Known[] {
  const stays = useStaysHere()
  const text = stays && staysLine(stays.noted.length, stays.heard, talks)
  return useMemo(() => (text ? [...decided, staysKnown(text)] : decided), [decided, text])
}

/** What there is to say, in the order it matters: with what Sophia makes among it, a line each (make/lines.ts). */
function useSaid(project: Project, call: Call | null, is: Said, lines: readonly Known[]) {
  const { over, since } = useCalls(call)
  const [decided, setDecided] = useState<readonly Known[]>([])
  const onDecided = useCallback((one: Known) => setDecided((was) => [...was.filter((d) => d.key !== one.key), one]), [])
  const made = JSON.stringify(lines)
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `made` is these lines, by what they say
  const own = useMemo(() => [...decided, ...lines], [decided, made])
  const all = useKnows(project, since, call !== null, useOwn(own, call !== null))
  useTold(all.all)
  return { ...useCame(project, since !== null, all, is), asked: useAsked(project, call, over), all, over, onDecided }
}

/** What is on its way has its line kept for it once the board was written with that; with no room for it there it is only counted as come. */
function useKept(
  flights: ReturnType<typeof useLanded>['flights'],
  page: Page | null,
  lines: readonly Asked[],
  asking: boolean,
  land: (id: string) => void,
): ReadonlySet<string | undefined> {
  const lost = flights.find((f) => page === null || asking || !lines.includes(f.one))?.one.id
  useEffect(() => {
    if (lost !== undefined) land(lost)
  }, [lost, land])
  return new Set(page?.words.map((w) => w.of))
}

/** What is pressed on the board is as it was written last, each time that is. */
function useOffered(it: Pressable | null) {
  useEffect(() => {
    offer(it)
    return () => offer(null)
  })
}

/** What the board had, in a line, while what is shared has it. */
function underOf(open: Made['open'], head: string | null, said: Said, all: readonly Known[] = []): Under {
  if (open) {
    const line = lineOf(open)
    return { text: line.text, says: line.says, why: line.why }
  }
  return { text: head ?? said.text, says: null, why: all[0]?.why ?? 'rest' }
}

/** On a phone too the board is written on in the call, and as soon as something that was made has it. */
function useHas(call: KnowingProps['call']): boolean {
  const open = useOpenMaking()
  return open !== null || call !== null
}

function Knowing({ stage, said: is, on, project, call, shown }: KnowingProps) {
  const people = call?.people ?? NOBODY
  const has = useHas(call)
  const [over, onOver] = useState<string | null>(null)
  const made = useMade(project, over, useBoardSize(on, has), shown.has)
  const { knows, said, head: came, rest, asked, all, over: ended, onDecided } = useSaid(project, call, is, made.lines)
  const { here, flights, land } = useLanded(asked, people, stage)
  const room = useRoom(asked.length > 0, came !== null)
  // What is on its way has its line kept for it.
  const coming = flights.map((f) => f.one)
  const fits = onBoard([...here, ...coming], knows.all, room)
  const lines = { ...fits, knows: withMade(fits.knows, knows.all) }
  const onNews = () => {
    if (came !== null && lines.knows.length === knows.all.length) rest()
    else linkTo('updates')?.click()
  }
  const { asking, onPress } = usePresses(project, { made, knows, onDecided, onNews, onOver })
  const head = came ?? headFor(call, ended, lines.asked, knows.all, said.rests ?? false)
  const news = call ? null : newsOf(knows.all, lines.knows, came !== null && all.all.length > 0)
  const under = underOf(made.under, head, said, knows.all)
  // What Sophia speaks of is as what is pointed at; a hand that only rests somewhere takes nothing from it.
  const hers = useHersHere(project, all, stage)
  const written: Written = {
    said,
    head,
    news,
    ...lines,
    coming: coming.map((c) => c.id),
    asking,
    over: hers ?? over,
    made: shown.page(under, over) ?? made.page,
  }
  const { page, inked, size } = useInk(stage, written, { on, has, tells: made.tells + shown.tells })
  const onAt = ({ x }: { x: number }) => made.wipe(x)
  const pressed = (key: string) => void (shown.press(key) || onPress(key))
  useOffered(page && { rows: page.rows, size, onPress: pressed, onOver, onAt })
  const kept = useKept(flights, page, lines.asked, asking !== null, land)
  return (
    <>
      {shown.has ? (
        <OfShown {...{ shown, under, onOver }} people={people} />
      ) : (
        <OfBoard {...{ made, size }}>
          <OnThePage
            {...{ asking, onPress, onOver, head, news }}
            knows={lines.knows}
            came={came !== null}
            note={came && said.note}
          />
        </OfBoard>
      )}
      <Arrives open={made.open} page={inked} size={size} />
      <OnTheirWay {...{ page, size, land }} flights={flights.filter((f) => kept.has(f.one.id))} />
    </>
  )
}

interface OnTheirWayProps extends Pick<ReturnType<typeof useLanded>, 'flights' | 'land'> {
  page: Page | null
  size: ReturnType<typeof useBoardSize>
}
const OnTheirWay = ({ page, size, flights, land }: OnTheirWayProps) =>
  page &&
  flights.map((flight) => <Flying key={flight.one.id} {...{ flight, page, size }} onLand={() => land(flight.one.id)} />)

/** The page's own of what has the board: something she makes, or the lines, with what is made under them. */
function OfBoard({
  made,
  size,
  children,
}: {
  made: Made
  size: ReturnType<typeof useBoardSize>
  children: ReactElement<SaidProps>
}) {
  const { onPress, onOver } = children.props
  if (made.open) return <OfMade {...{ made, size, onPress, onOver }} open={made.open} />
  return (
    <>
      {children}
      <UnderHere all={made.all} />
    </>
  )
}

function Quiet({
  stage,
  said,
  on,
  shown,
  people,
}: Pick<KnowingProps, 'stage' | 'said' | 'on' | 'shown'> & { people: readonly RoomParticipant[] }) {
  const [over, onOver] = useState<string | null>(null)
  const under = underOf(null, null, said)
  const written = { said, head: null, news: null, asked: [], knows: [], coming: [], asking: null, over }
  const { page, size } = useInk(
    stage,
    { ...written, made: shown.page(under, over) },
    { on, has: shown.has, tells: shown.tells },
  )
  useOffered(shown.has && page ? { rows: page.rows, size, onPress: shown.press, onOver } : null)
  return shown.has ? <OfShown {...{ shown, under, onOver, people }} /> : null
}

interface Props {
  stage: Stage
  said: Said
  /** There is something to press beside what is said: that is the page's own. */
  pressed: boolean
  /** The project, as this person can read it; null for a guest, and until it is here. */
  project: Project | null
  call: Call | null
  shares: Shares
}

export function MeetingBoard({ stage, said, pressed, project, call, shares }: Props) {
  const size = useBoardSize(true, true)
  const shown = useShown(shares, size)
  return (
    <>
      {project ? (
        <Knowing {...{ stage, said, project, call, shown }} on={!pressed} />
      ) : (
        <Quiet {...{ stage, said, shown }} people={shares.people} on={!pressed} />
      )}
      <Shared {...{ stage, shares, shown, size }} />
    </>
  )
}
