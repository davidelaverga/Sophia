// «Show it to the team», «put this on the project's board»: what is open goes to the room of the project (live-room.ts). Known by the words. Pure.
const DOES = String.raw`(?:show|take|put|bring|share|move|add|send|open|let[’']?s show|muestra|muéstra(?:lo|la)|enseña|enséña(?:lo|la)|lleva|lléva(?:lo|la)|pon|pon(?:lo|la)|comparte|compárte(?:lo|la))`
const THERE = String.raw`(?:(?:in|to|into|on|onto|with|at|a|al|en|con)\s+(?:the|our|my|el|la|mi|nuestro|nuestra)?\s*(?:project(?:[’']s)?(?: (?:room|board))?|room|team|others|proyecto|sala|equipo|demás)|(?:in|to|with) everyone)`
const SAID = new RegExp(`\\b${DOES}\\b.{0,40}\\b${THERE}\\b|\\bshow (?:the team|everyone|the others)\\b`, 'iu')
const NOT = /\b(?:don[’']?t|do not|never|not yet|no lo|no la)\b|\b(?:how|why|when|what|who|could we ever)\b.*\?/iu
export const isRoomSaid = (latest: string): boolean => SAID.test(latest) && !NOT.test(latest)
