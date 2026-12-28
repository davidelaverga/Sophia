// What a tip still has to say of a control that has words of its own (Tip.tsx). Pure.
const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[….:]+$/u, '')
    .replaceAll(/\s+/gu, ' ')
    .trim()

/** The control says it already, as a whole or with something besides (a count, how it is): «Brief» over «Brief» is only its key. */
export function isSaid(label: string, own: string): boolean {
  const [tip, is] = [plain(label), plain(own)]
  return tip !== '' && ` ${is} `.includes(` ${tip} `)
}
