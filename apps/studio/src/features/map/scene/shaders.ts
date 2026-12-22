// How the model is drawn (docs/plans/project-map.md): glazed porcelain for what is done, resin lit from inside for what is
// under way or waits on this person, paper for reports, on bases of fired clay with a place cut in them for work not
// started. The light on them is worked out beforehand (light.ts); here each point is looked at from the eye. Places are in
// the map's units with heights over the ground; the last step to the screen is the camera's (../camera.ts), so words and
// solids agree.
import { SUN } from './light-shaders.ts'

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`

/** The camera, the same for every part. */
const SEEN = `
uniform vec2 u_size;
uniform vec2 u_mid;
uniform vec2 u_look;
uniform float u_k;
uniform mat2 u_plane;
uniform float u_up;
/** The way to the eye, and what part of its distance a unit is. */
uniform vec3 u_eye;
uniform float u_lens;
uniform float u_px;
uniform float u_dusk;
uniform float u_time;

// How far off a point is: 1 for the place looked at.
float away(vec3 p) { return max(0.12, 1.0 - u_lens * dot(u_eye, vec3(p.xy - u_look, p.z))); }
vec2 flat2(vec3 p) { vec2 g = u_plane * (p.xy - u_look); return u_k * vec2(g.x, g.y - u_up * p.z); }
const float NEAR = 0.1, FAR = 6.0;
vec4 place(vec3 p) {
  float w = away(p);
  vec2 s = u_mid * w + flat2(p);
  return vec4(s.x / u_size.x * 2.0 - w, w - s.y / u_size.y * 2.0, ((FAR + NEAR) * w - 2.0 * FAR * NEAR) / (FAR - NEAR), w);
}
// What of a floor at a height is under a point of the screen, from the middle of it.
vec2 floorAt(vec2 s, float z) {
  vec2 e = u_eye.xy * u_lens;
  mat2 m = mat2(u_k * u_plane[0] + s * e.x, u_k * u_plane[1] + s * e.y);
  return u_look + inverse(m) * (s * (1.0 - u_lens * u_eye.z * z) + vec2(0.0, u_k * u_up * z));
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
float rounded(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
`

/** The light on a point, and the room it is in. */
const LIGHT = `${SUN}
uniform sampler2D u_floors;
uniform sampler2D u_tops;
uniform sampler2D u_hers;
uniform vec4 u_region;
/** The same, finer, of the part looked at from near: where that is, and how surely it is known. */
uniform sampler2D u_nearFloors;
uniform sampler2D u_nearTops;
uniform sampler2D u_nearHers;
uniform vec4 u_near;
uniform float u_sure;
uniform vec3 u_sophia;
uniform vec3 u_you;
/** Sophia's light: where it is, and how strong. */
uniform vec4 u_her;

vec3 lin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
// What is brighter than paper goes to white softly.
vec3 shown(vec3 c) {
  vec3 over = 0.74 + 0.26 * (1.0 - exp(-(c - 0.74) / 0.26));
  return pow(max(mix(c, over, step(0.74, c)), 0.0), vec3(1.0 / 2.2)) + grain(gl_FragCoord.xy) / 130.0;
}
/** What the window gives and what the rest of the room does, at this hour; and how much the lit pieces tell. */
uniform vec3 u_window;
uniform vec3 u_sky;
uniform float u_lamps;

// The light at a place on the map: from the finer picture where there is one, out of the other at its edges.
vec4 pictured(sampler2D whole, sampler2D near, vec2 p) {
  vec4 all = textureLod(whole, (p - u_region.xy) / u_region.zw, 0.0);
  vec2 q = p - u_near.xy, edge = min(q, u_near.zw - q);
  float close = u_sure * smoothstep(0.0, 14.0, min(edge.x, edge.y));
  return close > 0.0 ? mix(all, textureLod(near, q / u_near.zw, 0.0), close) : all;
}
vec4 floorsAt(vec2 p) { return pictured(u_floors, u_nearFloors, p); }
vec4 topsAt(vec2 p) { return pictured(u_tops, u_nearTops, p); }
vec2 hersAt(vec2 p) { return pictured(u_hers, u_nearHers, p).xy; }
// What the lit pieces give off, and Sophia's light where it reaches.
vec3 glows(vec2 violetWarm) {
  return (lin(u_sophia) * violetWarm.x * 4.4 + lin(u_you) * violetWarm.y * 2.7) * (u_lamps + 0.5 * u_dusk);
}
vec3 her(vec3 p, vec3 n, float reaches) {
  vec3 d = u_her.xyz - p;
  float q = dot(d, d);
  float near = 1.0 / (1.0 + q / 16000.0) * clamp(1.0 - q / 490000.0, 0.0, 1.0);
  return mix(lin(u_sophia), vec3(1.0), 0.66) * u_her.w * near * reaches * (0.12 + 0.88 * max(dot(n, normalize(d)), 0.0)) * 2.1;
}
// While she works the room falls back into violet, so that where her light is is the brightest place in it.
vec3 room() { return mix(vec3(1.0), vec3(0.56, 0.515, 0.74), u_dusk); }
vec3 lightOn(vec4 seen, vec3 n) {
  return room() * (u_sky * seen.x + u_window * seen.y * max(dot(n, u_sun), 0.0)) + glows(seen.zw);
}

// What a polished surface sees of the room: the window with its bars, wide and high at the far side of the table, and a
// long pale wall to the right.
vec3 studio(vec3 way, float rough) {
  float up = way.z * 0.5 + 0.5;
  vec3 col = mix(vec3(0.42, 0.40, 0.50), vec3(0.80, 0.79, 0.88), smoothstep(0.35, 1.0, up));
  const vec3 GLASS = normalize(vec3(-0.06, -0.66, 0.75));
  vec3 across = normalize(cross(GLASS, vec3(0.0, 0.0, 1.0)));
  vec3 upright = cross(across, GLASS);
  float ahead = dot(way, GLASS);
  if (ahead > 0.05) {
    vec2 at = vec2(dot(way, across), dot(way, upright)) / ahead;
    float soft = 0.02 + rough * 0.6;
    float pane = 1.0 - smoothstep(-soft, soft, rounded(at, vec2(0.74, 0.27), 0.02));
    float bars = smoothstep(0.012, 0.012 + soft, min(abs(fract(at.x / 0.37 + 0.5) - 0.5) * 0.37, abs(at.y)));
    col += vec3(3.1, 2.95, 2.8) * pane * mix(1.0, bars, 1.0 - min(1.0, rough * 5.0)) * (1.0 - 0.45 * rough);
  }
  float wall = smoothstep(0.25, 0.8, way.x) * (1.0 - smoothstep(0.2, 0.75, way.z));
  return col + vec3(0.36, 0.34, 0.46) * wall;
}
vec3 eyeAt() { return vec3(u_look, 0.0) + u_eye / u_lens; }
float mirror(float facing) { return 0.065 + 0.935 * pow(1.0 - clamp(facing, 0.0, 1.0), 5.0); }
`

export const SOLID_VERTEX = `${HEAD}${SEEN}
layout(location = 0) in vec4 a_corner;
layout(location = 1) in vec4 a_ring;
layout(location = 2) in vec4 i_box;
layout(location = 3) in vec4 i_form;
layout(location = 4) in vec4 i_state;
layout(location = 5) in vec4 i_top;
layout(location = 6) in vec4 i_side;
layout(location = 7) in vec4 i_seam;
uniform float u_under;
out vec3 v_at;
out vec3 v_n;
out vec2 v_in;
flat out vec4 v_box;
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
  mat2 turn = mat2(cos(i_form.z), sin(i_form.z), -sin(i_form.z), cos(i_form.z));
  v_at = vec3(i_box.xy + turn * in2, z);
  v_n = vec3(turn * a_corner.zw * sqrt(max(0.0, 1.0 - a_ring.w * a_ring.w)), a_ring.w);
  v_in = in2;
  v_box = vec4(i_box.xy, hold);
  v_form = i_form;
  v_state = i_state;
  v_top = i_top;
  v_side = i_side;
  v_seam = i_seam;
  gl_Position = place(u_under > 0.5 ? vec3(v_at.xy, -v_at.z) : v_at);
}`

export const SOLID_FRAGMENT = `${HEAD}${SEEN}${LIGHT}
in vec3 v_at;
in vec3 v_n;
in vec2 v_in;
flat in vec4 v_box;
flat in vec4 v_form;
flat in vec4 v_state;
flat in vec4 v_top;
flat in vec4 v_side;
flat in vec4 v_seam;
uniform float u_under;
out vec4 colour;

// The light on a solid here: a top has its own, a wall what is at its foot and more of the room the higher it is.
struct Here { vec4 seen; float reaches; };
Here here(vec3 n, float h) {
  vec2 held = v_box.xy + clamp(v_at.xy - v_box.xy, -v_box.zw + 2.0, v_box.zw - 2.0);
  bool base = v_side.a < 0.5;
  vec2 hers = hersAt(held);
  Here up = Here(base ? floorsAt(held) : topsAt(held), base ? hers.x : hers.y);
  if (n.z > 0.98) return up;
  Here side;
  if (base) side = Here(vec4(0.62 + 0.2 * h, 1.0, 0.0, 0.0), 0.7);
  else {
    vec2 foot = v_at.xy + n.xy * 4.5;
    vec4 a = floorsAt(foot), b = floorsAt(v_at.xy + n.xy * 13.0);
    float lifted = clamp((v_state.x - 46.0) / 24.0, 0.0, 1.0);
    vec4 low = mix(a * vec4(0.62, 1.0, 1.1, 1.1), vec4(0.6, 1.0, 0.0, 0.0), lifted);
    side = Here(mix(low, vec4(max(b.x, 0.7) * 0.82, max(b.y, 0.6), b.zw * 0.5), h * 0.75), mix(hersAt(foot).x, 1.0, 0.4 * h));
  }
  float t = smoothstep(0.12, 0.92, n.z);
  return Here(mix(side.seen, up.seen, t), mix(side.reaches, up.reaches, t));
}

// The front edge of a base holds its goal's progress: a channel cut in it, with light as far as the goal is done.
vec3 progress(vec3 col, vec3 n, float h) {
  float x0 = -v_box.z + v_form.x, x1 = v_box.z - v_form.x;
  float u = (v_in.x - x0) / (x1 - x0);
  float soft = fwidth(h) * 0.8;
  float slot = smoothstep(0.32 - soft, 0.32 + soft, h) * (1.0 - smoothstep(0.64 - soft, 0.64 + soft, h));
  float front = step(0.95, n.y);
  slot *= front * step(0.0, u) * step(u, 1.0);
  float lit = v_seam.a > 0.0 ? 1.0 - smoothstep(v_seam.a - fwidth(u), v_seam.a, u) : 0.0;
  vec3 light = lin(v_seam.rgb);
  float deep = 0.42 + 0.3 * smoothstep(0.64, 0.34, h);
  col = mix(col, mix(col * deep, light * 1.5 + 0.05, lit), slot);
  // What it gives off reaches the clay beside it.
  float past = max(u - v_seam.a, 0.0) * (x1 - x0) + abs(h - 0.48) * v_state.y;
  return col + front * step(0.001, v_seam.a) * (1.0 - slot) * light * 0.42 * exp(-past * 0.16);
}

// The first page of a report has its lines, to be told from afar for what it is.
vec3 printed(vec3 col, vec3 n) {
  float far = 1.0 - smoothstep(0.46, 0.62, u_k);
  vec2 p = v_in + v_box.zw;
  float wide = 2.0 * v_box.z;
  float text = 0.0;
  for (int i = 0; i < 5; i++) {
    float y = i == 0 ? 24.0 : 40.0 + float(i) * 17.0;
    float to = i == 0 ? 0.74 : i == 4 ? 0.52 : 0.84;
    float d = rounded(p - vec2(0.13 * wide + 0.5 * (to - 0.13) * wide, y), vec2(0.5 * (to - 0.13) * wide, i == 0 ? 5.0 : 2.6), 2.0);
    text = max(text, (1.0 - smoothstep(-0.6, 0.9, d * u_k * u_px)) * (i == 0 ? 0.62 : 0.3));
  }
  return mix(col, lin(v_side.rgb) * 0.62, text * far * step(0.99, n.z) * v_form.w);
}

// Resin: the light in it is at its foot, and is seen through it from wherever the eye is.
vec3 resin(vec3 n, vec3 to, float h, vec3 light) {
  vec3 own = lin(v_seam.rgb), pale = lin(v_top.rgb);
  vec3 in3 = refract(-to, n, 0.72);
  float deep = max(v_at.z - v_state.x - 1.0, 0.5) / max(-in3.z, 0.25);
  vec2 foot = v_in + in3.xy * min(deep, 46.0);
  float core = 1.0 - smoothstep(-5.0, 4.0, rounded(foot, v_box.zw - 13.0, max(v_form.x - 5.0, 3.0)));
  float edge = smoothstep(-9.0, 0.0, rounded(v_in, v_box.zw, v_form.x));
  float wall = 1.0 - smoothstep(0.1, 0.7, n.z);
  vec3 body = mix(mix(pale, own, mix(0.42, 0.1, core)), own, wall * (0.94 - 0.5 * h));
  vec3 col = body * (light * 0.6 + 0.34);
  col += mix(own, pale, 0.72) * core * (0.24 + 0.5 * wall * (1.0 - h));
  return col + mix(own, vec3(1.0), 0.5) * edge * (1.0 - wall) * 0.2;
}

void main() {
  vec3 n = normalize(v_n);
  float h = clamp((v_at.z - v_state.x) / max(v_state.y, 0.01), 0.0, 1.0);
  vec3 to = normalize(eyeAt() - v_at);
  Here at = here(n, h);
  vec3 light = lightOn(at.seen, n) + her(v_at, n, at.reaches);
  bool base = v_side.a < 0.5, paper = v_side.a > 1.5;
  float wall = 1.0 - smoothstep(0.0, 0.5, n.z);
  vec3 stuff = lin(mix(v_top.rgb, v_side.rgb, wall * (paper ? 0.1 : 0.3))) * (base ? 0.93 : paper ? 1.0 : 0.96);
  vec3 col = stuff * light;
  float lit = base ? 0.0 : clamp(v_seam.a, 0.0, 1.0) * (paper ? 0.5 : 1.0);
  if (lit > 0.0) col = mix(col, resin(n, to, h, light), lit);
  if (base) col = progress(col, n, h);
  if (paper) col = printed(col, n);
  // Glaze and resin are polished, clay a little, paper not at all.
  float rough = base ? 0.5 : 0.07;
  float polish = paper ? 0.0 : base ? 0.5 : 1.0;
  if (polish > 0.0) {
    vec3 back = reflect(-to, n);
    float open = mix(0.35, 1.0, smoothstep(0.1, 0.95, at.seen.x));
    col += studio(back, rough) * mirror(dot(n, to)) * polish * open * room() * (1.0 - 0.6 * v_state.w);
  }
  // Stepped back, a piece is clay like the base it stands on.
  vec3 clay = lin(vec3(0.955, 0.945, 0.98)) * 0.93 * light;
  col = mix(col, clay, v_state.w * 0.66 * (base ? 0.4 : 1.0));
  if (u_under > 0.5) {
    float a = 0.2 * exp(-v_at.z / 15.0);
    colour = vec4(shown(col) * a, a);
    return;
  }
  colour = vec4(clamp(shown(col), 0.0, 1.0), 1.0);
}`

/** The shadow of a base on the table, or, before there is any, the outline of where a goal will stand. */
export const FLOOR_VERTEX = `${HEAD}${SEEN}${SUN}
layout(location = 0) in vec2 a_unit;
layout(location = 1) in vec4 i_box;
layout(location = 2) in vec4 i_rise;
layout(location = 3) in vec4 i_more;
out vec2 v_at;
flat out vec4 v_box;
flat out vec4 v_rise;
flat out vec4 v_more;
void main() {
  float room = 34.0 + i_rise.z * 3.2;
  v_at = i_box.xy + a_unit * (i_box.zw + room) - u_sun.xy / u_sun.z * i_rise.z * 0.5;
  v_box = i_box;
  v_rise = i_rise;
  v_more = i_more;
  gl_Position = place(vec3(v_at, i_rise.x));
}`

export const FLOOR_FRAGMENT = `${HEAD}${SEEN}${SUN}
uniform vec3 u_shade;
uniform vec3 u_line;
in vec2 v_at;
flat in vec4 v_box;
flat in vec4 v_rise;
flat in vec4 v_more;
out vec4 colour;

float cover(vec2 p, vec2 size, float r, float soft) {
  float d = rounded(p, size, r) / soft;
  return 1.0 - smoothstep(-1.0, 1.0, d);
}
// The window is wide: the higher the edge that casts it, the softer the shadow; and under it all, what the sky can't reach.
float shadow(vec2 p) {
  float all = 0.0;
  for (int i = 0; i < 8; i++) {
    float z = mix(v_rise.y, v_rise.z, float(i) / 7.0);
    all = max(all, cover(p + u_sun.xy / u_sun.z * z, v_box.zw, v_more.x + z * 0.3, 2.0 + z * 0.62) * (1.0 - 0.006 * z));
  }
  float close = cover(p, v_box.zw + 3.0, v_more.x + 8.0, 26.0);
  return (all * 0.66 + close * 0.42) * v_rise.w;
}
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
  bool drawn = v_more.y > 0.5;
  float a = drawn ? outline(p) : shadow(p);
  colour = vec4((drawn ? u_line : u_shade) * a, a);
}`

/** A place cut in a base for work not started: looked into from the eye, wall and floor. */
export const PLACE_VERTEX = `${HEAD}${SEEN}
layout(location = 0) in vec2 a_unit;
layout(location = 1) in vec4 i_box;
layout(location = 2) in vec4 i_cut;
out vec3 v_at;
flat out vec4 v_box;
flat out vec4 v_cut;
void main() {
  v_box = i_box;
  v_cut = i_cut;
  v_at = vec3(i_box.xy + a_unit * (i_box.zw + 3.0), i_cut.x);
  gl_Position = place(v_at + vec3(0.0, 0.0, 0.06));
}`

export const PLACE_FRAGMENT = `${HEAD}${SEEN}${LIGHT}
uniform vec3 u_clay;
in vec3 v_at;
flat in vec4 v_box;
flat in vec4 v_cut;
out vec4 colour;
void main() {
  float r = v_cut.z, deep = v_cut.y;
  vec2 p = v_at.xy - v_box.xy;
  float d = rounded(p, v_box.zw, r);
  float px = fwidth(d);
  float a = 1.0 - smoothstep(-px, 0.0, d);
  if (deep < 0.05) discard;
  vec3 to = normalize(eyeAt() - v_at);
  vec2 way = -to.xy / to.z;
  // Down the line from the eye until it meets a wall, or the floor.
  float low = 0.0, high = deep;
  bool floored = rounded(p + way * deep, v_box.zw, r) < 0.0;
  if (!floored)
    for (int i = 0; i < 7; i++) {
      float half_ = 0.5 * (low + high);
      if (rounded(p + way * half_, v_box.zw, r) < 0.0) low = half_;
      else high = half_;
    }
  float down = floored ? deep : low;
  vec2 q = p + way * down;
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (!floored) {
    vec2 e = vec2(0.4, 0.0);
    n = -normalize(vec3(
      rounded(q + e.xy, v_box.zw, r) - rounded(q - e.xy, v_box.zw, r),
      rounded(q + e.yx, v_box.zw, r) - rounded(q - e.yx, v_box.zw, r), 0.0));
  }
  vec2 seenAt = v_box.xy + clamp(q + n.xy * 3.0, -v_box.zw + 2.5, v_box.zw - 2.5);
  vec4 seen = floorsAt(seenAt);
  float fall = 1.0 - down / deep;
  if (!floored) seen = vec4(mix(seen.x * 0.7, 0.72, fall), mix(seen.y, 1.0, fall), seen.zw * 0.7);
  vec3 col = lin(u_clay) * 0.9 * (lightOn(seen, n) + her(vec3(v_box.xy + q, v_at.z - down), n, hersAt(seenAt).x));
  // The lip nearest the eye catches the window.
  float lip = smoothstep(-2.6 * max(px, 0.6), 0.0, d) * smoothstep(0.1, 0.9, dot(normalize(p / v_box.zw + 1e-4), vec2(0.4, 0.92)));
  col += vec3(0.16) * lip * room();
  col = mix(col, lin(u_clay) * 0.93 * lightOn(floorsAt(v_at.xy), vec3(0.0, 0.0, 1.0)), v_cut.w * 0.4);
  colour = vec4(shown(col) * a, a);
}`

/** The table under it all: a fine survey grid, and Sophia's light where it falls. */
export const TABLE_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit, 0.0, 1.0); }`

