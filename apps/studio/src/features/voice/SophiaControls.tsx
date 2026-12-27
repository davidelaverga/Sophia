// finishExchange / stopSpeaking / stopLooking → Sophia in the dock (S1-05A §6.2–§6.5): ask her in, Stop
// Speaking, Show Sophia this, Stop Looking, Resume and End. Each changes only the conversation; a brief that
// is running carries on whatever is pressed here. The server decides (a guest in the room refuses Resume);
// a refusal is said in its own words.
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import type { Snapshot } from '@sophia/contracts'
import { Tip } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { ApiError } from '../../api/client.ts'
import { controlExchange, showSophia, startExchange, type ExchangeControl } from '../../api/exchange.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { shortName, type FloorView, type RoomParticipant } from './room-view.ts'
import type { SophiaView } from './sophia-view.ts'
import { DOCK } from './dock-words.ts'
import { DockWord } from './DockWord.tsx'
import { HearMe } from './HearMe.tsx'

/** On the pilot it is an ear: her light was read as a screen's brightness. */
const HERS = DOCK.said ? ({ in: 'ear', out: 'earOff' } as const) : ({ in: 'sophia', out: 'sophiaOff' } as const)

interface Props {
  view: SophiaView
  /** Whom she would hear. */
  floor: FloorView
  snapshot: Snapshot
  projectId: string
  identity: Identity
  me: RoomParticipant | undefined
  /** Her own Allow audio: she speaks into a blocked sound, and the dock's line about the call's sound doesn't offer it. */
  allowAudio: boolean
  onAllowAudio: () => void
}

/** What a press that didn't go through says: no reply; the room moved on meanwhile; or the API's own words. */
function refusalWords(err: unknown): string {
  if (!(err instanceof ApiError) || err.status === 0) return 'No reply from Sophia. Try again.'
  return err.code === 'stale_revision' ? 'The room changed meanwhile. Try again.' : err.message
}

/** One control call at a time, the snapshot refreshed after it, a refusal kept until the next try. */
function useControl(projectId: string, identity: Identity) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err: unknown) {
      setError(refusalWords(err))
    } finally {
      setBusy(false)
      void queryClient.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
    }
  }
  return { busy, error, run }
}

/** What this person can show: their own shared screen first, else their camera; null when neither is on. */
function showable(me: RoomParticipant | undefined): 'screen' | 'camera' | null {
  if (me?.screenOn) return 'screen'
  return me?.cameraOn ? 'camera' : null
}

type Run = (action: () => Promise<unknown>) => Promise<void>

/** Ask Sophia in: she joins the conversation and hears whoever holds the floor. */
function AskIn({
  snapshot,
  identity,
  floor,
  busy,
  run,
}: Pick<Props, 'snapshot' | 'identity' | 'floor'> & { busy: boolean; run: Run }) {
  const ask = () =>
    run(() =>
      startExchange(identity.token, snapshot.room.id, crypto.randomUUID(), {
        expectedRoomRevision: snapshot.room.revision,
        allowVision: true,
      }),
    )
  return (
    <HearMe me={floor.mine || !floor.holder} busy={busy} className="pill warm has-tip" onGo={() => void ask()}>
      <DockWord
        icon={HERS.in}
        under={`Sophia, hear ${floor.holder && !floor.mine ? shortName(floor.holder.name) : 'me'}`}
      >
        {DOCK.ask(floor)}
      </DockWord>
      <Tip label={DOCK.askTip(floor)} />
    </HearMe>
  )
}

interface ShowProps {
  exchangeId: string
  source: 'screen' | 'camera'
  identity: Identity
  busy: boolean
  run: Run
}

function ShowSophia({ exchangeId, source, identity, busy, run }: ShowProps) {
  return (
    <button
      type="button"
      className="pill has-tip"
      disabled={busy}
      onClick={() => void run(() => showSophia(identity.token, exchangeId, source))}
    >
      <DockWord icon="eye" under="Show her">
        Show Sophia your {source}
      </DockWord>
      <Tip label="She sees at most one still a second, until anyone presses Stop looking" />
    </button>
  )
}

interface ConversationProps extends Props {
  exchangeId: string
  busy: boolean
  run: Run
}

