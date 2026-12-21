// The project as a map (docs/plans/project-map.md): each goal an island whose coast is drawn by what stands on it, its
// work on one side and what came of it on the other. A press goes in, Esc or the path comes out, the wheel or a drag
// moves by hand; the field finds things where they stand, or asks Sophia, and her reading happens on the map. A
// prototype behind the map flag (app/map.ts): the Studio's other views are as they were.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EmptyState, ReadNote } from '@sophia/ui'
import type { Snapshot } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { useCommands } from '../../app/useCommands.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { AroundSheet, Light, Thread } from './around-view.tsx'
import { asks, find } from './find.ts'
import { LandView, placeAt } from './land-view.tsx'
import { MapField } from './map-field.tsx'
import { mapKeys, useFollowFocus } from './map-keys.ts'
import type { Spot } from './map-layout.ts'
import { MapList } from './map-list.tsx'
import type { Piece } from './map-model.ts'
import { MapSide } from './map-side.tsx'
import { MapTop, TasksMissing } from './map-top.tsx'
import { Relief } from './relief-view.tsx'
import { useAsk } from './use-ask.ts'
import { atOf, useChart } from './use-chart.ts'
import { useFlights } from './use-flights.ts'
import { ALL, useWhere, type Where } from './use-where.ts'
import { useWork, type Work } from './use-work.ts'
import './map-tokens.css'
import './map.css'

export interface ProjectMapProps {
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  board: ReadBoard | undefined
  /** The board could not be read: the tasks on the map are missing, not none. */
  boardFailed: boolean
  retryBoard?: (() => void) | undefined
  /** Editors and admins ask Sophia and decide; viewers look. */
  canAct: boolean
}

export function ProjectMap({ snapshot, ...rest }: ProjectMapProps) {
  if (!snapshot)
    return (
      <section className="map" data-waiting>
        <ReadNote className="map-note">Drawing the map…</ReadNote>
      </section>
    )
  return <Stage snapshot={snapshot} {...rest} />
}

type StageProps = ProjectMapProps & { snapshot: Snapshot }

/** Where the person is on the map, what is with it, and how they move. */
function useStage({ snapshot, board, projectId, identity }: StageProps) {
  const stage = useRef<HTMLElement>(null)
  const { islands, chart, spots, records } = useChart(snapshot, board)
  const { where, go } = useWhere()
  const at = useMemo(() => atOf(where, chart), [where, chart])
  const [words, setWords] = useState('')
  const [pointed, setPointed] = useState<Spot | null>(null)
  const found = useMemo(() => (words.trim().length > 1 ? find(words, islands) : null), [words, islands])
  const work = useWork({ snapshot, chart, chosen: at.spot?.piece ?? null, records, projectId, identity })
  const pressed = useFollowFocus(stage, where)
  // What the words find lights up and the map goes to it; a question leaves the map as it is, and offers it in the list.
  const shown = found && found.length > 0 && !asks(words) ? found : null
  const { strayed, whole } = useFlights({ stage, chart, spots, where, at, work, found: shown, go })
  const press = useCallback(
    (to: Where) => {
      pressed.current = true
      setPointed(null)
      go(to)
    },
    [go, pressed],
  )
  const openPiece = useCallback((piece: Piece) => press({ at: 'piece', key: piece.key }), [press])
  const out = () => {
    if (strayed) whole()
    else press(at.spot && at.land ? { at: 'island', id: at.land.island.id } : ALL)
  }
  // Esc is the map's only where there is somewhere to step out to.
  const leave = strayed || at.land || at.spot ? out : null
  const lit = useMemo(() => ({ found: shown && new Set(shown.map((f) => f.key)), read: work.own }), [shown, work.own])
  const seen = { islands, chart, spots, records, where, at, work, found, lit }
  return {
    ...seen,
    stage,
    words,
    setWords,
    pointed,
    setPointed,
    press,
    openPiece,
    out,
    leave,
    whole: strayed ? whole : null,
  }
}

type OnStage = ReturnType<typeof useStage>

function Stage(props: StageProps) {
  const on = useStage(props)
  const { stage, chart, spots, where, at, work, pointed, press, openPiece, setWords } = on
  const [listed, setListed] = useState(false)
  const { asking, ask, arrived, taken } = useAsk(props.projectId, props.identity, spots)
  useEffect(() => {
    if (!arrived) return
    taken()
    setWords('')
    openPiece(arrived.piece)
  }, [arrived, taken, openPiece, setWords])
  return (
    <section
      ref={stage}
      className="map"
      aria-label={`Map of ${props.snapshot.title}`}
      data-at={where.at}
      data-finding={on.lit.found ? '' : undefined}
      data-working={work.light ? '' : undefined}
      onKeyDown={mapKeys(stage, chart, at, on.leave)}
    >
      <Relief lands={chart.lands} at={at.land?.island.id ?? null} onEnter={(id) => press({ at: 'island', id })} />
      <Lands on={on} listed={listed} />
      <OnTheMap work={work} spots={spots} />
      <span className="sr-only" role="status">
        {heard(work)}
      </span>
      {pointed && !at.land?.spots.includes(pointed) && <PointedAt spot={pointed} />}
      <MapTop {...{ at, press }} islands={on.islands} whole={on.whole} />
      {listed && <Listed on={on} />}
      <TasksMissing failed={props.boardFailed} retry={props.retryBoard} />
      {chart.lands.length > 0 && <AsWhat listed={listed} turn={() => setListed(!listed)} />}
      <Field on={on} asking={asking} onAsk={props.canAct ? ask : undefined} />
      <Side on={on} {...props} />
    </section>
  )
}