export const TABLE_FRAGMENT = `${HEAD}${SEEN}
uniform vec4 u_her;
uniform vec3 u_shade;
uniform vec3 u_line;
uniform float u_evening;
out vec4 colour;
void main() {
  vec2 s = vec2(gl_FragCoord.x, u_size.y * u_px - gl_FragCoord.y) / u_px;
  vec2 at = floorAt(s - u_mid, 0.0);
  vec2 cell = at / 160.0;
  vec2 px = fwidth(cell);
  vec2 d = abs(fract(cell + 0.5) - 0.5);
  vec2 lines = (1.0 - smoothstep(0.4 * px, 1.2 * px, d)) * (1.0 - smoothstep(0.08, 0.3, px));
  float open = 1.0 - smoothstep(0.2, 0.62, length((s - u_mid) / u_size));
  float mark = max(lines.x, lines.y) * 0.075 * open;
  float far = dot(u_her.xy - at, u_her.xy - at);
  float pool = u_her.w * 0.5 / (1.0 + far / 26000.0) * clamp(1.0 - far / 420000.0, 0.0, 1.0);
  float dark = max(u_dusk * 0.24, u_evening * 0.13) * (1.0 - clamp(pool * 2.4, 0.0, 1.0));
  vec3 col = u_line * mark + mix(u_line, u_shade, 0.3) * dark + mix(u_line, vec3(1.0), 0.5) * pool;
  float a = clamp(mark + dark + pool, 0.0, 1.0);
  colour = vec4(min(col, vec3(a)) + grain(gl_FragCoord.xy) / 255.0 * a, a);
}`

