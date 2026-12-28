// An address in what somebody wrote, in the evening at the table (table-link.ts). Pure.
const LINK = /\bhttps?:\/\/\S+|\b(?:[\w-]+\.)+(?:com|org|net|io|dev|example)(?:\/\S*)?(?=\s|$|[,.;!?])/iu
export const linkIn = (text: string): string | null => LINK.exec(text)?.[0] ?? null
/** As one reads it. */
export const nameOf = (link: string): string => link.replace(/^https?:\/\//iu, '').replace(/[/.,]+$/u, '')
