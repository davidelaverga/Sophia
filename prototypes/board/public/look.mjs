// Luis's look as values: the colours, the type and the shapes of the app as it looks today.
const { PLAIN } = await import(typeof document === 'undefined' ? '../kit.mjs' : '/kit.mjs')
export const LOOK = {
  ...PLAIN, theme: 'light', feel: 'calm, soft and clear, with friendly rendered things.',
  colours: { ground: '#eeeff3', surface: '#ffffff', shell: '#f6f6f8', ink: '#17171c', soft: '#5f5f69', line: '#e2e2e8', accent: '#5b45c9', main: '#17171c', second: '#f0b98a', good: '#2c7a52', warn: '#9a5b12', bad: '#a3274f' },
  type: { ...PLAIN.type, head: 'Geist', text: 'Geist', headWeight: 600, headTracking: -0.02, headCase: 'as written', headItalic: false, textWeight: 400, size: 'regular', note: 'one clear sans serif, headings half bold and close, small grey lines' },
  shape: { ...PLAIN.shape, control: 14, panel: 24, line: 1, note: 'large round corners, pills and white cards' },
  buttons: 'solid', panels: 'shadow', fields: 'filled', density: 'regular',
  detail: 'Sophia’s violet glass orb at the corner of the card that matters most', avoid: ['heavy lines', 'capitals', 'dark pages without a reason'],
}
