// How the model is lit (docs/plans/project-map.md): white solids under one soft sun from the upper left and the sky, with
// Sophia's light and the lamps of what waits on this person as lights of their own. Places are in the map's units with
// heights over the ground; the last step to the screen is the camera's (../camera.ts), so words and solids agree.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`

/** The camera and the lights, the same for every part. */
const SHARED = `
uniform vec2 u_size;
uniform vec2 u_mid;
uniform vec2 u_look;
uniform float u_k;
uniform mat2 u_plane;
uniform float u_up;
uniform float u_px;
uniform float u_dusk;
uniform float u_time;
const vec3 SUN = normalize(vec3(-0.40, -0.52, 0.82));
const int LAMPS = 12;
uniform int u_lamps;
uniform vec4 u_lamp[LAMPS];
uniform vec4 u_tint[LAMPS];

vec4 place(vec3 p) {
  vec2 g = u_plane * (p.xy - u_look);
  vec2 s = u_mid + u_k * vec2(g.x, g.y - u_up * p.z);
  return vec4(s.x / u_size.x * 2.0 - 1.0, 1.0 - s.y / u_size.y * 2.0, -(p.z + 0.5 * g.y) / 40000.0, 1.0);
}
// What the lamps give a point: their colours, and how much of them there is.
vec4 lamps(vec3 p, vec3 n) {
  vec4 all = vec4(0.0);
  for (int i = 0; i < u_lamps; i++) {
    vec3 d = u_lamp[i].xyz - p;
    float q = clamp(1.0 - dot(d, d) / (u_lamp[i].w * u_lamp[i].w), 0.0, 1.0);
    float a = u_tint[i].a * q * q * (0.3 + 0.7 * max(dot(n, normalize(d)), 0.0));
    all += vec4(u_tint[i].rgb * a, a);
  }
  return all;
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
float rounded(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
`

export const SOLID_VERTEX = `${HEAD}${SHARED}
layout(location = 0) in vec4 a_corner;
layout(location = 1) in vec4 a_ring;
layout(location = 2) in vec4 i_box;
layout(location = 3) in vec4 i_form;
layout(location = 4) in vec4 i_state;
layout(location = 5) in vec4 i_top;
layout(location = 6) in vec4 i_side;
layout(location = 7) in vec4 i_seam;
out vec3 v_at;
out vec3 v_n;
out vec2 v_in;
flat out vec2 v_half;
flat out vec4 v_form;
flat out vec4 v_state;
flat out vec4 v_top;
flat out vec4 v_side;
flat out vec4 v_seam;
void main() {
  float r = i_form.x, bevel = min(i_form.y, i_state.y);
  vec2 hold = i_box.zw * i_state.z;
  vec2 in2 = a_corner.xy * (hold - r) + a_corner.zw * (r - a_ring.x * bevel);
  float z = i_state.x + (a_ring.z > 0.5 ? 0.0 : i_state.y - a_ring.y * bevel);
  v_at = vec3(i_box.xy + in2, z);
  v_n = vec3(a_corner.zw * sqrt(max(0.0, 1.0 - a_ring.w * a_ring.w)), a_ring.w);
  v_in = in2;
  v_half = hold;
  v_form = i_form;
  v_state = i_state;
  v_top = i_top;
  v_side = i_side;
  v_seam = i_seam;
  gl_Position = place(v_at);
}`

