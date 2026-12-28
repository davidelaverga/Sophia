// «Delete it», «throw the list away», «borra la nota»: said of a whole thing that lies on the table (live-away.ts). It is known here, without a model, for it
// is short and plain and can be taken back; whatever is said of a part of something is none of it. Pure.

const PLEASE = String.raw`(?:(?:please|can you|could you|just|now|por favor|per favore|puedes)[, ]+)*`
const VERB = String.raw`(?:delete|remove|throw(?: away| out)?|get rid of|discard|trash|erase|bin|borra|elimina|bórra(?=l)|elimína(?=l)|cancella|butta(?: via)?)`
const REST = String.raw`(?:\s+away|\s+out|\s+please|[,.! ]|por favor)*`
const IT = String.raw`(?:it|this|that|this one|that one|lo|la|esto|eso|este|esta)`
const THE = String.raw`(?:the|this|that|my|el|la|esta|este|mi|il|lo)`
const WHOLE = new RegExp(`^\\W*${PLEASE}${VERB}\\s*(?:(${IT})|${THE}\\s+([\\p{L}\\p{N}’' ]+?))${REST}$`, 'iu')

/** What each kind is called by who speaks of it. */
const KINDS: Readonly<Record<string, readonly string[]>> = {
  letter: ['letter', 'note', 'card', 'text', 'message', 'email', 'carta', 'nota', 'tarjeta', 'texto', 'mensaje'],
  list: ['list', 'lista'],
  picture: ['picture', 'painting', 'drawing', 'image', 'imagen', 'cuadro', 'dibujo'],
  photos: ['photos', 'photo', 'pictures', 'fotos', 'foto'],
  weather: ['weather', 'forecast', 'tiempo', 'pronóstico'],
  options: ['options', 'places', 'comparison', 'opciones', 'comparación'],
  route: ['route', 'way', 'map', 'ruta', 'mapa'],
  trip: ['trip', 'viaje'],
  plan: ['plan'],
  week: ['week', 'calendar', 'semana', 'calendario'],
  pages: ['pages', 'páginas'],
  board: [
    'report',
    'prototype',
    'app',
    'design',
    'designs',
    'explanation',
    'lesson',
    'package',
    'informe',
    'prototipo',
    'diseño',
    'explicación',
    'lección',
    'paquete',
  ],
}
export interface Lies {
  id: string
  name: string
}
const plain = (text: string): string => text.toLowerCase().trim()
const kindOf = (id: string): string => id.replace(/-.*$/u, '')
/** Which of what lies there they want gone; null where they want something else, or it isn’t plain which. */
export function awayOf(latest: string, all: readonly Lies[], open: string | null): string | null {
  const [, it, named = ''] = WHOLE.exec(latest) ?? []
  if (it) return all.some(({ id }) => id === open) ? open : null
  const what = plain(named)
  if (what === '') return null
  const its = all.filter(({ id, name }) => plain(name) === what || KINDS[kindOf(id)]?.includes(what) === true)
  // Of two of them, the one that is open is meant.
  return its.find(({ id }) => id === open)?.id ?? (its.length === 1 ? (its[0]?.id ?? null) : null)
}
