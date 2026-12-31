// Small builders the fixture specs share, so each fixture reads as the card it is. Fixtures are built by code and every
// call returns a fresh spec, so a test can change one thing without touching another.
import type { ActionName } from '../actions.ts'
import type { SurfaceElement } from '../validate.ts'

export type Parts = { text: string; strong?: true }[]

export const words = (text: string, strong?: string): Parts =>
  strong === undefined ? [{ text }] : [{ text: `${text} ` }, { text: strong, strong: true }]

export function element(
  type: string,
  props: Record<string, unknown>,
  extra: Omit<SurfaceElement, 'type' | 'props'> = {},
): SurfaceElement {
  return { type, props, children: [], ...extra }
}

/** An event bound to one named action, with nothing else. */
export const on = (event: string, action: ActionName): Record<string, { action: ActionName }> => ({
  [event]: { action },
})

export const bound = (path: string) => ({ $bindState: path })

export const privateScope = { kind: 'private' } as const
export const finchScope = { kind: 'project', title: 'Finch', sharedWith: 3 } as const