export const SOLID_FRAGMENT = `${HEAD}${SHARED}
in vec3 v_at;
in vec3 v_n;
in vec2 v_in;
flat in vec2 v_half;
flat in vec4 v_form;
flat in vec4 v_state;
flat in vec4 v_top;
flat in vec4 v_side;
flat in vec4 v_seam;
out vec4 colour;

// The front edge of a base holds its goal's progress, as a line of light let into it.
vec3 progress(vec3 col, vec3 n, float h) {
  float x0 = -v_half.x + v_form.x, x1 = v_half.x - v_form.x;
  float u = (v_in.x - x0) / (x1 - x0);
  float soft = fwidth(h) * 0.8;
  float slot = smoothstep(0.30 - soft, 0.30 + soft, h) * (1.0 - smoothstep(0.66 - soft, 0.66 + soft, h));
  slot *= step(0.95, n.y) * step(0.0, u) * step(u, 1.0);
  float lit = v_seam.a > 0.0 ? 1.0 - smoothstep(v_seam.a - fwidth(u), v_seam.a, u) : 0.0;
  return mix(col, mix(col * 0.86, v_seam.rgb * 1.04, lit), slot);
}

// A stack of sheets shows its edges; from afar, its first page shows its lines.
vec3 sheets(vec3 col, vec3 n, float wall) {
  float z = (v_at.z - v_state.x) / 2.8;
  float line = smoothstep(0.62, 0.8, abs(fract(z) - 0.5) * 2.0) * smoothstep(0.55, 0.2, fwidth(z));
  col *= 1.0 - wall * line * 0.2;
  float far = 1.0 - smoothstep(0.46, 0.62, u_k);
  vec2 p = v_in + v_half;
  float wide = 2.0 * v_half.x;
  float text = 0.0;
  for (int i = 0; i < 5; i++) {
    float y = i == 0 ? 24.0 : 40.0 + float(i) * 17.0;
    float to = i == 0 ? 0.74 : i == 4 ? 0.52 : 0.84;
    float d = rounded(p - vec2(0.13 * wide + 0.5 * (to - 0.13) * wide, y), vec2(0.5 * (to - 0.13) * wide, i == 0 ? 5.0 : 2.6), 2.0);
    text = max(text, (1.0 - smoothstep(-0.6, 0.9, d * u_k * u_px)) * (i == 0 ? 0.5 : 0.24));
  }
  return mix(col, v_side.rgb * 0.62, text * far * step(0.99, n.z));
}

void main() {
  vec3 n = normalize(v_n);
  float h = clamp((v_at.z - v_state.x) / max(v_state.y, 0.01), 0.0, 1.0);
  float wall = 1.0 - smoothstep(0.0, 0.4, n.z);
  float lit = smoothstep(-0.75, 0.86, dot(n, SUN));
  vec3 col = mix(v_side.rgb, v_top.rgb, lit);
  // The sky fades across a large top, and the foot of a wall is in the shade of what it stands on.
  col *= 1.0 - 0.035 * (dot(v_in / v_half, vec2(0.5, 0.6)) + 0.4) * n.z;
  col *= 1.0 - wall * 0.2 * (1.0 - smoothstep(0.0, 0.75, h));
  float edge = smoothstep(0.1, 0.5, n.z) * (1.0 - smoothstep(0.9, 0.999, n.z));
  col += edge * 0.16 * (0.35 + max(dot(n, SUN), 0.0));
  if (v_side.a < 0.5) col = progress(col, n, h);
  if (v_side.a > 1.5) col = sheets(col, n, wall);
  // Light from inside, at the foot of what is alive.
  float seam = v_side.a < 0.5 ? 0.0 : v_seam.a * (wall * (1.0 - smoothstep(0.05, 0.95, h)) + 0.05 * (1.0 - wall));
  col = mix(col, v_seam.rgb * 1.12, clamp(seam, 0.0, 1.0));
  // Stepped back, a solid sinks into the tone of its base.
  col = mix(col, mix(v_top.rgb, v_side.rgb, 0.06 + 0.4 * wall), v_state.w * 0.7);
  vec4 lamp = lamps(v_at, n);
  // While she works the room falls back a little, so that where her light is is the brightest place in it.
  float dark = u_dusk * (1.0 - clamp(lamp.a * 2.2, 0.0, 1.0));
  col *= mix(vec3(1.0), vec3(0.875, 0.855, 0.975), dark);
  col *= mix(vec3(1.0), lamp.rgb / max(lamp.a, 0.001), clamp(lamp.a, 0.0, 0.82));
  col += lamp.rgb * 0.07 + grain(gl_FragCoord.xy) / 160.0;
  colour = vec4(clamp(col, 0.0, 1.0), 1.0);
}`

/** A piece's shadow on what it stands on, or its outline there: a square of ground around it. */
export const FLOOR_VERTEX = `${HEAD}${SHARED}
layout(location = 0) in vec2 a_unit;
layout(location = 1) in vec4 i_box;
layout(location = 2) in vec4 i_rise;
layout(location = 3) in vec4 i_clip;
layout(location = 4) in vec4 i_more;
out vec2 v_at;
flat out vec4 v_box;
flat out vec4 v_rise;
flat out vec4 v_clip;
flat out vec4 v_more;
void main() {
  float room = 26.0 + i_rise.z * 2.4;
  v_at = i_box.xy + a_unit * (i_box.zw + room) + vec2(0.40, 0.58) * i_rise.z * 0.5;
  v_box = i_box;
  v_rise = i_rise;
  v_clip = i_clip;
  v_more = i_more;
  gl_Position = place(vec3(v_at, i_rise.x));
}`

