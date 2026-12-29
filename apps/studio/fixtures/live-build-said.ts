// «Build it», said with a painted design before them: it is that one, and it is built (live-board.ts). Known by the words, for whoever says no more than that means
// what is there; which of several it is, and all that is to be different, is understood by the board itself. Pure.
const FIRST = String.raw`(?:(?:ok(?:ay)?|yes|yeah|yep|sure|great|perfect|nice|lovely|good|please|then|now|so|let[’']?s|just|and|can you|could you|sí|vale|perfecto|genial|vamos a)[, .!]+)*`
const BUILD = String.raw`(?:build|make|create|code|develop|do|go ahead|go for it|construye(?:lo|la)?|constrúye(?:lo|la)|haz(?:lo|la)|créa(?:lo|la)|adelante|hazme)`
const IT = String.raw`(?:it|this|that|this one|that one|the page|the app|the prototype|a prototype(?: (?:of|from) (?:it|this|that))?|esto|eso|este|la página|el prototipo)?`
const LAST = String.raw`(?:\s*(?:now|then|please|for me|with it|ya|ahora|por favor))*`
const BUILDS = new RegExp(`^\\W*${FIRST}${BUILD}\\s*${IT}${LAST}\\W*$`, 'iu')
export const isBuildSaid = (latest: string): boolean => BUILDS.test(latest)

/** Which of the painted ones is meant where nobody says it: the one they took, or the only one there is. */
export function buildsFrom(p: {
  state: string
  picked: number | null
  directions: readonly { picture64: string | null }[]
}): number | null {
  if (p.state !== 'pick') return null
  if (p.picked !== null) return p.picked
  return p.directions.length === 1 && p.directions[0]?.picture64 ? 0 : null
}
