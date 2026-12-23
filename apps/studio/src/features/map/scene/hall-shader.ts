// How the Studio's set is drawn (docs/plans/studio-room.md): its lights added up as they were rendered, at this hour and as
// far as she is awake, and on the table the light of whoever is heard. The eye leans with the person: what is near moves
// more than what is far, by how near the picture says it is.
import { VOICES } from './hall.ts'

export const HALL_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 u_size;
uniform float u_px;
uniform vec4 u_box;
/** How far the eye leans, in parts of the picture; and how much nearer than its place it is. */
uniform vec2 u_lean;
uniform float u_near;
/** How far out of focus it is: what stands before it is what is looked at. */
uniform float u_soft;
/** The day, the lamps, hers, and how much of all of it is there. */
uniform vec4 u_gives;
uniform vec3 u_sophia;
uniform vec3 u_you;
/** The eye: how far back and how high, how far down it looks; and half of what it sees, and how much wider. */
uniform vec3 u_from;
uniform vec2 u_sees;
uniform float u_table;
uniform vec4 u_voices[${String(VOICES)}];
uniform sampler2D u_day;
uniform sampler2D u_night;
uniform sampler2D u_hers;
uniform sampler2D u_forms;
out vec4 colour;

float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 shown(vec3 c) {
  vec3 over = 0.7 + 0.3 * (1.0 - exp(-(c - 0.7) / 0.3));
  return pow(max(mix(c, over, step(0.7, c)), 0.0), vec3(1.0 / 2.2));
}
/** As near as the middle of the table is: that stays where it is. */
const float STAYS = 0.46;
vec2 seenAt(vec2 uv) {
  vec2 at = uv;
  for (int i = 0; i < 3; i++) {
    float near = texture(u_forms, clamp(at, 0.0, 1.0)).g - STAYS;
    vec2 from = vec2(0.5, 0.42);
    at = from + (uv - from - u_lean * near) / (1.0 + u_near * (0.16 + near * 0.5));
  }
  return at;
}
const int TAPS = 16;
/** A picture as it is, or as a lens leaves what is behind who it looks at. */
vec3 of(sampler2D from, vec2 uv) {
  if (u_soft <= 0.0) return lin(texture(from, uv).rgb);
  vec3 sum = vec3(0.0);
  float turn = grain(gl_FragCoord.xy) * 6.28;
  for (int i = 0; i < TAPS; i++) {
    float a = float(i) * 2.4 + turn, r = sqrt((float(i) + 0.5) / float(TAPS)) * u_soft * 0.0075;
    sum += lin(texture(from, clamp(uv + r * vec2(cos(a) / u_sees.y, sin(a)), 0.001, 0.999), u_soft * 1.9).rgb);
  }
  return sum / float(TAPS);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, u_size.y * u_px - gl_FragCoord.y) / u_px;
  vec2 uv = seenAt((px - u_box.xy) / u_box.zw);
  // Over the picture the wall goes on up as it is.
  uv = clamp(uv, 0.001, 0.999);
  vec3 day = of(u_day, uv) * 1.6, night = of(u_night, uv);
  // The lamps are warm, and what they fall on stays what it is: near white.
  night = mix(night, vec3(dot(night, vec3(0.3, 0.55, 0.15))), 0.34);
  float hers = of(u_hers, uv).g * 1.2;
  vec3 tint = mix(vec3(1.0), lin(u_sophia) / max(max(lin(u_sophia).r, lin(u_sophia).g), lin(u_sophia).b), 0.3 + 0.35 * u_gives.z);
  vec3 c = day * u_gives.x + night * u_gives.y + hers * u_gives.z * tint;
  float table = texture(u_forms, uv).r;
  if (table > 0.0 && u_soft < 1.0) {
    vec2 s = (uv - 0.5) * 2.0 * u_sees.x * vec2(u_sees.y, 1.0);
    float down = sin(u_from.z) + s.y * cos(u_from.z), on = cos(u_from.z) - s.y * sin(u_from.z);
    float t = (u_from.y - u_table) / max(down, 1e-3);
    vec2 at = vec2(s.x * t, u_from.x + on * t);
    float lit = 0.0;
    for (int i = 0; i < ${String(VOICES)}; i++) {
      vec2 off = at - u_voices[i].xy;
      lit += u_voices[i].z / (1.0 + dot(off, off) / 0.13);
      // Their voice goes out over the table, and is gone before it gets across.
      float gone = u_voices[i].w, ring = (length(off) - 0.16 - gone * 1.15) / 0.075;
      lit += step(0.001, gone) * u_voices[i].z * exp(-ring * ring) * (1.0 - gone) * smoothstep(0.0, 0.18, gone) * 0.8;
    }
    c += (1.0 - u_soft) * table * lit * (0.25 + c) * mix(vec3(1.0), lin(u_you) / lin(u_you).r, 0.8) * 1.9;
  }
  colour = vec4(clamp(shown(c) + grain(gl_FragCoord.xy) / 160.0, 0.0, 1.0), 1.0) * u_gives.w;
}`
