// «Make a list for the garden», with another list on the table already: that is one of its own, and nothing of the first is touched (live-list.ts). «Add seeds»,
// «make the list shorter» or «make it a list» are of the one that is there. So it is with «paint me a cat», after a boat. Pure.
const ASKED = String.raw`(?:(?:please|can you|could you|now|also|and|then|ok|por favor|ahora|también|y)[, ]+)*`
const MAKES = String.raw`(?:make|write|create|start|begin|draw up|give me|prepare|do|i need|i want|i[’']d like|haz(?:me)?|crea(?:me)?|escribe(?:me)?|prepara(?:me)?|necesito|quiero)`
const ONE = String.raw`(?:me |us )?(?:a|an|another|one more|a second|a new|una|otra|una nueva|un)\b`
const NEW = new RegExp(
  `^\\W*${ASKED}${MAKES} (?!it\\b|this\\b|that\\b|them\\b)${ONE}.{0,40}?\\b(?:check)?list(?:a|as|s)?\\b`,
  'iu',
)
const OTHER =
  /\b(?:another|a new|a separate|a second|a different) (?:\w+ ){0,3}(?:check)?list\b|\b(?:otra|una nueva) lista\b/iu
export const isNewList = (latest: string): boolean => NEW.test(latest) || OTHER.test(latest)
const PAINTS = String.raw`(?:paint|draw|sketch|make|create|p[ií]nta(?:me)?|dib[uú]ja(?:me)?)`
const PAINTED = new RegExp(
  `^\\W*${ASKED}${PAINTS} (?:me |us )?(?:a|an|another|a new|una|un|otra|otro)\\b(?! (?:one|bit|little|different)\\b)`,
  'iu',
)
export const isNewPicture = (latest: string): boolean => PAINTED.test(latest)
