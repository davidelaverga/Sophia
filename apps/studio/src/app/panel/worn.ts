// A panel grows out of what was pressed only where the pilot's look is on the page (next/room-look/wear.ts): its sheet of styles is
// there then, and with the pilot off a sheet is what it was.
export const grows = (): boolean => document.documentElement.dataset['nextRoom'] !== undefined
