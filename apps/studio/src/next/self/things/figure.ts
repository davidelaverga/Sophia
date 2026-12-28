// What lives on something she made (docs/plans/one-table.md): a drawing that moves, a model one turns, what she built and one uses. It is drawn by
// whoever made it, here or in a page of its own; the thing it is on only says where it is seen and what can be done with it.
export interface Figure {
  readonly el: HTMLElement
  /** Drawn at every frame, while it is seen. */
  draw?: (dt: number) => void
}
/** Something read off it, by its name: «Big gear», «1 turn». */
export interface Reading {
  name: string
  is: string
}