/** A line of light over the model, from one place to another. */
export const ARC_VERTEX = `${HEAD}${SEEN}
layout(location = 0) in vec2 a_along;
layout(location = 1) in vec4 i_from;
layout(location = 2) in vec4 i_to;
out vec2 v_along;
flat out vec2 v_more;
out float v_run;
vec3 on(float u) { return mix(i_from.xyz, i_to.xyz, u) + vec3(0.0, 0.0, i_from.w * 4.0 * u * (1.0 - u)); }
vec2 px(vec3 p) { return flat2(p) / away(p); }
void main() {
  float u = a_along.x;
  vec2 way = px(on(u + 0.01)) - px(on(u - 0.01));
  vec2 side = normalize(vec2(-way.y, way.x) + 1e-5) * a_along.y * 5.0;
  vec4 p = place(on(u));
  p.xy += vec2(side.x / u_size.x, -side.y / u_size.y) * 2.0 * p.w;
  v_along = a_along;
  // How many pixels a whole thread would be at the pace it has here: near an end, how far off that end is.
  v_run = length(way) * 50.0;
  v_more = vec2(i_to.w, length(px(i_to.xyz) - px(i_from.xyz)));
  gl_Position = p;
}`

export const ARC_FRAGMENT = `${HEAD}${SEEN}
uniform vec3 u_sophia;
uniform float u_flow;
uniform float u_there;
in vec2 v_along;
in float v_run;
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
  // It is joined at each end: a small ball on the edge of what it leaves, and of what it comes to once it is there.
  vec2 from = vec2(v_along.x * v_run - 4.5, d);
  vec2 to = vec2((1.0 - v_along.x) * v_run - 4.5, d);
  a = max(a, 1.0 - smoothstep(3.0, 4.2, length(from)));
  a = max(a, (1.0 - smoothstep(3.0, 4.2, length(to))) * step(0.999, v_more.x));
  a = clamp(a, 0.0, 1.0) * u_there;
  colour = vec4(u_sophia * a, a);
}`

