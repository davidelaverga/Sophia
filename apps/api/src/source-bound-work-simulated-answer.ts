// A bounded, local extractive fixture provider. Only a selected workflow clause can support a reply.
const assignFirst =
  /^(?:which|what) (?:workflow|direction)(?: ([a-z]\d{0,3}))? (?:lets|allows) (?:the )?shore(?: analyst)? (?:to )?assign(?: a follow-up)? first$/
const whoActsFirst =
  /^who (?:(?:can|may|gets to) (?:act|assign(?: a follow-up)?)|acts|assigns(?: a follow-up)?) first(?: in (?:(?:direction|workflow) ([a-z]\d{0,3})|(?:this|the selected) (?:direction|workflow)))?$/
const directionLabel = /^(?:direction|workflow) ([a-z]\d{0,3}):\s+/i
const assignmentBeforeVesselContext =
  /^(the [a-z]+ (?:analyst|team member) (?:can|may) assign (?:a follow-up|an action) immediately\. (?:the )?vessel (?:context|response) can be added afterwards)(?:[.!?]|$)/i

function questionLine(question: string): string {
  return question.toLowerCase().trim().replace(/\?$/, '').trimEnd()
}

export function answerSelectedWorkflow(question: string, passage: string): string | null {
  const line = questionLine(question)
  const shoreOrder = assignFirst.exec(line)
  const intent = shoreOrder ?? whoActsFirst.exec(line)
  if (!intent) return null

  // A direction name is evidence only when the label is inside the same selected range.
  const [prefix = '', selectedDirection] = directionLabel.exec(passage) ?? []
  const requestedDirection = intent[1]
  if (requestedDirection && requestedDirection !== selectedDirection?.toLowerCase()) return null

  const support = assignmentBeforeVesselContext.exec(passage.slice(prefix.length))?.[1]
  if (!support || (shoreOrder && !/^the shore analyst /i.test(support))) return null
  return `The selected Knowledge passage says “${prefix}${support}.”`
}

function asksReportFlow(line: string): boolean {
  return (
    /^(?:how (?:does|did|is|was)|explain how)\b/.test(line) &&
    /\b(?:request|submit|send)\w*\b/.test(line) &&
    /\brender\w*\b/.test(line) &&
    /\breport\b/.test(line)
  )
}

export function isSyntheticReportQuestion(question: string, passage: string): boolean {
  const line = questionLine(question)
  if (!/\bstudio request\b.*\brendered report\b/i.test(passage) || /\b(?:who|said|wrote|why|attribution)\b/.test(line))
    return false
  return (
    asksReportFlow(line) ||
    (/^(?:which|what) commit\b/.test(line) && /\b(?:report|rendering)\b/.test(line)) ||
    (/^how long (?:does|did|will)\b/.test(line) && /\b(?:version|report|rendering)\b/.test(line))
  )
}
