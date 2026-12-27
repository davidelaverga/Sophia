// The little WebGL the model needs, kept apart from what it draws (docs/plans/project-map.md): a program with its
// uniforms by name, and a shape drawn once for each of many. Outside React.

export interface Program {
  use: () => void
  at: (name: string) => WebGLUniformLocation | null
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('WebGL could not create a shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
  return shader
}

export function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const made = gl.createProgram()
  gl.attachShader(made, compile(gl, gl.VERTEX_SHADER, vertex))
  gl.attachShader(made, compile(gl, gl.FRAGMENT_SHADER, fragment))
  gl.linkProgram(made)
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) ?? 'link')
  const known = new Map<string, WebGLUniformLocation | null>()
  return {
    use: () => gl.useProgram(made),
    at: (name) => {
      const there = known.get(name)
      if (there !== undefined) return there
      const found = gl.getUniformLocation(made, name)
      known.set(name, found)
      return found
    },
  }
}

interface Shape {
  points: Float32Array
  /** How many numbers each of its attributes takes. */
  sizes: readonly number[]
  order?: Uint16Array
  strip?: boolean
}

/** A shape, and what each of its copies is given: vectors of four. */
export function copies(gl: WebGL2RenderingContext, shape: Shape, fours: number) {
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, shape.points, gl.STATIC_DRAW)
  const stride = shape.sizes.reduce((n, s) => n + s, 0)
  let from = 0
  shape.sizes.forEach((size, i) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, from * 4)
    from += size
  })
  const each = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, each)
  for (let i = 0; i < fours; i += 1) {
    const at = shape.sizes.length + i
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 4, gl.FLOAT, false, fours * 16, i * 16)
    gl.vertexAttribDivisor(at, 1)
  }
  if (shape.order) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.order, gl.STATIC_DRAW)
  }
  gl.bindVertexArray(null)
  const mode = shape.strip === false ? gl.TRIANGLES : gl.TRIANGLE_STRIP
  /** Draws one copy for every four times `fours` numbers given. */
  return (given: readonly number[]) => {
    const n = given.length / (fours * 4)
    if (n === 0) return
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, each)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(given), gl.DYNAMIC_DRAW)
    if (shape.order) gl.drawElementsInstanced(gl.TRIANGLES, shape.order.length, gl.UNSIGNED_SHORT, 0, n)
    else gl.drawArraysInstanced(mode, 0, shape.points.length / stride, n)
    gl.bindVertexArray(null)
  }
}

export type Copies = ReturnType<typeof copies>
