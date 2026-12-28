// Whether they write in English (live-self.ts): what she says of her own is written in English here, and is said in their language where that is another.
// Told by the small words that every sentence has, and only by those that belong to one side. Pure.

const all = (words: string): ReadonlySet<string> => new Set(words.split(' '))
const ENGLISH = all(
  'the an is are was were i you your my we our they them it its this that these what which who how when where why can could would should will shall please make find show give tell write help want need have has do does did and or but of to for from with about at by on not no yes hi hello thanks',
)
const OTHERS = all(
  [
    'el los las una unos unas del al y que qué por para con mi mis tu su sus hazme haz búscame busca buscar quiero quisiera necesito dame dime cuál cómo dónde cuándo está hay hoy mañana esta este eso pero más gracias hola quita pon añade escribe muéstrame enséñame va',
    'il lo gli della dello delle dei che per con mio mia fammi cerca cercami voglio vorrei dammi dimmi quale come dove quando è c’è oggi domani questa questo ma più grazie ciao togli metti aggiungi scrivi mostrami',
    'les des du et pour avec je tu nous vous mon ma mes fais cherche veux voudrais donne dis quel quelle comment où quand est aujourd’hui demain cette mais plus merci bonjour ajoute enlève écris montre moi',
    'der das und ein eine einen mir für mit wie wo wann ich du wir mein meine such suche mach zeig gib sag welche ist heute morgen aber mehr danke hallo schreib bitte nicht',
    'os uma uns umas do da dos das com meu minha faça procure quero queria preciso diga qual onde quando está há hoje amanhã esta mas mais obrigado obrigada olá escreva mostre',
    'het een en van voor met ik jij wij mijn maak zoek wil geef zeg welke hoe waar wanneer vandaag maar meer dank hoi schrijf laat',
  ].join(' '),
)
const SIGNS = /[¿¡ñáéíóúàèìòùâêîôûäöüßçãõ]/iu
export function isEnglish(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}’']+/gu) ?? []
  const many = (of: ReadonlySet<string>, but: ReadonlySet<string>) =>
    words.filter((word) => of.has(word) && !but.has(word)).length
  const [here, there] = [many(ENGLISH, OTHERS), many(OTHERS, ENGLISH)]
  // Of a word or two nothing is known but its signs: what is known of her is English.
  return here === there ? !SIGNS.test(text) || here > 0 : here > there
}
