// What the room is drawn on before it is shown (docs/plans/project-map.md): every dot of the screen is asked for its colour
// in several places and shows what they come to, so an edge is a line and not a stair. The canvas's own way of doing that
// asks in four, which on a large pale piece still shows.

/** In how many places, and from how many dots on, or while a move has to be quick, fewer. */
const PLACES = { most: 8, fewer: 4, dots: 6_200_000 }

export interface Target {
  size: (w: number, h: number, fine: boolean) => void
  /** Everything from here on is drawn on it. */
  open: () => void
  /** And is seen; or, the first time, it turns out that it can't be. */
  show: () => boolean
}

/** Null where the card can't: the canvas is drawn on as it is. */
export function targetOn(gl: WebGL2RenderingContext): Target | null {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the specification says it is a list of numbers
  const able = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null
  const most = able?.[0] ?? 0
  const [frame, colour, depth] = [gl.createFramebuffer(), gl.createRenderbuffer(), gl.createRenderbuffer()]
  if (most < PLACES.fewer) return null
  const is = { w: 0, h: 0, places: 0, seen: false }
  const make = (w: number, h: number, places: number) => {
    Object.assign(is, { w, h, places })
    for (const [buffer, format] of [
      [colour, gl.RGBA8],
      [depth, gl.DEPTH_COMPONENT24],
    ] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, places, format, w, h)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  }
  return {
    size: (w, h, fine) => {
      const places = Math.min(most, fine && w * h <= PLACES.dots ? PLACES.most : PLACES.fewer)
      if (is.w !== w || is.h !== h || is.places !== places) make(w, h, places)
    },
    open: () => gl.bindFramebuffer(gl.FRAMEBUFFER, frame),
    show: () => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, is.w, is.h, 0, 0, is.w, is.h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      // Asked once: the answer waits for all that was drawn.
      if (!is.seen) is.seen = gl.getError() === gl.NO_ERROR
      return is.seen
    },
  }
}
