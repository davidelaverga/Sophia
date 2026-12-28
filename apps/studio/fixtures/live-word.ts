// What she says she will do is done, or taken back: a voice sometimes promises to look into something by itself, and then nobody does it. Here it is
// heard that she did; what it was is made out by the server (live/word.mjs). Pure.

const WILL = String.raw`\b(?:i['’]ll|i will|i['’]m going to|let me|i['’]m (?:just |now |still |already )*(?=\w+ing\b))\s*`
const SOON = String.raw`(?:(?:just|now|also|quickly|still|already|first|then|go ahead and|have to|try to|trying to)\s+)*`
const DOES = String.raw`(?:check|look|find|search|see (?:if|what|whether|when|how|which)|pull|get|bring|add|put|update|change|switch|swap|move|remove|take (?:it|that|them|the)\b.*\bout|plan|use|include|set|open|show|compare|read|work(?:ing)? (?:it |that )?out|figur(?:e|ing)|calculat(?:e|ing)|pin|confirm|double-check|verify|go through|dig)`
const PROMISE = new RegExp(`${WILL}${SOON}${DOES}(?:ing|ting|ning)?\\b`, 'iu')
/** What she will do with herself, or once they have said something, is no work. */
const NO_WORK =
  /\b(?:get (?:it|that|you)\b(?! (?:ready|done|up))|let you|look forward|see what you|use that (?:name|tone)|once you|when you(?:['’]re| are)|if you)\b/iu

/** The last sentence of hers in which she says that she is doing something, or will; null where there is none. */
export function promiseIn(says: string): string | null {
  const all = says.match(/[^.?!…]+[.?!…]*/gu) ?? []
  // Asked, it is an offer.
  const its = all
    .map((one) => one.trim())
    .filter((one) => !one.endsWith('?') && PROMISE.test(one) && !NO_WORK.test(one))
  return its.at(-1) ?? null
}
