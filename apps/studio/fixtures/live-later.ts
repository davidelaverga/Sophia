// What was asked for while she is at something else: nothing she is at is dropped for it, and it is done in turn as soon as that is.
let waiting: (() => void)[] = []
let looks = 0
let isFree: () => boolean = () => true
export const freeBy = (is: () => boolean): void => {
  isFree = is
}
export const isAwaited = (): boolean => waiting.length > 0
export function forgets(): void {
  waiting = []
}
const EACH = 150
export function later(run: () => void): void {
  waiting.push(run)
  if (looks !== 0) return
  looks = window.setInterval(() => {
    if (waiting.length > 0 && !isFree()) return
    const [first, ...others] = waiting
    waiting = others
    if (others.length === 0) {
      window.clearInterval(looks)
      looks = 0
    }
    first?.()
  }, EACH)
}
