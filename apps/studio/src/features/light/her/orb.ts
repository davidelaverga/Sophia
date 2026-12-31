// Sophia's light, one in all of the app: a ball of glass with weather in it. What she is doing is seen in how that moves: it leans to
// who speaks, turns in on itself while she thinks, goes out with her voice, looks where the hand is, and stills when she can't go on. What
// she feels is seen in its colours (feels.ts), and comes over her from where it happens. Drawn once a frame, on one small canvas.
import { FELT, colorsOf, type Feeling, type Over, type Palette, type Rgb, type Runs } from './feels.ts'

const NAMES = ['amp', 'listen', 'think', 'speak', 'work', 'pale', 'night'] as const
export type Mood = Record<(typeof NAMES)[number], number>
const REST: Mood = { amp: 0, listen: 0, think: 0, speak: 0, work: 0, pale: 0, night: 0 }

/** How large its canvas is on the page, and how much of that is the ball. */
export const CANVAS = 320
export const BALL = 96
/** One color of four, each of three numbers, as the card takes them. */
const flat = (colors: Palette): number[] => colors.flat()
const mixed = (a: readonly number[], b: readonly number[], how: number) => a.map((x, i) => x + ((b[i] ?? x) - x) * how)

/** Herself, for whichever card: at a place in her own radii from her middle (her edge is at 1, and her glow ends at 1.62), and how many of those a dot is. As it is
 * given to be blended: its colours are of what it covers. */
export const HER = `uniform float h_t,h_spin,h_amp,h_listen,h_think,h_speak,h_work,h_pale,h_night,h_over;uniform vec2 h_look;
uniform vec3 h_was[4],h_is[4],h_from;
float hash(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return noise(p)*.68+noise(p*2.03+vec3(1.3,7.1,3.7))*.32;}
// What is deep in her, what she is, what is lit, and what runs through it: more of it while she is at work.
vec3 lit(vec3 dp,vec3 md,vec3 lt,vec3 rn,float a,float b,float v){
 vec3 c=mix(dp,md,smoothstep(.22,.62,a)); c=mix(c,lt,smoothstep(.40,.86,b)*.9); c=mix(c,rn,smoothstep(.30-.13*h_work,.86-.13*h_work,v)*(.78+.12*h_work));
 return mix(c,vec3(.985,.975,1.),smoothstep(.66,.98,b)*.42);}
// How far what she feels now has come over what she felt, there.
float come(vec2 p,float a){ float far=length(p-h_from.xy)*.5+(a-.5)*.34; far=h_from.z>0.?far:1.-far; return smoothstep(0.,1.,(h_over*1.75-far)/.62); }
// Round her: her glow, a ring that goes out with her voice, and one that comes in with who she listens to.
vec4 about(float r,float R,vec3 mid,vec3 runs){
 float o=max(r-R,0.); float glow=exp(-o*(6.2-2.6*h_amp))*(.15+.22*h_amp*(h_speak+.6*h_listen)+.10*h_night)*(1.-h_pale*.8);
 float k=fract(h_t*.62); float ring=exp(-pow((r-(R+k*.52))/.022,2.))*(1.-k)*h_speak*(.10+.42*h_amp);
 float ki=1.-k; ring+=exp(-pow((r-(R+ki*.52))/.02,2.))*(1.-ki)*h_listen*.55*h_amp;
 float ga=(glow+ring)*(1.-smoothstep(1.42,1.62,r)); return vec4(mix(mid,runs,.3+.3*h_listen)*ga,ga);
}
vec4 herself(vec2 p,float px){
 float r=length(p); if(r>1.62) return vec4(0.); vec2 d=p/max(r,1e-4);
 float wob=(noise(vec3(d*1.7,h_t*1.6))-.5)*(.05*h_amp*h_speak+.035*h_amp*h_listen)+.012*sin(h_t*1.3);
 float R=1.+.05*h_amp*h_speak+wob-.05*h_think; float q=r/R; 
 float inside=1.-smoothstep(1.-px,1.+px,q);
 // Off her there is none of her weather: most of what she is drawn on is that, and it is told by itself.
 if(inside<=0.){ float on=come(p,.5); return about(r,R,mix(h_was[1],h_is[1],on),mix(h_was[3],h_is[3],on)); }
 float z=sqrt(max(0.,1.-min(q,1.)*min(q,1.))); vec3 N=vec3(p/R,z);
 // The weather: it turns with her, and more at the heart while she thinks or works. Nothing of it is ever drawn round her (docs/plans/one-table.md).
 float tw=h_spin+(h_think*1.5+h_work*1.2)*(1.-q); float cs=cos(tw),sn=sin(tw); vec3 M=vec3(mat2(cs,-sn,sn,cs)*N.xy,N.z);
 vec3 w=M*1.25+vec3(0.,0.,h_t*.10)-N*h_speak*h_t*.1375;
 float a=fb(w*1.15+fb(w*.9+h_t*.05)*1.25); float b=fb(w*1.6+4.7-a*.8);
 float v=fb(w*1.05+vec3(8.3,2.1,b*1.4));
 // What she feels now comes over what she felt, from where it is, and not evenly.
 float over=come(p,a);
 vec3 c=mix(lit(h_was[0],h_was[1],h_was[2],h_was[3],a,b,v),lit(h_is[0],h_is[1],h_is[2],h_is[3],a,b,v),over);
 vec3 deep=mix(h_was[0],h_is[0],over),mid=mix(h_was[1],h_is[1],over),lite=mix(h_was[2],h_is[2],over),runs=mix(h_was[3],h_is[3],over),white=vec3(.985,.975,1.);
 vec2 hc=vec2(.05,-.12-.16*h_listen)+h_look*.34; float heart=exp(-dot(p-hc,p-hc)*(2.6-1.1*h_amp));
 c=mix(c,white,heart*(.30+.45*h_amp*(h_speak+.7*h_listen)+.12*h_listen));
 // The glass: darker at the rim, lit from under, and its glint.
 c*=.62+.5*z; c=mix(c,mix(deep,mid,.18),smoothstep(.80,1.,q)*.55); c+=lite*.28*smoothstep(.62,1.,q)*smoothstep(-.1,-.95,p.y);
 float gl=smoothstep(1.,.35,length((p-vec2(-.32,.54)-h_look*.07)/vec2(.25,.15))); c=mix(c,vec3(1.),gl*.93);
 c+=vec3(1.)*.10*smoothstep(1.,.2,length((p-vec2(-.05,.72))/vec2(.62,.3)));
 float g=dot(c,vec3(.33)); c=mix(c,vec3(g)*vec3(.93,.92,1.)+.05,h_pale*.8);
 return vec4(c,1.)*inside+about(r,R,mid,runs)*(1.-inside);
}`
const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
const FRAGMENT = `precision highp float;
uniform float u_size;
${HER}
void main(){gl_FragColor=herself((gl_FragCoord.xy/u_size-.5)*2.*1.6667,3.4/u_size);}`

