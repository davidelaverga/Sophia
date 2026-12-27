// A key's label, key by key (Keys.tsx). Pure.
const NAMES: Readonly<Record<string, string>> = {
  control: 'ctrl',
  meta: '⌘',
  escape: 'esc',
  ' ': 'space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
}
/** What a key is called on its cap, in small letters. */
export const nameOf = (key: string): string => NAMES[key.toLowerCase()] ?? key.toLowerCase()

/** «Ctrl+K», «⌘⇧K», «?». */
export const capsOf = (label: string): readonly string[] =>
  label.length > 1 && label.includes('+')
    ? label.split('+').filter(Boolean)
    : (label.match(/[⌘⇧⌥⌃]|[^⌘⇧⌥⌃]+/gu) ?? [label])
