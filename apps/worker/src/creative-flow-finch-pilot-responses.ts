import { roundResponsesMicros } from './creative-flow-responses-pricing.ts'

/** Request identity and Standard short-context price reference. This does not select or authorize a route. */
export const finchPilotResponses = Object.freeze({
  model: 'gpt-6.2-sol',
  reasoningEffort: 'medium',
  serviceTier: 'default',
  price: Object.freeze({
    inputMicrosPerMillion: 2_000_000,
    cachedMicrosPerMillion: 100_000,
    cacheWriteMicrosPerMillion: 2_500_000,
    outputMicrosPerMillion: 10_000_000,
  }),
} as const)

/** Reserve the entire approved input side at its highest tariff. Inputs are validated by the caller. */
export function maxFinchPilotResponsesMicros(inputBound: number, outputBound: number): number {
  const { price } = finchPilotResponses
  return roundResponsesMicros(
    BigInt(inputBound) *
      BigInt(Math.max(price.inputMicrosPerMillion, price.cachedMicrosPerMillion, price.cacheWriteMicrosPerMillion)) +
      BigInt(outputBound) * BigInt(price.outputMicrosPerMillion),
  )
}