function shaderOf(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true ? shader : null
}
function programOf(gl: WebGLRenderingContext): WebGLProgram | null {
  const [vertex, fragment] = [shaderOf(gl, gl.VERTEX_SHADER, VERTEX), shaderOf(gl, gl.FRAGMENT_SHADER, FRAGMENT)]
  const program = gl.createProgram()
  if (!vertex || !fragment) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  return gl.getProgramParameter(program, gl.LINK_STATUS) === true ? program : null
}

const nearer = (is: number, to: number, rate: number, dt: number) => is + (to - is) * (1 - Math.exp(-dt * rate))

/** What a card is told of her. */
export interface Drawn {
  one: Readonly<Record<string, number>>
  look: readonly [number, number]
  from: readonly [number, number, number]
  was: readonly number[]
  is: readonly number[]
}

/** How she is, and how she comes to what she is to be: whoever draws her asks it. */
export class Mind {
  /** What she is to be like; she comes to it by herself. */
  readonly wants: Mood = { ...REST }
  /** Where she looks: from her middle, up to one each way. */
  looks = { x: 0, y: 0 }
  private readonly is: Mood = { ...REST }
  private feeling: Feeling = 'calm'
  private runs: Runs = null
  private was = flat(FELT.calm.colors)
  private now = flat(FELT.calm.colors)
  private from: Over = FELT.calm.over
  /** How far what she feels has come over what she felt. */
  private over = 1
  private look = { x: 0, y: 0 }
  private t = 0
  private spin = 0

