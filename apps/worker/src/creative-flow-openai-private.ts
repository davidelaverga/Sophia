import type { PrivateAskSenderSession } from './creative-flow-ask-private.ts'
import { ASK_INPUT_LIMIT, ASK_MODEL, ASK_OUTPUT_LIMIT, ASK_ROUTE, sha256 } from './creative-flow-ask-responses.ts'
import type { PrivateResearchSession } from './creative-flow-research-private.ts'
import { researchWireLimit } from './creative-flow-research-metering.ts'
import { bindOpenAIResponses, openAIPromotionCutoff, openAIResponsesEndpoint } from './creative-flow-openai-http.ts'

function transportWindow(cutoff: string, timeoutMs: number, ...deadlines: string[]) {
  const limit = Date.parse(cutoff)
  const expiresAt = Math.min(limit, ...deadlines.map((deadline) => Date.parse(deadline)))
  const latestStart = expiresAt - timeoutMs
  if (
    !/(?:Z|[+-]\d{2}:\d{2})$/.test(cutoff) ||
    deadlines.some((deadline) => !/[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(deadline)) ||
    !(limit <= openAIPromotionCutoff) ||
    !(latestStart >= Date.now())
  ) {
    throw new Error('Private Responses lease unavailable')
  }
  return { expiresAt, latestStart, timeoutMs }
}

type AskLease = Pick<PrivateAskSenderSession['lease'], 'payer' | 'quote' | 'stop' | 'routeId' | 'model' | 'url'>

/** Supply as the transport of a named-vault PrivateAskSenderSession. */
export function createPrivateAskOpenAITransport(lease: AskLease, promotionalCutoff: string): typeof fetch {
  const {
    model,
    routeId,
    url,
    stop,
    quote: { expiresAt, requestSha256 },
    payer,
  } = lease
  if (model !== ASK_MODEL || routeId !== ASK_ROUTE || url !== openAIResponsesEndpoint)
    throw new Error('Private Responses Ask route unavailable')
  if (!/^[a-f0-9]{64}$/.test(requestSha256)) throw new Error('Private Responses Ask quote unavailable')
  return bindOpenAIResponses({
    providerOrg: payer.providerOrg,
    providerProject: payer.providerProject,
    model,
    stop,
    maxOutputTokens: ASK_OUTPUT_LIMIT,
    maxRequestBytes: ASK_INPUT_LIMIT,
    maxResponseBytes: 64 * 1024,
    ...transportWindow(promotionalCutoff, 15_000, expiresAt),
    matchesBody: (body) => sha256(body) === requestSha256,
  })
}

/** Pin the lease once. The private sender allocates a one-shot transport inside each committed turn. */
export function preparePrivateResearchOpenAITransport(
  lease: PrivateResearchSession['lease'],
  promotionalCutoff: string,
): () => typeof fetch {
  const { stop, policy } = lease
  const binding = {
    providerOrg: policy.providerOrg,
    providerProject: policy.providerProject,
    model: policy.model,
    stop,
    maxOutputTokens: policy.maxOutputTokens,
    maxRequestBytes: policy.maxInputBytes,
    maxResponseBytes: researchWireLimit,
    ...transportWindow(promotionalCutoff, policy.timeoutMs, lease.expiresAt, policy.approval.expiresAt),
  }
  return () => bindOpenAIResponses(binding)
}
