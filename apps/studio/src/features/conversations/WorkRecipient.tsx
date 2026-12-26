import { useId } from 'react'
import { Mark } from '../../app/Mark.tsx'
import type { WorkspaceActionReadinessV1, WorkspaceMessageDestinationV1 } from '@sophia/contracts'
import { finchReplyTeamOnly } from './finch-work-reply.ts'

export type WorkDestination = Extract<WorkspaceMessageDestinationV1, { surface: 'saved_work' }>

export function workDestination(askSophia: boolean): WorkDestination {
  return { surface: 'saved_work', recipient: askSophia ? 'sophia' : 'team', audience: 'project_members' }
}

export function workReadiness(current: boolean, available: boolean, reason: string | null): WorkspaceActionReadinessV1 {
  if (!current) return { state: 'unverified' }
  return available ? { state: 'available' } : { state: 'unavailable', reason: reason ?? 'unknown' }
}

function unavailableWords(reason: string) {
  switch (reason) {
    case 'replies_disabled':
      return 'Sophia replies are turned off. A project admin can check the project settings.'
    case 'calls_exhausted':
      return 'The project’s call limit was reached. The grant owner can check the allowance.'
    case 'grant_disabled':
    case 'grant_expired':
      return 'Sophia’s reply allowance is unavailable. The grant owner can check its status.'
    case 'runtime_unavailable':
    case 'cleanup_capacity':
      return 'Sophia can’t be reached right now.'
    case 'replies_not_enabled':
      return 'Sophia replies aren’t enabled for you here.'
    default:
      return 'Sophia’s reply availability couldn’t be confirmed.'
  }
}

export function WorkRecipient({
  destination,
  readiness,
  teamOnly,
  fixed,
  online,
  checking,
  separateAskAvailable = false,
  onChoose,
  onCheck,
}: {
  destination: WorkDestination
  readiness: WorkspaceActionReadinessV1
  teamOnly: boolean
  fixed: boolean
  online: boolean
  checking: boolean
  separateAskAvailable?: boolean
  onChoose: (askSophia: boolean) => void
  onCheck: () => void
}) {
  const name = useId()
  const note = useId()
  const sophia = destination.recipient === 'sophia'
  const canCheck = online && !checking && sophia && !teamOnly && readiness.state !== 'available'
  const status = recipientStatus(sophia, readiness, { online, teamOnly, checking, separateAskAvailable })

  return (
    <div className="conv-destination">
      {teamOnly && !sophia ? (
        <strong>Message team</strong>
      ) : teamOnly && finchReplyTeamOnly(readiness) ? (
        <button type="button" className="text-button" disabled={fixed} onClick={() => onChoose(false)}>
          Choose Message team
        </button>
      ) : (
        <div role="radiogroup" aria-label="Message recipient" aria-describedby={note} className="conv-recipients">
          <Recipient name={name} marked checked={sophia} disabled={fixed || teamOnly} choose={() => onChoose(true)}>
            Message Sophia
          </Recipient>
          <Recipient name={name} checked={!sophia} disabled={fixed} choose={() => onChoose(false)}>
            Message team
          </Recipient>
        </div>
      )}
      <p className="conv-destination-note" id={note} role="status" data-tip-clear>
        <span>Visible to project members. {status}</span>
        {canCheck && (
          <button type="button" className="text-button" onClick={onCheck}>
            Check reply availability
          </button>
        )}
      </p>
    </div>
  )
}

function recipientStatus(
  sophia: boolean,
  readiness: WorkspaceActionReadinessV1,
  {
    online,
    teamOnly,
    checking,
    separateAskAvailable,
  }: {
    online: boolean
    teamOnly: boolean
    checking: boolean
    separateAskAvailable: boolean
  },
) {
  if (!online) return 'Offline. Your draft stays here.'
  if (!sophia) return 'Sending posts to the conversation without requesting a Sophia reply.'
  const status = teamOnly
    ? 'Sophia replies are unavailable here. Choose Message team to change the destination.'
    : replyStatus(readiness, checking)
  return separateAskAvailable ? `The send arrow uses Message Sophia. ${status}` : status
}

function replyStatus(readiness: WorkspaceActionReadinessV1, checking: boolean) {
  if (readiness.state === 'available') return 'Requests a reply from Sophia.'
  if (checking) return 'Checking whether Sophia can answer…'
  if (readiness.state === 'unavailable') return unavailableWords(readiness.reason)
  return 'Sophia’s reply availability couldn’t be confirmed.'
}

function Recipient({
  name,
  marked = false,
  checked,
  disabled,
  choose,
  children,
}: {
  name: string
  marked?: boolean
  checked: boolean
  disabled: boolean
  choose: () => void
  children: string
}) {
  return (
    <label className="conv-recipient">
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={choose} />
      {marked && <Mark />}
      {children}
    </label>
  )
}
