// Draws figures (shaders.ts), all with one context, each copied to where it is shown: a page holds few of them. How long the
// first ones take says how finely the rest are drawn, so a slow card has plainer figures and not a slow page.
import type { Pose } from './alive.ts'
import { tellFigures } from './kept.ts'
import { GLASSES, HAIR_COLOURS, HAIRS, headColours, SKINS, TOP_COLOURS, TOPS, type Look } from './look.ts'
import { FRAGMENT, VERTEX } from './shaders.ts'

export interface Studio {
  draw: (to: HTMLCanvasElement, look: Look, pose: Pose) => void
  /** It takes this card too long to have them move all the time. */
  slow: () => boolean
}

type Gl = WebGL2RenderingContext

/** What a hood, a blazer or glasses have besides the person's own colour. */
/** What was drawn is kept, and shown again when someone looks the same: who speaks goes through a few faces, over and
 * over, and one more of them costs nothing. As many as this, the last ones, and as large as so many dots in all, which is some 40 MB: on a sharp screen
 * two hundred of them were three times that. And in how many steps a face changes. */
const KEPT = 200
const KEPT_DOTS = 10_500_000
/** Larger than this, across, it is one's own while it is made: it is drawn each time, for so many of those would be the page's. */
const KEEPS = 420
const STEPS = {
  yaw: 18,
  pitch: 22,
  roll: 60,
  body: 14,
  blink: 3,
  mouth: 5,
  voice: 4,
  brow: 90,
  smile: 8,
  upL: 9,
  outL: 7,
  inL: 7,
  upR: 9,
  outR: 7,
  inR: 7,
}
const PARTS = Object.keys(STEPS) as (keyof typeof STEPS)[] // oxlint-disable-line typescript/no-unsafe-type-assertion
const stepped = (pose: Pose): Pose => {
  const next = { ...pose }
  for (const part of PARTS) next[part] = Math.round(pose[part] * STEPS[part]) / STEPS[part]
  return next
}
const nameOf = (look: Look, pose: Pose, size: number) =>
  `${String(size)} ${Object.values(look).join(' ')} ${Object.values(pose)
    .map((n: number) => n.toFixed(3))
    .join(' ')}`

/** The last ones drawn, by what they are of. */
function keeping() {
  const all = new Map<string, HTMLCanvasElement>()
  let dots = 0
  /** The oldest one goes, and its canvas is another's. */
  const lets = (): HTMLCanvasElement | null => {
    const [oldest] = all
    if (!oldest) return null
    all.delete(oldest[0])
    dots -= oldest[1].width ** 2
    return oldest[1]
  }
  return {
    get: (name: string) => {
      const was = all.get(name)
      // Shown again, it is among the last.
      if (was && all.delete(name)) all.set(name, was)
      return was
    },
    /** A canvas to keep it on: the oldest one's, once there are enough. */
    room: (name: string, size: number) => {
      const isFull = () => all.size > 0 && (all.size >= KEPT || dots + size ** 2 > KEPT_DOTS)
      let free: HTMLCanvasElement | null = null
      while (isFull()) free = lets()
      const on = free ?? document.createElement('canvas')
      if (on.width !== size || on.height !== size) Object.assign(on, { width: size, height: size })
      all.set(name, on)
      dots += size ** 2
      return on
    },
  }
}

/** How much everyone smiles. */
const SMILES = 0.7
const PLAIN = { accent: '#f6f1e8', frame: '#3a2f3f' }
const colour = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

/** The first are timed, and one now and then after them; at more than this for one as large as at the table, in milliseconds,
 * they are drawn plainly and sit still. By the quickest of the last few: a card that rested is slow only until it wakes. */
const TIMED = { first: 4, each: 40, last: 4 }
const SLOW = 4.5
const SEAT = 208 * 208

/** Between one look at whether it is ready and the next, in milliseconds. */
const LOOKS = 60

/** The first time on a computer this takes seconds: they are the card's, and the page goes on meanwhile. */
function compiling(gl: Gl): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  return program
}

