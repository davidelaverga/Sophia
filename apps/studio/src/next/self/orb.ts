// Sophia's light in the person's own space: a ball of glass with weather in it. What she is doing is seen in how that moves: it leans to
// who speaks, turns in on itself while she thinks, goes out with her voice, looks where the hand is, and stills when she can't go on. What
// she feels is seen in its colours (feels.ts), and comes over her from where it happens. Drawn once a frame, on one small canvas.
import { FELT, type Feeling, type Over, type Palette } from './feels.ts'

const NAMES = ['amp', 'listen', 'think', 'speak', 'work', 'pale', 'night'] as const
export type Mood = Record<(typeof NAMES)[number], number>
const REST: Mood = { amp: 0, listen: 0, think: 0, speak: 0, work: 0, pale: 0, night: 0 }

/** How large its canvas is on the page, and how much of that is the ball. */
export const CANVAS = 320
export const BALL = 96
/** One color of four, each of three numbers, as the card takes them. */
const flat = (colors: Palette): number[] => colors.flat()
const mixed = (a: readonly number[], b: readonly number[], how: number) => a.map((x, i) => x + ((b[i] ?? x) - x) * how)

const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
const FRAGMENT = `precision highp float;
uniform float u_t,u_spin,u_size,u_amp,u_listen,u_think,u_speak,u_work,u_pale,u_night,u_over,u_turn;uniform vec2 u_look;
uniform vec3 u_was[4],u_is[4],u_from;
float h(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return n(p)*.68+n(p*2.03+vec3(1.3,7.1,3.7))*.32;}
// A light that goes round her, with its tail behind it.
float goes(vec2 p,float r,float at,float far,float tail,float wide){
 float behind=mod(at-atan(p.y,p.x),6.28319); vec2 head=far*vec2(cos(at),sin(at));
 return exp(-behind/tail)*exp(-pow((r-far)/wide,2.))+1.15*exp(-dot(p-head,p-head)/(wide*wide*3.4));}
// What is deep in her, what she is, what is lit, and what runs through it.
vec3 lit(vec3 dp,vec3 md,vec3 lt,vec3 rn,float a,float b,float v){
 vec3 c=mix(dp,md,smoothstep(.22,.62,a)); c=mix(c,lt,smoothstep(.40,.86,b)*.9); c=mix(c,rn,smoothstep(.30,.86,v)*.78);
 return mix(c,vec3(.985,.975,1.),smoothstep(.66,.98,b)*.42);}
void main(){
 vec2 p=(gl_FragCoord.xy/u_size-.5)*2.*1.6667; float r=length(p); vec2 d=p/max(r,1e-4);
 float wob=(n(vec3(d*1.7,u_t*1.6))-.5)*(.05*u_amp*u_speak+.035*u_amp*u_listen)+.012*sin(u_t*1.3);
 float R=1.+.05*u_amp*u_speak+wob-.05*u_think; float q=r/R; float px=3.4/u_size;
 float inside=1.-smoothstep(1.-px,1.+px,q);
 float z=sqrt(max(0.,1.-min(q,1.)*min(q,1.))); vec3 N=vec3(p/R,z);
 // The weather: it turns with her, and more at the heart while she thinks.
 float tw=u_spin+u_think*1.5*(1.-q); float cs=cos(tw),sn=sin(tw); vec3 M=vec3(mat2(cs,-sn,sn,cs)*N.xy,N.z);
 vec3 w=M*1.25+vec3(0.,0.,u_t*.10)-N*u_speak*u_t*.1375;
 float a=fb(w*1.15+fb(w*.9+u_t*.05)*1.25); float b=fb(w*1.6+4.7-a*.8);
 float v=fb(w*1.05+vec3(8.3,2.1,b*1.4));
 // What she feels now comes over what she felt, from where it is, and not evenly.
 float far=length(p-u_from.xy)*.5+(a-.5)*.34; far=u_from.z>0.?far:1.-far;
 float over=smoothstep(0.,1.,(u_over*1.75-far)/.62);
 vec3 c=mix(lit(u_was[0],u_was[1],u_was[2],u_was[3],a,b,v),lit(u_is[0],u_is[1],u_is[2],u_is[3],a,b,v),over);
 vec3 deep=mix(u_was[0],u_is[0],over),mid=mix(u_was[1],u_is[1],over),lite=mix(u_was[2],u_is[2],over),runs=mix(u_was[3],u_is[3],over),white=vec3(.985,.975,1.);
 vec2 hc=vec2(.05,-.12-.16*u_listen)+u_look*.34; float heart=exp(-dot(p-hc,p-hc)*(2.6-1.1*u_amp));
 c=mix(c,white,heart*(.30+.45*u_amp*(u_speak+.7*u_listen)+.12*u_listen));
 // The glass: darker at the rim, lit from under, and its glint.
 c*=.62+.5*z; c=mix(c,mix(deep,mid,.18),smoothstep(.80,1.,q)*.55); c+=lite*.28*smoothstep(.62,1.,q)*smoothstep(-.1,-.95,p.y);
 float gl=smoothstep(1.,.35,length((p-vec2(-.32,.54)-u_look*.07)/vec2(.25,.15))); c=mix(c,vec3(1.),gl*.93);
 c+=vec3(1.)*.10*smoothstep(1.,.2,length((p-vec2(-.05,.72))/vec2(.62,.3)));
 float g=dot(c,vec3(.33)); c=mix(c,vec3(g)*vec3(.93,.92,1.)+.05,u_pale*.8);
 // Round it: her glow, a ring that goes out with her voice, and one that comes in with who she listens to.
 float o=max(r-R,0.); float glow=exp(-o*(6.2-2.6*u_amp))*(.15+.22*u_amp*(u_speak+.6*u_listen)+.10*u_night)*(1.-u_pale*.8);
 float k=fract(u_t*.62); float ring=exp(-pow((r-(R+k*.52))/.022,2.))*(1.-k)*u_speak*(.10+.42*u_amp);
 float ki=1.-k; ring+=exp(-pow((r-(R+ki*.52))/.02,2.))*(1.-ki)*u_listen*.55*u_amp;
 float fall=1.-smoothstep(1.42,1.62,r); float ga=(glow+ring)*fall*(1.-inside);
 vec3 gc=mix(mid,runs,.3+.3*u_listen);
 // At work two lights go round her, one after the other: this is seen while she speaks or listens as well.
 float w1=goes(p,r,-u_turn,1.29,1.5,.062); float w2=goes(p,r,-u_turn*.62+2.6,1.13,.8,.04)*.75;
 if(u_turn<0.) { w1=exp(-pow((r-1.29)/.05,2.))*.7; w2=0.; }
 float wa=clamp((w1+w2)*u_work,0.,1.)*(1.-inside)*fall; vec3 wc=mix(mix(deep,mid,.55),lite,u_night);
 vec2 head=1.29*vec2(cos(u_turn),-sin(u_turn)); wc=mix(wc,white,.8*u_night*exp(-dot(p-head,p-head)/.008));
 vec4 all=vec4(c*inside+gc*ga,inside+ga); gl_FragColor=vec4(wc*wa,wa)+all*(1.-wa);
}`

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

