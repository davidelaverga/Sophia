// The way to another section, by the bar's own link to it: what offers it offers what the bar does, and goes as that goes.
import type { Order } from '../../../app/map.ts'

export const linkTo = (order: Order) =>
  document.querySelector<HTMLAnchorElement>(`.view-nav a[data-thumb="${order}"]:not([aria-current])`)