export const FLOOR_FRAGMENT = `${HEAD}${SHARED}
uniform vec3 u_shade;
uniform vec3 u_line;
in vec2 v_at;
flat in vec4 v_box;
flat in vec4 v_rise;
flat in vec4 v_clip;
flat in vec4 v_more;
out vec4 colour;

float cover(vec2 p, vec2 size, float r, float soft) {
  float d = rounded(p, size, r) / soft;
  return 1.0 - smoothstep(-1.0, 1.0, d);
}
// The sun is not a point: the higher the edge that casts it, the softer the shadow.
float shadow(vec2 p) {
  float most = 0.0;
  for (int i = 0; i < 7; i++) {
    float z = mix(v_rise.y, v_rise.z, float(i) / 6.0);
    most = max(most, cover(p - vec2(0.40, 0.58) * z, v_box.zw, v_more.x + z * 0.25, 1.6 + z * 0.7) * (1.0 - 0.0035 * z));
  }
  float close = cover(p, v_box.zw + 1.0, v_more.x + 4.0, 9.0 + v_rise.y * 0.6) * 0.5 / (1.0 + v_rise.y * 0.05);
  return max(most, close) * v_rise.w;
}
// Work not started: drawn on the base, not built.
float outline(vec2 p) {
  float px = 1.0 / (u_k * u_px);
  float d = abs(rounded(p, v_box.zw - 1.0, v_more.x));
  float line = 1.0 - smoothstep(0.55 * px + 0.35, 1.35 * px + 0.55, d);
  vec2 q = abs(p) - v_box.zw + v_more.x;
  float along = q.x > q.y ? p.y : p.x;
  float dash = smoothstep(0.30, 0.36, abs(fract(along / 13.0) - 0.5));
  float corner = step(0.0, min(q.x, q.y));
  return line * mix(dash, 1.0, corner) * v_more.z;
}
void main() {
  vec2 p = v_at - v_box.xy;
  float inside = v_clip.z > 0.0 ? 1.0 - smoothstep(-1.5, 0.0, rounded(v_at - v_clip.xy, v_clip.zw, 28.0)) : 1.0;
  if (v_more.y > 0.5) {
    float a = outline(p) * inside;
    colour = vec4(u_line * a, a);
    return;
  }
  vec4 lamp = lamps(vec3(v_at, v_rise.x), vec3(0.0, 0.0, 1.0));
  float a = shadow(p) * inside * (1.0 - 0.45 * clamp(lamp.a, 0.0, 1.0));
  colour = vec4(u_shade * a, a);
}`

