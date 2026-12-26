export interface ResponsesPrice {
  readonly inputMicrosPerMillion: number
  readonly cachedMicrosPerMillion: number
  readonly cacheWriteMicrosPerMillion: number
  readonly outputMicrosPerMillion: number
}

const million = 1_000_000n

export function roundResponsesMicros(numerator: bigint): number {
  return Number((numerator + million - 1n) / million)
}

/** The caller has already validated the four counters and their relationship to the approved usage envelope. */
export function priceResponsesUsage(
  price: ResponsesPrice,
  inputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  outputTokens: number,
): number {
  const ordinaryInput = inputTokens - cacheReadTokens - cacheWriteTokens
  return roundResponsesMicros(
    BigInt(ordinaryInput) * BigInt(price.inputMicrosPerMillion) +
      BigInt(cacheReadTokens) * BigInt(price.cachedMicrosPerMillion) +
      BigInt(cacheWriteTokens) * BigInt(price.cacheWriteMicrosPerMillion) +
      BigInt(outputTokens) * BigInt(price.outputMicrosPerMillion),
  )
}
