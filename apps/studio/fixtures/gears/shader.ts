// How the gears are seen (painter.ts): one light from the upper left with a soft shadow, the light of the room from above, and what each is made
// of: nothing yet, a drawing; plain clay; wood with its grain; card; or something light comes through.
export const VERTEX = `#version 300 es
layout(location=0) in vec3 a_at; layout(location=1) in float a_edge; layout(location=2) in vec3 a_out;
uniform mat4 u_see, u_lit; uniform vec4 u_put; uniform vec2 u_tall;
out vec3 v_at, v_out, v_lit; out vec2 v_own;
void main() {
  float c = cos(u_put.z), s = sin(u_put.z);
  vec2 at = mat2(c, s, -s, c) * a_at.xy * u_put.w + u_put.xy;
  float z = max(0.0, a_at.z * u_tall.x - a_edge * min(1.0, u_tall.x * 4.0)) + u_tall.y;
  v_at = vec3(at, z); v_own = a_at.xy;
  v_out = vec3(mat2(c, s, -s, c) * a_out.xy, a_out.z);
  vec4 l = u_lit * vec4(v_at, 1.0); v_lit = l.xyz * 0.5 + 0.5;
  gl_Position = u_see * vec4(v_at, 1.0);
}`
/** Only how far it is from the light. What is only half there keeps half of it out, a point here and a point there: the shadow is soft, and comes as it does. */
export const DARK = `#version 300 es
precision highp float;
uniform float u_there;
const float SOME[16] = float[](0.0,8.0,2.0,10.0,12.0,4.0,14.0,6.0,3.0,11.0,1.0,9.0,15.0,7.0,13.0,5.0);
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) & 3;
  if ((SOME[at.y * 4 + at.x] + 0.5) / 16.0 > u_there) discard;
}`

const SHADE = `
uniform highp sampler2DShadow u_dark;
const vec2 SPOTS[16] = vec2[](vec2(-.94,-.40),vec2(.95,-.77),vec2(-.09,-.93),vec2(.34,.29),vec2(-.92,.46),vec2(-.82,-.88),vec2(-.38,.28),vec2(.97,.76),vec2(.44,-.98),vec2(.54,-.47),vec2(-.26,-.42),vec2(.79,.19),vec2(-.24,1.),vec2(-.81,.91),vec2(.20,.79),vec2(.14,-.14));
float seen(vec3 at, float wide, float bias) {
  float n = 0.0, a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.283;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 16; i++) n += texture(u_dark, vec3(at.xy + r * SPOTS[i] * wide, at.z - bias));
  return n / 16.0;
}`
export const FRAGMENT = `#version 300 es
precision highp float;
in vec3 v_at, v_out, v_lit; in vec2 v_own;
uniform vec3 u_eye, u_key, u_colour, u_deep; uniform vec4 u_is; // grain, gloss, clear, flat
uniform float u_there, u_grain, u_up; uniform vec4 u_top, u_under; // paint, from the middle up to there
out vec4 o;
${SHADE}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float grain(vec2 p) {
  p = vec2(p.x * 1.05, p.y * 13.0); p.y += 2.6 * noise(p * vec2(0.8, 0.12) + 7.0);
  float n = 0.0, k = 0.46;
  for (int i = 0; i < 5; i++) { n += k * noise(p); p = p * vec2(2.3, 2.03) + 11.3; k *= 0.56; }
  return n;
}
void main() {
  vec3 n = normalize(v_out), see = normalize(u_eye - v_at);
  float wood = u_is.x > 0.0 ? grain(v_own * u_grain + u_grain * 3.7) : 0.0;
  vec3 is = mix(u_colour, mix(u_deep, u_colour, smoothstep(0.22, 0.74, wood)), u_is.x);
  float r = length(v_own), wave = 0.05 * (noise(v_own * 5.0) - 0.5) * step(u_top.a, 9.0);
  float under = smoothstep(u_under.a + 0.012, u_under.a - 0.012, r) * step(0.001, u_under.a);
  float top = smoothstep(u_top.a + 0.014, u_top.a - 0.014, r + wave) * step(0.001, u_top.a);
  is = mix(mix(is, u_under.rgb, under), u_top.rgb, top);
  float gloss = mix(u_is.y, 0.32, max(top, under));
  float to = max(0.0, dot(n, u_key));
  float lit = to * mix(seen(v_lit, 0.0035, 0.0022), seen(v_lit, 0.011, 0.004), 0.45);
  float room = 0.44 + 0.13 * n.z + 0.10 * n.y + 0.012 * (v_at.y - v_at.x * 0.7);
  float shine = pow(max(0.0, dot(n, normalize(u_key + see))), mix(18.0, 90.0, gloss)) * gloss * (0.35 + 0.65 * lit);
  float rim = pow(1.0 - max(0.0, dot(n, see)), 3.0);
  vec3 c = is * (room * vec3(0.90, 0.92, 1.0) + lit * vec3(0.58, 0.54, 0.48)) + shine * 0.5;
  c *= 1.0 + 0.09 * u_up;
  c = mix(c, is * 1.12 + rim * 0.55 + shine * 0.8, u_is.z);
  float a = mix(1.0, 0.74 + 0.26 * rim + 0.2 * (1.0 - n.z), u_is.z);
  c = pow(clamp(mix(c, is, u_is.w), 0.0, 1.0), vec3(1.0 / 2.2));
  a = min(1.0, a) * u_there;
  o = vec4(c * a, a);
}`
/** The page they lie on: nothing of it is seen but their shadow. */
export const GROUND = `#version 300 es
precision highp float;
in vec3 v_at, v_lit; uniform vec4 u_tint; uniform float u_there; uniform vec2 u_size; out vec4 o;
${SHADE}
void main() {
  // It is gone before the picture ends: the page goes on under it.
  vec2 edge = smoothstep(0.0, 0.14, gl_FragCoord.xy / u_size) * smoothstep(0.0, 0.14, 1.0 - gl_FragCoord.xy / u_size);
  float far = edge.x * edge.y;
  float dark = 1.0 - mix(seen(v_lit, 0.007, 0.0015), seen(v_lit, 0.045, 0.004), 0.5);
  float a = dark * u_tint.a * u_there * far;
  o = vec4(u_tint.rgb * a, a);
}`