/** Today what stops her looking is among the controls; on the pilot it is beside what says that she looks (StopLooking). */
function TodaysStop({ on, busy, onStop }: { on: boolean; busy: boolean; onStop: () => void }) {
  if (!on || DOCK.said) return null
  return (
    <button type="button" className="pill" disabled={busy} onClick={onStop}>
      <DockWord icon="eyeOff" said="Sophia stops looking" under="Don’t look">
        Stop looking
      </DockWord>
    </button>
  )
}

/** While she is in the conversation: Stop speaking, Show Sophia this, Stop looking, Resume, End. */
function Conversation({ view, snapshot, identity, me, exchangeId, busy, run }: ConversationProps) {
  const presence = snapshot.room.sophia
  const control = (action: ExchangeControl) => () => void run(() => controlExchange(identity.token, exchangeId, action))
  const source = showable(me)
  const mine = presence.looking?.participantIdentity === me?.identity && presence.looking?.source === source
  const canShow = view.exchange === 'open' && presence.allowVision && source !== null && !mine
  return (
    <>
      {view.speaking && (
        <button type="button" className="pill has-tip" disabled={busy} onClick={control('stop-speaking')}>
          <DockWord icon="speakerOff" under="Interrupt">
            {DOCK.quiet}
          </DockWord>
          <Tip label="Sophia stops talking; her work carries on" />
        </button>
      )}
      {canShow && <ShowSophia exchangeId={exchangeId} source={source} identity={identity} busy={busy} run={run} />}
      <TodaysStop on={presence.looking !== null} busy={busy} onStop={control('stop-looking')} />
      {view.exchange === 'paused' && (
        <button type="button" className="pill warm" disabled={busy} onClick={control('resume')}>
          <DockWord icon="play" said="Resume with Sophia" under="Resume">
            Resume
          </DockWord>
        </button>
      )}
      <button type="button" className="pill has-tip" disabled={busy} onClick={control('end')}>
        <DockWord icon={HERS.out} under="Stop Sophia">
          {DOCK.end}
        </DockWord>
        <Tip label={DOCK.endTip} />
      </button>
    </>
  )
}

export function SophiaControls(props: Props) {
  const { view, floor, snapshot, projectId, identity, allowAudio, onAllowAudio } = props
  const { busy, error, run } = useControl(projectId, identity)
  const exchangeId = snapshot.room.sophia.exchangeId
  return (
    <div className="floor sophia-controls">
      {/* "Speak with Sophia" names her; once she is in, the label says whose controls these are. */}
      {view.exchange !== 'none' && !DOCK.said && <span className="floor-label">Sophia</span>}
      {view.exchange === 'none' && <AskIn {...{ snapshot, identity, floor, busy, run }} />}
      {allowAudio && (
        <button type="button" className="pill warm" onClick={onAllowAudio}>
          <DockWord icon="speaker" said="Allow Sophia’s audio" under="Sound on">
            Allow audio
          </DockWord>
        </button>
      )}
      {view.exchange !== 'none' && exchangeId && (
        <Conversation {...props} exchangeId={exchangeId} busy={busy} run={run} />
      )}
      {error && (
        <span className="floor-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

/** The observation indicator: visible in the dock and the mini dock while Sophia is looking at anything. */
/** `quiet`: a copy for the eye where the announced one is covered (the panel's head over the dock). */
export function LookingIndicator({
  text,
  quiet = false,
  children,
}: {
  text: string | null
  quiet?: boolean
  children?: ReactNode
}) {
  if (!text) return null
  return (
    <span className="sophia-looking" role={quiet ? undefined : 'status'} aria-hidden={quiet || undefined}>
      <span className="sophia-looking-dot" aria-hidden />
      {text}
      {children}
    </span>
  )
}

/** On the pilot the way to stop it is beside what says that she looks, and nowhere else. */
export function StopLooking({ snapshot, projectId, identity }: Pick<Props, 'snapshot' | 'projectId' | 'identity'>) {
  const { busy, error, run } = useControl(projectId, identity)
  const { exchangeId, looking } = snapshot.room.sophia
  if (!DOCK.said || !exchangeId || !looking) return null
  const stop = () => void run(() => controlExchange(identity.token, exchangeId, 'stop-looking'))
  return (
    <button type="button" className="looking-stop" disabled={busy} title={error ?? undefined} onClick={stop}>
      {error ? 'Try again' : 'Stop looking'}
    </button>
  )
}
