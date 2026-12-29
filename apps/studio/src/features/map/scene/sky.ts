// What is outside the windows of the room (docs/plans/one-place-two-ways.md): the sky as it is at that hour and hills under it, the
// farther off the paler. It is behind the room, so only its windows show it, and is drawn only while the eye has them before it.
import { middle, planeOf, type Camera, type View } from '../camera.ts'
import { eye3In, LEDGE } from '../set/lie.ts'
import type { Program } from './gl.ts'
import type { HallShown } from './hall.ts'
import { HEAD } from './shaders.ts'

export const SKY_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_unit;
out vec2 v_on;
void main() {
  v_on = a_unit;
  gl_Position = vec4(a_unit, 0.0, 1.0);
}`

export const SKY_FRAGMENT = `${HEAD}
in vec2 v_on;
/** The way through the middle of the window; and from there to its right edge, and up to its head. */
uniform vec3 u_ahead;
uniform vec3 u_right3;
uniform vec3 u_up3;
/** How far the evening has come, how much of the room is paper, and seconds, for the clouds. */
uniform float u_evening;
uniform float u_paper;
uniform float u_time;
/** And how far into the night. */
uniform float u_dark;
out vec4 colour;
float some(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(some(i), some(i + vec2(1.0, 0.0)), f.x), mix(some(i + vec2(0.0, 1.0)), some(i + 1.0), f.x), f.y);
}
/** A line of hills: how high it is there, one way round. */
float hill(float round, float wide, float seed) {
  return soft(vec2(round * wide + seed, seed)) * 0.72 + soft(vec2(round * wide * 2.7 - seed, seed + 4.0)) * 0.28;
}
/** By day, as the day ends, and once it has: the evening comes to dusk first. */
vec3 at_hour(vec3 day, vec3 dusk, vec3 night) {
  return mix(mix(day, dusk, smoothstep(0.0, 0.6, u_evening)), night * mix(1.0, 0.42, u_dark), smoothstep(0.62, 1.0, u_evening));
}
void main() {
  vec3 to = normalize(u_ahead + u_right3 * v_on.x + u_up3 * v_on.y);
  float up = to.z, round = atan(to.y, to.x);
  vec3 low = at_hour(vec3(0.985, 0.955, 0.915), vec3(0.93, 0.66, 0.55), vec3(0.36, 0.35, 0.50));
  vec3 high = at_hour(vec3(0.70, 0.83, 0.955), vec3(0.45, 0.42, 0.63), vec3(0.10, 0.11, 0.23));
  vec3 c = mix(low, high, smoothstep(0.0, 0.5, up));
  vec2 over = vec2(round * 5.5 + u_time * 0.006, up * 17.0);
  float cloud = soft(over) * 0.55 + soft(over * 2.3 + 7.0) * 0.3 + soft(over * 5.1) * 0.15;
  cloud = smoothstep(0.46, 0.8, cloud) * smoothstep(0.03, 0.16, up) * smoothstep(0.62, 0.3, up);
  c = mix(c, at_hour(vec3(1.0, 0.99, 0.975), vec3(0.90, 0.60, 0.58), vec3(0.22, 0.22, 0.35)), cloud * 0.7);
  // Once it is night there are stars over the clouds, each with its own light.
  vec2 sky2 = vec2(round * 210.0, up * 210.0), star = floor(sky2);
  float shines = step(0.988, some(star + 3.0)) * smoothstep(0.05, 0.22, up) * (1.0 - cloud) * u_dark;
  c += shines * exp(-dot(fract(sky2) - 0.5, fract(sky2) - 0.5) * 60.0) * (0.35 + 0.65 * some(star + 9.0)) * vec3(0.86, 0.88, 1.0);
  float line = 0.0022;
  vec3 far = at_hour(vec3(0.80, 0.855, 0.885), vec3(0.60, 0.46, 0.55), vec3(0.24, 0.24, 0.37));
  vec3 mid = at_hour(vec3(0.655, 0.765, 0.755), vec3(0.42, 0.35, 0.47), vec3(0.17, 0.18, 0.29));
  vec3 near = at_hour(vec3(0.485, 0.635, 0.575), vec3(0.27, 0.26, 0.37), vec3(0.11, 0.12, 0.20));
  c = mix(c, far, smoothstep(line, -line, up - 0.012 - 0.055 * hill(round, 7.0, 3.0)));
  c = mix(c, mid, smoothstep(line, -line, up + 0.030 - 0.062 * hill(round, 9.0, 11.0)));
  c = mix(c, near, smoothstep(line, -line, up + 0.105 - 0.075 * hill(round, 12.0, 23.0)));
  // Mist lies between them, and the ground is lost in it.
  c = mix(c, low, 0.42 * smoothstep(-0.16, -0.5, up) + 0.10);
  // Once it is dark there are houses under the hills: a few windows, warm.
  vec2 at = vec2(round * 150.0, up * 150.0), house = floor(at);
  float lit = step(mix(0.965, 0.93, u_dark), some(house)) * smoothstep(-0.055, -0.075, up) * smoothstep(-0.19, -0.12, up);
  c += lit * smoothstep(0.75, 1.0, u_evening) * exp(-dot(fract(at) - 0.5, fract(at) - 0.5) * 26.0) * vec3(1.0, 0.74, 0.42) * mix(0.8, 1.15, u_dark);
  c = mix(c, at_hour(vec3(0.962, 0.962, 0.972), vec3(0.90, 0.86, 0.87), vec3(0.74, 0.73, 0.79)), u_paper * mix(0.58, 0.12, u_dark));
  colour = vec4(c, 1.0);
}`

const OUT = [Math.cos(LEDGE.round), Math.sin(LEDGE.round)] as const
/** So nearly towards the windows, and some of them is before the eye. */
const TOWARDS = 0.25

/** Behind the room; the program is the sky's own. */
export function drawSky(
  gl: WebGL2RenderingContext,
  sky: Program,
  square: (given: readonly number[]) => void,
  {
    hall,
    look,
    view,
    evening,
    night,
    time,
  }: { hall: HallShown; look: Camera; view: View; evening: number; night: number; time: number },
): void {
  const { ways } = eye3In(hall.lie, look, view)
  const [right, up, back] = ways
  if (-(back[0] * OUT[0] + back[1] * OUT[1]) < TOWARDS) return
  const { far } = planeOf(look, view)
  const mid = middle(view)
  const [x, y] = [view.w / 2, view.h / 2]
  const ahead = [0, 1, 2].map((i) => (right[i] ?? 0) * (x - mid.x) + (up[i] ?? 0) * (mid.y - y) - (back[i] ?? 0) * far)
  sky.use()
  gl.uniform3f(sky.at('u_ahead'), ahead[0] ?? 0, ahead[1] ?? 0, ahead[2] ?? 0)
  gl.uniform3f(sky.at('u_right3'), right[0] * x, right[1] * x, right[2] * x)
  gl.uniform3f(sky.at('u_up3'), up[0] * y, up[1] * y, up[2] * y)
  gl.uniform1f(sky.at('u_evening'), evening)
  gl.uniform1f(sky.at('u_dark'), night)
  gl.uniform1f(sky.at('u_paper'), hall.bare)
  gl.uniform1f(sky.at('u_time'), time)
  square([0, 0, 0, 0])
}