/** The table under it all: a fine survey grid, and the lamps' light where it falls. */
export const TABLE_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit, 0.0, 1.0); }`

export const TABLE_FRAGMENT = `${HEAD}${SHARED}
uniform mat2 u_back;
uniform vec3 u_shade;
uniform vec3 u_line;
out vec4 colour;
void main() {
  vec2 s = vec2(gl_FragCoord.x, u_size.y * u_px - gl_FragCoord.y) / u_px;
  vec2 at = u_look + u_back * ((s - u_mid) / u_k);
  vec4 lamp = lamps(vec3(at, 0.0), vec3(0.0, 0.0, 1.0));
  float px = 1.0 / (u_k * u_px);
  vec2 d = abs(fract(at / 160.0 + 0.5) - 0.5) * 160.0;
  float line = 1.0 - smoothstep(0.4 * px, 1.1 * px, min(d.x, d.y));
  float open = 1.0 - smoothstep(0.25, 0.62, length((s - u_mid) / u_size));
  float mark = line * 0.085 * open;
  float dark = u_dusk * 0.15 * (1.0 - clamp(lamp.a * 2.2, 0.0, 1.0));
  float pool = clamp(lamp.a * 0.42, 0.0, 0.6);
  vec3 col = u_line * mark + mix(u_line, u_shade, 0.25) * dark + lamp.rgb / max(lamp.a, 0.001) * pool;
  float a = clamp(mark + dark + pool, 0.0, 1.0);
  colour = vec4(col + grain(gl_FragCoord.xy) / 255.0 * a, a);
}`

/** A line of light over the model, from one place to another. */
export const ARC_VERTEX = `${HEAD}${SHARED}
layout(location = 0) in vec2 a_along;
layout(location = 1) in vec4 i_from;
layout(location = 2) in vec4 i_to;
out vec2 v_along;
flat out vec2 v_more;
vec3 on(float u) { return mix(i_from.xyz, i_to.xyz, u) + vec3(0.0, 0.0, i_from.w * 4.0 * u * (1.0 - u)); }
vec2 px(vec3 p) { vec2 g = u_plane * (p.xy - u_look); return u_k * vec2(g.x, g.y - u_up * p.z); }
void main() {
  float u = a_along.x;
  vec2 way = px(on(u + 0.01)) - px(on(u - 0.01));
  vec2 side = normalize(vec2(-way.y, way.x) + 1e-5) * a_along.y * 5.0;
  vec4 p = place(on(u));
  p.xy += vec2(side.x / u_size.x, -side.y / u_size.y) * 2.0;
  v_along = a_along;
  v_more = vec2(i_to.w, length(px(i_to.xyz) - px(i_from.xyz)));
  gl_Position = p;
}`

export const ARC_FRAGMENT = `${HEAD}${SHARED}
uniform vec3 u_sophia;
uniform float u_flow;
in vec2 v_along;
flat in vec2 v_more;
out vec4 colour;
void main() {
  float d = abs(v_along.y) * 5.0;
  float halo = exp(-d * d * 0.22) * 0.22;
  // What the record says goes to the sheet: a bead of light, and the next.
  float bead = (fract(v_along.x * max(1.0, v_more.y / 240.0) - u_time * 0.5) - 0.5) * 240.0;
  float near = u_flow * exp(-bead * bead * (bead > 0.0 ? 0.03 : 0.0022));
  float wide = 0.6 + 1.7 * near;
  float line = 1.0 - smoothstep(wide, wide + 0.9, d);
  float a = (line * (0.5 + 0.5 * near) + halo * (1.0 + 2.0 * near)) * step(v_along.x, v_more.x);
  a *= smoothstep(0.0, 0.04, v_along.x) * smoothstep(1.0, 0.97, v_along.x);
  a = clamp(a, 0.0, 1.0);
  colour = vec4(u_sophia * a, a);
}`

/** Sophia's light itself: a small glass sphere with its own glow. */
export const ORB_VERTEX = `${HEAD}${SHARED}
layout(location = 0) in vec2 a_unit;
uniform vec3 u_at;
uniform float u_round;
out vec2 v_unit;
void main() {
  v_unit = a_unit * 5.0;
  vec4 p = place(u_at);
  p.xy += a_unit * vec2(1.0, 1.0) * 5.0 * u_round / u_size * 2.0;
  p.z = -0.9;
  gl_Position = p;
}`

export const ORB_FRAGMENT = `${HEAD}${SHARED}
uniform vec3 u_sophia;
uniform float u_round;
uniform float u_there;
in vec2 v_unit;
out vec4 colour;
void main() {
  float d = length(v_unit);
  float aa = 1.0 / (u_round * u_px);
  float ball = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float halo = exp(-max(d - 0.9, 0.0) * 1.35) * 0.62 * (1.0 - smoothstep(3.6, 5.0, d));
  vec3 n = vec3(v_unit, sqrt(max(0.0, 1.0 - d * d)));
  float key = max(dot(n, normalize(vec3(-0.5, 0.62, 0.62))), 0.0);
  float rim = pow(1.0 - n.z, 2.2);
  vec3 deep = u_sophia * 0.72, pale = mix(u_sophia, vec3(1.0), 0.62);
  vec3 col = mix(deep, pale, smoothstep(-0.7, 0.9, v_unit.y * 0.55 - v_unit.x * 0.4 + 0.25));
  col = mix(col, vec3(1.0), pow(key, 26.0) * 0.95 + rim * 0.42);
  float a = max(ball, halo * (1.0 - ball)) * u_there;
  colour = vec4(mix(u_sophia, col, ball) * a, a);
}`
