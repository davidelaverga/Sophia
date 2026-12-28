// «Explain with a drawing how a doorbell works»: they said how they want it told, and a sentence is no answer to that. It is known here by the words, so that it
// never depends on how sure a model is that they meant it (live-self.ts). So it is with «My week: …», told all at once: it belongs on the table. Pure.
const EXPLAINS = String.raw`(?:explain|show me how|teach me|tell me how|how (?:do|does)|explica(?:me)?|explícame|enséñame|cómo funciona|spiegami|come funziona)`
const DRAWN = String.raw`(?:drawing|drawings|diagram|diagrams|figure|figures|sketch|animation|picture|pictures|dibujo|dibujos|diagrama|esquema|figura|disegno|disegni)`
const EITHER = new RegExp(
  `\\b${EXPLAINS}\\b.*\\b(?:with|using|in|as|con|en|usando)\\b.{0,20}\\b${DRAWN}\\b|\\bdraw (?:me )?(?:how|a diagram)\\b|\\bdib[uú]ja(?:me)? c[oó]mo\\b`,
  'iu',
)
export const isDrawnAsked = (latest: string): boolean => EITHER.test(latest)
const WEEK =
  /^\W*(?:(?:this|here) is |here[’']s |esta es |aquí va )?(?:my|our|this|next|mi|nuestra|la próxima) (?:week|semana)(?: is| looks like this| es)?\s*:\s*\S/iu
export const isWeekTold = (latest: string): boolean => WEEK.test(latest)