/** Sophia's light itself: a small ball of glass with light turning in it, and the window of the room on it. */
export const ORB_VERTEX = `${HEAD}${SEEN}
layout(location = 0) in vec2 a_unit;
uniform vec4 u_her;
uniform float u_round;
out vec2 v_unit;
void main() {
  v_unit = a_unit * 5.0;
  vec4 p = place(u_her.xyz);
  p.xy += a_unit * 5.0 * u_round / u_size * 2.0 * p.w;
  gl_Position = p;
}`

export const ORB_FRAGMENT = `${HEAD}${SEEN}
uniform vec3 u_sophia;
uniform float u_round;
uniform float u_there;
in vec2 v_unit;
out vec4 colour;

// What a place in the glass gives off: three bands of light wound round an axis that leans, and the threads and the heart
// that are brighter than they are.
vec2 inside(vec3 q) {
  const mat3 LEAN = mat3(0.96, 0.12, 0.25, -0.02, 0.93, -0.37, -0.28, 0.35, 0.90);
  q = LEAN * q;
  float r = length(q.xz), turn = 3.0 * atan(q.z, q.x) + q.y * 3.4 - u_time * 1.7;
  float held = exp(-pow((r - 0.52) / 0.2, 2.0)) * smoothstep(0.98, 0.3, abs(q.y));
  float threads = pow(0.5 + 0.5 * cos(turn - 1.6), 30.0) * held * 1.6;
  return vec2(pow(0.5 + 0.5 * cos(turn), 6.0) * held, threads + exp(-dot(q, q) * 26.0) * 1.5);
}
// The window of the room, as a ball shows it: small, bowed, with its bar.
float window(vec3 n) {
  vec3 way = reflect(vec3(0.0, 0.0, -1.0), n);
  vec2 at = vec2(way.x + 0.54, way.y - 0.68) * mat2(0.94, 0.34, -0.34, 0.94);
  float soft = 0.05 + 1.2 / (u_round * u_px);
  float pane = (1.0 - smoothstep(0.19, 0.19 + soft, abs(at.x))) * (1.0 - smoothstep(0.13, 0.13 + soft, abs(at.y)));
  return pane * (0.55 + 0.45 * smoothstep(0.0, soft, abs(at.x)));
}
void main() {
  float d = length(v_unit);
  float aa = 1.0 / (u_round * u_px);
  float ball = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float halo = exp(-max(d - 0.9, 0.0) * 1.35) * 0.72 * (1.0 - smoothstep(3.6, 5.0, d));
  vec3 n = vec3(v_unit, sqrt(max(0.0, 1.0 - d * d)));
  vec3 way = refract(vec3(0.0, 0.0, -1.0), n, 0.8);
  float far = -2.0 * dot(n, way);
  vec2 seen = vec2(0.0);
  const int STEPS = 14;
  for (int i = 0; i < STEPS; i++) seen += inside(n + way * far * (float(i) + 0.5) / float(STEPS)) * far / float(STEPS);
  vec3 deep = u_sophia * vec3(0.72, 0.55, 1.02), bright = mix(u_sophia, vec3(0.80, 0.70, 1.0), 0.75);
  float day = smoothstep(-1.0, 1.1, n.y * 0.75 - n.x * 0.5) * 0.45;
  // Light gathers at the side away from the window, as it does in a ball of glass.
  float gathers = pow(max(dot(n, normalize(vec3(0.55, -0.7, 0.3))), 0.0), 4.0) * 0.5;
  vec3 col = mix(deep, bright, clamp(day + gathers + seen.x * 1.5, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(seen.y * 1.1 + pow(1.0 - n.z, 3.0) * 0.45 + window(n) * 0.92, 0.0, 1.0));
  // What it gives the air around it is light: it takes less of what is behind than it adds.
  vec4 air = vec4(mix(u_sophia, vec3(1.0), 0.45) * 0.85, 0.7) * halo;
  colour = mix(air, vec4(col, 1.0), ball) * u_there;
}`
