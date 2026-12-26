// The outside of a room that is seen from over its front (rooming.ts): the wall's own thickness along where it is cut, its
// face, and its shade on the floor round it. The room itself (tools/room-set) has only what is seen from within. A ring of
// three bands, whose points say which edge of them they are; how high each is, is the shader's (hall-shader.ts).
type Gl = WebGL2RenderingContext

const ROUND = 120
/** From within to without: the cut's inner edge, its outer one, that again as the top of the face, its foot, and the same as
 * where the shade begins and ends. */
export const EDGES = 6

/** Which part of the way round each point is at, and which edge it is on. */
export function ring(): Float32Array<ArrayBuffer> {
  const points: number[] = []
  for (let band = 0; band < EDGES; band += 2)
    for (let i = 0; i < ROUND; i += 1) {
      const [a, b] = [i / ROUND, (i + 1) / ROUND]
      points.push(a, band, b, band, b, band + 1, a, band, b, band + 1, a, band + 1)
    }
  return new Float32Array(points)
}

/** Its wall, or its shade: one shade lies over another, so they are drawn first and hide nothing. */
export function shellOn(gl: Gl): (part: 'shade' | 'wall') => void {
  const shape = gl.createVertexArray()
  const points = ring()
  gl.bindVertexArray(shape)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)
  const band = ROUND * 6
  return (part) => {
    gl.bindVertexArray(shape)
    gl.depthMask(part === 'wall')
    gl.drawArrays(gl.TRIANGLES, part === 'wall' ? 0 : band * 2, part === 'wall' ? band * 2 : band)
    gl.depthMask(true)
    gl.bindVertexArray(null)
  }
}