async function compiled(gl: Gl, program: WebGLProgram): Promise<boolean> {
  const aside = gl.getExtension('KHR_parallel_shader_compile')
  if (aside)
    while (!gl.isContextLost() && !gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR))
      await new Promise((next) => setTimeout(next, LOOKS))
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return true
  console.warn('Figures can’t be drawn here: people keep their light.', gl.getProgramInfoLog(program))
  return false
}

/** What says one of them, by the names shaders.ts gives. */
function tellFigure(gl: Gl, at: (name: string) => WebGLUniformLocation | null, look: Look, pose: Pose) {
  const three = (name: string, hex: string | undefined) => gl.uniform3fv(at(name), colour(hex ?? PLAIN.frame))
  three('uSkin', SKINS[look.skin])
  three('uHairC', headColours(look.hair)[look.hairColour])
  // Under a scarf nobody can tell: dark, as most are.
  three('uBrow', look.hair === 'scarf' ? HAIR_COLOURS[0] : HAIR_COLOURS[look.hairColour])
  three('uTop', TOP_COLOURS[look.colour])
  three('uAcc', PLAIN.accent)
  three('uGlassC', PLAIN.frame)
  gl.uniform1i(at('uHair'), HAIRS.indexOf(look.hair))
  gl.uniform1i(at('uCloth'), TOPS.indexOf(look.top))
  gl.uniform1i(at('uGlasses'), GLASSES.indexOf(look.glasses))
  gl.uniform1i(at('uBeard'), look.beard ? 1 : 0)
  gl.uniform4f(at('uHead'), pose.yaw, pose.pitch, pose.roll, 0)
  gl.uniform4f(at('uFace'), pose.blink, pose.mouth, pose.brow, SMILES + pose.smile)
  gl.uniform3f(at('uBody'), 0, 1, pose.voice)
  gl.uniform3f(at('uArmL'), pose.upL, pose.outL, pose.inL)
  gl.uniform3f(at('uArmR'), pose.upR, pose.outR, pose.inR)
  gl.uniform2f(at('uRound'), Math.cos(pose.body), Math.sin(pose.body))
}

function show(from: HTMLCanvasElement, to: HTMLCanvasElement) {
  const on = to.getContext('2d')
  on?.clearRect(0, 0, to.width, to.height)
  on?.drawImage(from, 0, 0)
}

async function open(): Promise<Studio | null> {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' })
  const program = gl && compiling(gl)
  if (!gl || !program || !(await compiled(gl, program))) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const places = new Map<string, WebGLUniformLocation | null>()
  const at = (name: string) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name))
    return places.get(name) ?? null
  }
  let took: number[] = []
  let [slow, drawn] = [false, 0]
  /** The first of all compiles: it says nothing of the rest. */
  const time = (began: number) => {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    if (drawn === 1) return
    took = [...took, ((performance.now() - began) * SEAT) / Math.max(SEAT, canvas.width * canvas.height)].slice(
      -TIMED.last,
    )
    slow = took.length >= TIMED.first - 1 && Math.min(...took) > SLOW
  }
  const kept = keeping()
  return {
    slow: () => slow,
    draw: (to, look, exact) => {
      const { width, height } = to
      if (width === 0) return
      const pose = stepped(exact)
      const name = nameOf(look, pose, width)
      const was = kept.get(name)
      if (was) {
        show(was, to)
        return
      }
      if (gl.isContextLost()) return
      const began = performance.now()
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
      gl.viewport(0, 0, width, height)
      gl.uniform2f(at('uRes'), width, height)
      gl.uniform1i(at('uAA'), slow ? 1 : 2)
      tellFigure(gl, at, look, pose)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      drawn += 1
      if (drawn <= TIMED.first || drawn % TIMED.each === 0) time(began)
      if (width <= KEEPS) show(canvas, kept.room(name, width))
      show(canvas, to)
    },
  }
}

let one: Studio | null | 'coming' | undefined

async function begin() {
  one = 'coming'
  one = await open()
  tellFigures()
}

/** The page's one; null while it gets ready, which `useFigures` tells the end of, and where figures can't be drawn: people
 * keep their light. */
export function figureStudio(): Studio | null {
  if (one === undefined) void begin()
  return one === 'coming' || one === undefined ? null : one
}
export const figuresComing = (): boolean => one === 'coming'