function Lands({ on, listed }: { on: OnStage; listed: boolean }) {
  const { chart, at, lit, press, openPiece, setPointed } = on
  const here = at.land?.island.id ?? null
  if (chart.lands.length === 0)
    return <EmptyState className="map-note">Goals, and what Sophia makes for them, will be drawn here.</EmptyState>
  return (
    <ul className="lands" inert={listed}>
      {chart.lands.map((land, i) => (
        <LandView
          key={land.island.id}
          {...{ land, lit }}
          order={i}
          on={here === land.island.id}
          aside={here !== null && here !== land.island.id}
          chosen={at.spot?.piece.key ?? null}
          onEnter={() => press({ at: 'island', id: land.island.id })}
          onOpen={openPiece}
          onPoint={setPointed}
        />
      ))}
    </ul>
  )
}

const AsWhat = ({ listed, turn }: { listed: boolean; turn: () => void }) => (
  <button type="button" className="map-as pill" onClick={turn}>
    {listed ? 'As a map' : 'As a list'}
  </button>
)

const Listed = ({ on }: { on: OnStage }) => (
  <MapList islands={on.islands} chosen={on.at.spot?.piece.key ?? null} found={on.lit.found} onOpen={on.openPiece} />
)

interface FieldProps {
  on: OnStage
  asking: ReturnType<typeof useAsk>['asking']
  onAsk: ((question: string, goalId: string | null) => Promise<void>) | undefined
}

/** The one field over the map; a question asked inside a goal is about that goal. */
function Field({ on, asking, onAsk }: FieldProps) {
  const field = useRef<HTMLInputElement>(null)
  const goal = on.at.land?.island.goal ?? null
  useCommands([{ id: 'map-find', words: 'Find on the map', group: 'do', key: '/', run: () => field.current?.focus() }])
  return (
    <MapField
      {...{ field, asking }}
      words={on.words}
      onWords={on.setWords}
      found={on.found ?? []}
      onOpen={(f) => {
        on.setWords('')
        on.press(f.piece ? { at: 'piece', key: f.key } : { at: 'island', id: f.island.id })
      }}
      onAsk={onAsk ? (question) => void onAsk(question, goal?.id ?? null) : undefined}
      about={goal?.title ?? null}
    />
  )
}

function Side({ on, projectId, identity, canAct, board, snapshot }: StageProps & { on: OnStage }) {
  const { at, work, records, press, out } = on
  if (!at.spot || !at.land) return null
  const { piece } = at.spot
  return (
    <MapSide
      {...{ projectId, identity, canAct, board, piece }}
      island={at.land.island}
      sources={work.sources}
      task={work.phase === 'over' ? undefined : work.task}
      from={piece.kind === 'report' ? snapshot.work.find((t) => t.id === piece.taskId) : undefined}
      own={records}
      onOpen={(key) => press({ at: 'piece', key })}
      onClose={out}
    />
  )
}

/** What a screen reader hears of her work: that it began, and that the report is out. */
function heard(work: Work): string {
  if (!work.task || !work.sheet) return ''
  return work.phase === 'reading' ? 'Sophia is researching' : `The report is ready: ${work.sheet.piece.title}`
}

/** Sophia at work on the map, or what a finished report rests on: the threads, the pages, her light and her words. */
function OnTheMap({ work, spots }: { work: Work; spots: ReadonlyMap<string, Spot> }) {
  const { sheet, pages, own, light, phase, says } = work
  if (!sheet) return null
  const beside = [...own].flatMap((key) => {
    const to = spots.get(key)
    return to && key !== sheet.piece.key ? [{ key, to }] : []
  })
  return (
    <div className="map-work" data-phase={phase}>
      {beside.map(({ key, to }) => (
        <Thread key={key} from={sheet} to={to} />
      ))}
      <AroundSheet
        spot={sheet}
        pages={pages}
        gathering={phase === 'gathering'}
        label={phase === 'over' ? 'What it cites' : 'What Sophia is reading'}
      />
      {light && <Light sheet={sheet} at={light} pages={pages} spots={spots} />}
      {says && (
        <p className="map-says" style={placeAt(sheet)}>
          <span key={says}>{says}</span>
        </p>
      )}
    </div>
  )
}

/** From afar a piece can't be read: under the pointer it says its name. */
function PointedAt({ spot }: { spot: Spot }) {
  return (
    <span className="map-tip" style={placeAt(spot)} aria-hidden>
      <b>{spot.piece.title}</b>
      {spot.piece.note}
    </span>
  )
}
