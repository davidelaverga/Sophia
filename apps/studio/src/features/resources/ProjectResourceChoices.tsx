import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ConversationCapability, NativeStaticDesignResource } from '@sophia/contracts'
import { listConversations } from '../../api/conversations.ts'
import { readDesignTerms } from '../../api/native-static-design.ts'
import { clock } from '../../app/time-words.ts'
import { usePilot } from '../../app/creative-flow-pilot.ts'
import { CREATIVE_FLOW_RESOURCE_SIMULATION, LIVE_WORK_ASK } from '../../app/native-resources.ts'
import { CreativeFlowResources, LiveCreativeFlowResources, UNVERIFIED_FUNDING } from './CreativeFlowResources.tsx'
import { ADDRESSED_CONVERSATION_INPUTS, CONVERSATIONS } from '../../app/vision.ts'
import { NATIVE_STATIC_DESIGN } from '../explore/NativeBriefDesign.tsx'
import { useProjectGo } from '../studio/project-go.tsx'

interface Props {
  projectId: string
  token: string
  subject: string
}

const scope = ({ projectId, subject }: Props) => [subject, projectId]

function Checked({ at }: { at: number }) {
  const date = new Date(at).toISOString()
  return (
    <small>
      Checked <time dateTime={date}>{clock(date)}</time>
    </small>
  )
}

function DesignResource({ resource, observedAt }: { resource: NativeStaticDesignResource; observedAt: number }) {
  return (
    <>
      <p>Ready to review terms for the current accepted Brief.</p>
      <dl>
        <div>
          <dt>Requester</dt>
          <dd>You</dd>
        </div>
        <div>
          <dt>Executor</dt>
          <dd>{resource.label}</dd>
        </div>
        <div>
          <dt>Reported payer</dt>
          <dd>{resource.payerLabel}</dd>
        </div>
        <div>
          <dt>Cap for this Brief</dt>
          <dd>
            {resource.capUsd.replace(/(\.\d{2}\d*?)0+$/u, '$1')} {resource.currency}
          </dd>
        </div>
      </dl>
      <Checked at={observedAt} />
    </>
  )
}

function NativeDesignChoice(props: Props) {
  const { projectId, token } = props
  const read = useQuery({
    queryKey: ['resource-choice-design', ...scope(props)],
    queryFn: ({ signal }) => readDesignTerms({ projectId, token }, signal),
    enabled: NATIVE_STATIC_DESIGN,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  if (!NATIVE_STATIC_DESIGN) return <p>Native design terms aren’t available in this Studio.</p>
  if (read.isFetching) return <p role="status">Checking native design terms…</p>
  if (read.isError) return <p>Native design terms couldn’t be verified.</p>
  if (read.data?.state === 'ready')
    return <DesignResource resource={read.data.resource} observedAt={read.dataUpdatedAt} />
  return <p>No qualified native design route was returned for your current Brief.</p>
}

function conversationReadiness(capability: ConversationCapability): string {
  if (capability.state === 'off') return 'Saved conversations are unavailable here.'
  if (capability.state === 'read_only') return 'Saved conversations can be read here.'
  if (capability.ask === 'available') {
    return ADDRESSED_CONVERSATION_INPUTS
      ? 'Reply availability depends on the selected conversation.'
      : 'The project reports Sophia replies available.'
  }
  return replyRefusal(capability.askReason)
}

function replyRefusal(reason: string | null): string {
  switch (reason) {
    case 'calls_exhausted':
      return 'The project’s reply call allowance was reached.'
    case 'grant_disabled':
    case 'grant_expired':
      return 'The project’s reply grant is unavailable.'
    case 'runtime_unavailable':
    case 'cleanup_capacity':
      return 'The Sophia reply runtime is unavailable.'
    case 'replies_disabled':
    case 'replies_not_enabled':
      return 'Sophia replies are turned off here.'
    case null:
    default:
      return 'Sophia reply readiness couldn’t be verified.'
  }
}

function ConversationChoice(props: Props) {
  const { projectId, token } = props
  const read = useQuery({
    queryKey: ['resource-choice-conversation', ...scope(props)],
    queryFn: async ({ signal }) => {
      const current = await listConversations(token, projectId, signal)
      if (current.projectId.toLowerCase() !== projectId.toLowerCase()) throw new Error('Conversation scope changed')
      return current.capability
    },
    enabled: CONVERSATIONS,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  if (!CONVERSATIONS) return <p>Saved conversations aren’t served in this Studio.</p>
  if (read.isFetching) return <p role="status">Checking saved conversation readiness…</p>
  if (!read.isSuccess) return <p>Saved conversation readiness couldn’t be verified.</p>
  return (
    <>
      <p>{conversationReadiness(read.data)} The conversation check doesn’t report a payer or spend cap.</p>
      <Checked at={read.dataUpdatedAt} />
    </>
  )
}

function ApiFundingChoice(props: Props) {
  const pilot = usePilot()
  const matchesLive = (grant: NonNullable<typeof pilot>['grant'] | undefined) =>
    grant?.kind === 'signed' && grant.scope.actorId === props.subject && grant.scope.projectId === props.projectId
  if (LIVE_WORK_ASK && matchesLive(pilot?.grant))
    return (
      <LiveCreativeFlowResources
        {...props}
        mayRead={() => matchesLive(pilot?.current())}
        authorizeChange={() => {
          const lease = pilot?.capture()
          return lease && matchesLive(lease.grant) ? lease.valid : undefined
        }}
      />
    )
  if (CREATIVE_FLOW_RESOURCE_SIMULATION && pilot?.grant?.kind === 'isolated')
    return <CreativeFlowResources {...props} />
  return <p>{UNVERIFIED_FUNDING}</p>
}

export function ProjectResourceChoices(props: Props) {
  const id = useId()
  const go = useProjectGo()
  return (
    <div className="resource-choices">
      <section aria-labelledby={`${id}-design`}>
        <h3 id={`${id}-design`}>Design and conversation</h3>
        <div className="resource-choice-grid">
          <div>
            <h4>Native Brief design</h4>
            <NativeDesignChoice {...props} />
          </div>
          <div>
            <h4>Saved conversations</h4>
            <ConversationChoice {...props} />
          </div>
          <div>
            <h4>Owner API funding</h4>
            <ApiFundingChoice {...props} />
          </div>
          <div>
            <h4>Sophia allocation</h4>
            <p>A funded project allocation isn’t reported in Resources.</p>
          </div>
        </div>
      </section>
      <section aria-labelledby={`${id}-coding`}>
        <h3 id={`${id}-coding`}>Repository coding</h3>
        <p>
          For an approved Build, the owner uses their own signed-in Codex checkout. Subscription sign-in and remaining
          usage are unverified here.
        </p>
        {go && (
          <button type="button" className="text-button" onClick={() => go({ view: 'studio', brief: true })}>
            Open project Brief
          </button>
        )}
      </section>
    </div>
  )
}
