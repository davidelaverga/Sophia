/** Whether some text answers a search: every word typed is in it, in any order, whatever its case. */
export function answers(query: string, ...texts: readonly (string | null | undefined)[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const said = texts.join(' ').toLowerCase()
  return words.every((w) => said.includes(w))
}