/** How fast the lights go round, and when both are where they began. */
const TURNS = 4.4
const ROUNDS = 2 * Math.PI * 50
const nearer = (is: number, to: number, rate: number, dt: number) => is + (to - is) * (1 - Math.exp(-dt * rate))

export class Orb {
  /** What she is to be like; she comes to it by herself. */
  readonly wants: Mood = { ...REST }
  /** Where she looks: from her middle, up to one each way. */
  looks = { x: 0, y: 0 }
  private readonly is: Mood = { ...REST }
  private feeling: Feeling = 'calm'
  private was = flat(FELT.calm.colors)
  private now = flat(FELT.calm.colors)
  private from: Over = FELT.calm.over
  /** How far what she feels has come over what she felt. */
  private over = 1
  private look = { x: 0, y: 0 }
  private t = 0
  private spin = 0
  /** Where the lights that go round her at work are by now; below nothing they stand as a ring, where nothing may move. */
  private turn = 0
  private readonly size: number
  private readonly canvas: HTMLCanvasElement
  private gl: WebGLRenderingContext | null = null
  private readonly at = new Map<string, WebGLUniformLocation | null>()

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.size = Math.round(CANVAS * Math.min(2, window.devicePixelRatio || 1))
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
    for (const name of ['t', 'spin', 'turn', 'look', 'size', 'over', 'from', 'was', 'is', ...NAMES])
      this.at.set(name, gl.getUniformLocation(program, `u_${name}`))
  }
  /** She feels that now: it comes over her from where she is by then, however far the last one had come. */
  feels(feeling: Feeling, atOnce: boolean): void {
    if (feeling === this.feeling && !atOnce) return
    this.was = mixed(this.was, this.now, this.over)
    this.feeling = feeling
    this.now = flat(FELT[feeling].colors)
    this.from = FELT[feeling].over
    this.over = atOnce ? 1 : 0
  }
  /** How much she is seen to be at work. */
  get atWork(): number {
    return this.is.work
  }
  /** What she is now, all in all, for what is lit by her. */
  color(): string {
    const [r = 0, g = 0, b = 0] = mixed(this.was, this.now, this.over).slice(3, 6)
    return [r, g, b].map((x) => String(Math.round(x * 255))).join(' ')
  }
  draw(dt: number, isStill = false): void {
    this.turn = isStill ? -1 : (Math.max(0, this.turn) + dt * TURNS) % ROUNDS
    this.over = Math.min(1, this.over + dt / this.from.takes)
    for (const name of NAMES) this.is[name] = nearer(this.is[name], this.wants[name], name === 'amp' ? 22 : 7, dt)
    this.look = { x: nearer(this.look.x, this.looks.x, 5, dt), y: nearer(this.look.y, this.looks.y, 5, dt) }
    const { gl } = this
    if (!gl) return
    const live = 1 - this.is.pale
    this.t += dt * (0.25 + 0.75 * live)
    this.spin = (this.spin + dt * (0.12 + this.is.think * 2.1 + this.is.work * 0.8) * live) % (2 * Math.PI)
    const set = (name: string, value: number) => gl.uniform1f(this.at.get(name) ?? null, value)
    set('t', this.t)
    set('spin', this.spin)
    set('size', this.size)
    set('turn', this.turn)
    gl.uniform2f(this.at.get('look') ?? null, this.look.x, -this.look.y)
    for (const name of NAMES) set(name, this.is[name])
    set('over', this.over)
    gl.uniform3f(this.at.get('from') ?? null, this.from.x, this.from.y, this.from.out ? 1 : -1)
    gl.uniform3fv(this.at.get('was') ?? null, this.was)
    gl.uniform3fv(this.at.get('is') ?? null, this.now)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  stop(): void {
    this.canvas.removeEventListener('webglcontextlost', this.goes)
    this.canvas.removeEventListener('webglcontextrestored', this.begins)
  }
}
