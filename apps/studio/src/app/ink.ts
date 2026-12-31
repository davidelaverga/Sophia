// Ink over the page (docs/plans/night.md): from day to night, or back, the other one is ink that runs from a point over all there is. It runs as ink does on wet paper:
// a drop that lets go, arms that go ahead of the rest and close over what is between them, and behind its edge it dries into the page that comes. Drawn by the
// graphics card, and only where the edge is: the rest of the picture is left out before anything is worked out of it.
import { levelNow, type Level } from './graphics.ts'

export const LASTS = 1700
/** As wide as it is wet, from its edge to where it is dry: the seam between the two pages is under it. */
const WET = 340
/** How far its arms go ahead of the rest: more, the further it has run. */
const armsAt = (front: number): number => 12 + 78 * Math.min(1, front / 620)

/** How far it has run, at `k` of the time (0…1): a drop at first, then quickly, and slower as it thins. Pure. */
export const frontAt = (k: number, far: number): number => (far + WET + 120) * (1 - (1 - k ** 1.35) ** 1.5)
/** So far the page that comes is there: always under ink that is still wet. Pure. */
export const paperAt = (front: number): number => Math.max(0, front - armsAt(front) - 34)

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'
const FRAGMENT = `#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 at;uniform float tall,scale,front,arms,wet,seed,shine;uniform vec3 deep,thin;
float dice(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float grain(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(dice(i),dice(i+vec2(1.,0.)),f.x),mix(dice(i+vec2(0.,1.)),dice(i+1.),f.x),f.y);}
float cloud(vec2 p){return grain(p)*.68+grain(mat2(1.6,1.2,-1.2,1.6)*p+3.1)*.32;}
float joins(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float drops(vec2 p,float s){
  vec2 cell=p/CELL,i=floor(cell);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 n=i+vec2(float(x),float(y));float big=dice(n+seed+4.7);
    if(big<.45)continue;
    vec2 c=(n+.2+.6*vec2(dice(n+seed),dice(n+seed+19.1)))*CELL;
    float near=front-distance(c,at);
    float round=(4.+big*big*28.)*smoothstep(-arms*1.7,-arms*.9,near);
    if(round>3.)s=joins(s,round-distance(p,c),34.);
  }
  return s;}
void main(){
  vec2 p=vec2(gl_FragCoord.x,tall-gl_FragCoord.y)/scale;
  float s0=front-distance(p,at);
  if(s0<-arms*2.2-4.||s0>wet+arms*1.4){gl_FragColor=vec4(0.);return;}
  vec2 q=p/300.+seed,w=vec2(cloud(q),cloud(q+7.3));
  float s=s0+arms*2.3*(cloud(q*1.3+1.5*w)-.5);
  if(s<90.)s=drops(p,s);
  float body=smoothstep(-.7,.9,s);
  float dries=1.-smoothstep(wet-170.,wet-10.,s0+arms*1.7*(w.x-.5));
  float swirl=smoothstep(.42,.8,cloud(q*1.9+w*2.6-front*.0014));
  vec3 is=mix(deep,thin,swirl*.42*smoothstep(8.,150.,s)+.55*(1.-smoothstep(0.,7.,s)));
  float lip=1.-smoothstep(0.,26.,s);
  vec2 slope=vec2(dFdx(s),-dFdy(s))*scale*lip*(1.-.6*smoothstep(0.,3.,3.-s));
  vec3 up=normalize(vec3(-slope*1.15,1.));
  float wetness=pow(max(dot(up,normalize(vec3(-.5,-.72,.62))),0.),18.);
  float shade=max(dot(up.xy,vec2(.57,.82)),0.);
  is+=shine*wetness*lip;
  is-=(1.-shine)*.16*shade*lip;
  float a=body*dries;
  gl_FragColor=vec4(is*a,a);
}`.replaceAll('CELL', '148.')
/** Black ink, with some blue where it is thin and the light of the room on its lip; and white, with some shade there. */
const INKS = {
  night: { deep: [0.07, 0.072, 0.092], thin: [0.145, 0.145, 0.2], shine: 0.5 },
  day: { deep: [0.957, 0.957, 0.967], thin: [0.88, 0.885, 0.91], shine: 0.1 },
} as const
/** So many points of it are drawn at most: its edge is soft, and nobody sees that there are fewer. */
const MOST: Readonly<Record<Level, number>> = { low: 260_000, medium: 900_000, high: 2_100_000 }

function programOf(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  return gl.getProgramParameter(program, gl.LINK_STATUS) === true ? program : null
}

export interface Ink {
  el: HTMLCanvasElement
  runs: (front: number) => void
  ends: () => void
}
/** Some of it, at that point of the window; null where nothing can draw it. */
export function ink(at: { x: number; y: number }, night: boolean): Ink | null {
  const [w, h] = [window.innerWidth, window.innerHeight]
  const scale = Math.min(1, Math.sqrt(MOST[levelNow()] / (w * h)))
  const el = Object.assign(document.createElement('canvas'), {
    width: Math.ceil(w * scale),
    height: Math.ceil(h * scale),
  })
  el.className = 'turn-ink'
  el.ariaHidden = 'true'
  const gl = el.getContext('webgl', { antialias: false, depth: false, powerPreference: 'high-performance' })
  gl?.getExtension('OES_standard_derivatives')
  const program = gl && programOf(gl)
  if (!gl || !program) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0)
  const where = (name: string) => gl.getUniformLocation(program, name)
  const { deep, thin, shine } = INKS[night ? 'night' : 'day']
  gl.uniform2f(where('at'), at.x, at.y)
  gl.uniform3fv(where('deep'), deep)
  gl.uniform3fv(where('thin'), thin)
  // Never the same twice.
  for (const [name, is] of Object.entries({ tall: el.height, scale, wet: WET, shine, seed: Math.random() * 60 }))
    gl.uniform1f(where(name), is)
  const [front, arms] = [where('front'), where('arms')]
  return {
    el,
    runs: (to) => {
      gl.uniform1f(front, to)
      gl.uniform1f(arms, armsAt(to))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    ends: () => {
      el.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