  /** She feels that now, and that is what she works at meanwhile: it comes over her from where she is by then, however far the last one had come. */
  feels(feeling: Feeling, runs: Runs, atOnce: boolean): void {
    if (feeling === this.feeling && runs === this.runs && !atOnce) return
    this.was = mixed(this.was, this.now, this.over)
    this.feeling = feeling
    this.runs = runs
    this.now = flat(colorsOf(feeling, runs))
    this.from = FELT[feeling].over
    this.over = atOnce ? 1 : 0
  }
  /** How much she is seen to be at work. */
  get atWork(): number {
    return this.is.work
  }
  /** Whether what she feels is still coming over her. */
  get changes(): boolean {
    return this.over < 1
  }
  /** What she is now, all in all, for what is lit by her: 0…1 each. */
  get colour(): Rgb {
    const [r = 0, g = 0, b = 0] = mixed(this.was, this.now, this.over).slice(3, 6)
    return [r, g, b]
  }
  /** The same, as a sheet has it. */
  color(): string {
    return this.colour.map((x) => String(Math.round(x * 255))).join(' ')
  }
  steps(dt: number, isStill = false): void {
    this.over = Math.min(1, this.over + dt / this.from.takes)
    for (const name of NAMES) this.is[name] = nearer(this.is[name], this.wants[name], name === 'amp' ? 22 : 7, dt)
    this.look = { x: nearer(this.look.x, this.looks.x, 5, dt), y: nearer(this.look.y, this.looks.y, 5, dt) }
    const live = 1 - this.is.pale
    this.t += dt * (0.25 + 0.75 * live)
    const turns = isStill ? 0 : this.is.think * 2.1 + this.is.work * 1.7
    this.spin = (this.spin + dt * (0.12 + turns) * live) % (2 * Math.PI)
  }
  get drawn(): Drawn {
    const { x, y, out } = this.from
    return {
      one: { t: this.t, spin: this.spin, over: this.over, ...this.is },
      look: [this.look.x, -this.look.y],
      from: [x, y, out ? 1 : -1],
      was: this.was,
      is: this.now,
    }
  }
}

/** Few sizes, and not one for each moment of the way from one place to another: at each she has a little more than it takes. */
const PARTS = [0.32, 0.6, 1]
const sizeAt = (part: number) => Math.round(CANVAS * part * Math.min(2, window.devicePixelRatio || 1))

export class Orb extends Mind {
  private size: number
  private readonly canvas: HTMLCanvasElement
  private gl: WebGLRenderingContext | null = null
  private readonly at = new Map<string, WebGLUniformLocation | null>()

  constructor(canvas: HTMLCanvasElement) {
    super()
    this.canvas = canvas
    this.size = sizeAt(1)
    canvas.width = this.size
    canvas.height = this.size
    this.begins()
    // The card may be taken from the page, and given back.
    canvas.addEventListener('webglcontextlost', this.goes)
    canvas.addEventListener('webglcontextrestored', this.begins)
  }
  private readonly goes = (e: Event): void => {
    e.preventDefault()
    this.gl = null
    this.canvas.toggleAttribute('data-flat', true)
  }
  private readonly begins = (): void => {
    const gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false })
    const program = gl && !gl.isContextLost() ? programOf(gl) : null
    this.gl = program ? gl : null
    // Without it she is a ball all the same, by the sheet.
    this.canvas.toggleAttribute('data-flat', !this.gl)
    if (!gl || !program) return
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.viewport(0, 0, this.size, this.size)
    this.at.set('size', gl.getUniformLocation(program, 'u_size'))
    for (const name of ['t', 'spin', 'look', 'over', 'from', 'was', 'is', ...NAMES])
      this.at.set(name, gl.getUniformLocation(program, `h_${name}`))
  }
  /** So large she is seen, as a part of her own size: she has as many dots as that takes, and not as many as she could be. */
  fits(part: number): void {
    const next = sizeAt(PARTS.find((one) => one >= part) ?? 1)
    if (next === this.size) return
    this.size = next
    Object.assign(this.canvas, { width: next, height: next })
    this.gl?.viewport(0, 0, next, next)
  }
  draw(dt: number, isStill = false): void {
    this.steps(dt, isStill)
    const { gl } = this
    if (!gl) return
    const { one, look, from, was, is } = this.drawn
    const at = (name: string) => this.at.get(name) ?? null
    gl.uniform1f(at('size'), this.size)
    for (const [name, value] of Object.entries(one)) gl.uniform1f(at(name), value)
    gl.uniform2f(at('look'), ...look)
    gl.uniform3f(at('from'), ...from)
    gl.uniform3fv(at('was'), was)
    gl.uniform3fv(at('is'), is)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  stop(): void {
    this.canvas.removeEventListener('webglcontextlost', this.goes)
    this.canvas.removeEventListener('webglcontextrestored', this.begins)
  }
}
