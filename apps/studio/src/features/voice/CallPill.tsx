// The call as a pill in a bar, wherever its room is out of sight: the places' bar, or the head of another project
// (call-stays-across-projects.md). Back to the room, the call's switches and Leave, the same as the mini dock's. What
// this person sends shows here with its off switch: nothing sends out of sight.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Tip } from '@sophia/ui'
import { useCommands } from '../../app/useCommands.ts'
import { noteRole } from './call-end.ts'
import { callCommands } from './call-commands.ts'
import { CallSwitches, type Sending } from './CallSwitches.tsx'
import { DOCK } from './dock-words.ts'
import { haveSlot } from './pill-slot.ts'
import { LookingIndicator } from './SophiaControls.tsx'

export interface InCall {
  title: string
  /** What this person sends: whatever is on shows here with its off switch (nothing sends out of sight). */
  sending: Sending
  /** Text mode while it holds: said here too, and one press goes back to voice. */
  textMode: boolean
  /** What Sophia is looking at, in words, or null. */
  looking: string | null
  /** What stopped a device in the call, in words, or null. */
  note: string | null
  /** Back to the project's room. */
  onReturn: () => void
  onLeave: () => void
  onMicrophone: (on: boolean) => void
  onCamera: (on: boolean) => void
  onScreen: (on: boolean) => void
  onVoice: () => void
}

/**
 * In a room: the bar says so. Back to it, and the call's switches and Leave, the same as the mini dock's. Under it, what
 * the call's dock would say: what Sophia is looking at, and what stopped a device (a screen an admin stopped said
 * politely, noteRole). These are the copies a screen reader hears: the dock's own are inside the project kept out of
 * sight.
 */
export function CallPill({ call }: { call: InCall }) {
  return (
    <>
      <PillSwitches call={call} />
      {(call.looking ?? call.note) && (
        <div className="room-pill-notes">
          <LookingIndicator text={call.looking} />
          {call.note && (
            <p className="dock-note" role={noteRole(call.note)}>
              {call.note}
            </p>
          )}
        </div>
      )}
    </>
  )
}

/** On the pilot it is at the foot of the page, wherever one goes, as it is in every section of the project it is of. */
export function CallFoot({ call }: { call: InCall }) {
  return (
    <div className="call-foot">
      <CallPill call={call} />
    </div>
  )
}

/**
 * The pill goes when the call ends, however it ends (Leave, another tab taking the call, a lost connection): a focus
 * inside it goes to its bar's mark, which stays, never to the page (where the next letter would be a place's key).
 * Only a focus the pill took with it: one that went elsewhere meanwhile (⌘K's palette, opened as the call was ending)
 * stays where it is, or the palette's typing would go to the page's keys. Floating on a narrow screen, the pill is out
 * of the bar: its project's header is the bar then (Codex P2 on #632).
 */
function useFocusAfterCall(pill: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = pill.current
    const bar =
      el?.closest('.topbar') ??
      el?.closest('.shell')?.querySelector('.topbar') ??
      document.querySelector('.vp-top, .topbar')
    return () => {
      if (!el?.contains(document.activeElement)) return
      requestAnimationFrame(() => {
        const now = document.activeElement
        if (now !== null && now !== document.body && now.isConnected) return
        bar?.querySelector<HTMLElement>('.mark')?.focus({ preventScroll: true })
      })
    }
  }, [pill])
}

/** The call's switches inside a sheet opened over the pill, as the pill's (their keys are the pill's). */
export function CallPillSwitches({ call }: { call: InCall }) {
  const controls = {
    setMicrophone: call.onMicrophone,
    setCamera: call.onCamera,
    setScreenShare: call.onScreen,
    leave: call.onLeave,
  }
  return (
    <CallSwitches
      sending={call.sending}
      controls={controls}
      textMode={{ on: call.textMode, onVoice: call.onVoice }}
      keys={false}
      side="bottom"
    />
  )
}

/** On the pilot what goes on in the call is told here too, by the project that has it (pill-slot.ts). */
function GoesOn({ onReturn }: Pick<InCall, 'onReturn'>) {
  const [el, setEl] = useState<HTMLSpanElement | null>(null)
  const open = useRef(onReturn)
  useEffect(() => {
    open.current = onReturn
  })
  useEffect(() => {
    if (!el) return undefined
    haveSlot({ el, open: () => open.current() })
    return () => haveSlot(null)
  }, [el])
  return <span ref={setEl} className="room-pill-now" />
}

function PillSwitches({ call }: { call: InCall }) {
  const pill = useRef<HTMLDivElement>(null)
  useFocusAfterCall(pill)
  const controls = {
    setMicrophone: call.onMicrophone,
    setCamera: call.onCamera,
    setScreenShare: call.onScreen,
    leave: call.onLeave,
  }
  // The call's keys come with its switches here, as they allow (docs/plans/call-keys-anywhere.md).
  useCommands(callCommands(call.sending, controls))
  return (
    <div ref={pill} className="room-pill" role="group" aria-label="Your call">
      <span className="live" aria-hidden />
      <button type="button" className="t has-tip" onClick={call.onReturn}>
        In {call.title}
        <Tip label="Open the room" side="bottom" />
      </button>
      {DOCK.said && <GoesOn onReturn={call.onReturn} />}
      <CallSwitches
        sending={call.sending}
        controls={controls}
        textMode={{ on: call.textMode, onVoice: call.onVoice }}
        keys
        said={DOCK.said}
        side={DOCK.said ? 'top' : 'bottom'}
      />
    </div>
  )
}
