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
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
float rounded(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
`

/** The window of the room as it falls on what is in it: three tall panes and the wall between, their edges a little soft. */
const PANES = `
uniform vec2 u_centre;
uniform float u_panes;
float bar(float x, float at, float half_, float soft) { return smoothstep(half_, half_ + soft, abs(x - at)); }
float panes(vec3 p) {
  vec2 way = normalize(u_sun.xy);
  vec2 q = p.xy - u_sun.xy * (p.z / u_sun.z) - u_centre;
  float u = dot(q, vec2(-way.y, way.x)), v = dot(q, way);
  // Two windows, each as tall as the room: what falls through them crosses the floor in two long slants.
  float x = abs(abs(u - 190.0) - 1010.0);
  float soft = 9.0 + 0.012 * abs(v) + 0.05 * max(p.z, 0.0);
  float open = 1.0 - smoothstep(560.0, 560.0 + 2.0 * soft, x);
  open *= smoothstep(9.0, 9.0 + soft, x);
  open *= smoothstep(13.0, 13.0 + soft, (0.5 - abs(fract(v / 1130.0 + 0.36) - 0.5)) * 1130.0);
  return open * (1.0 - smoothstep(1650.0, 1650.0 + 3.0 * soft, abs(v)));
}
`

/** The light on a point, and the room it is in. */
const LIGHT = `${SUN}${PANES}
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
/** Sophia's light: where it is, and how strong; and from how far it still gives half of that. */
uniform vec4 u_her;
uniform float u_reach;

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
  float q = dot(d, d) / (u_reach * u_reach);
  float near = 1.0 / (1.0 + q) * clamp(1.0 - q / 30.0, 0.0, 1.0);
  return mix(lin(u_sophia), vec3(1.0), 0.66) * u_her.w * near * reaches * (0.12 + 0.88 * max(dot(n, normalize(d)), 0.0)) * 2.1;
}
// While she works the room falls back into violet, so that where her light is is the brightest place in it.
vec3 room() { return mix(vec3(1.0), vec3(0.72, 0.69, 0.73), u_dusk); }
vec3 lightOn(vec4 seen, vec3 n, vec3 p) {
  float sun = seen.y * max(dot(n, u_sun), 0.0) * mix(1.0, 0.16 + 1.12 * panes(p), u_panes);
  return room() * (u_sky * seen.x + u_window * sun) + glows(seen.zw);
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
// How it leans in the air: how much higher it is a step to the right and a step nearer, each from its middle.
layout(location = 8) in vec4 i_lean;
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
  vec3 at = vec3(v_at.xy, v_at.z + dot(v_at.xy - i_box.xy, i_lean.xy));
  gl_Position = place(u_under > 0.5 ? vec3(at.xy, -at.z) : at);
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
  slot *= front * step(0.0, u) * step(u, 1.0) * smoothstep(-1.0, 0.0, v_seam.a);
  float lit = v_seam.a > 0.0 ? 1.0 - smoothstep(v_seam.a - fwidth(u), v_seam.a, u) : 0.0;
  vec3 light = lin(v_seam.rgb);
  float deep = 0.42 + 0.3 * smoothstep(0.64, 0.34, h);
  col = mix(col, mix(col * deep, light * 1.5 + 0.05, lit), slot);
  // What it gives off reaches the clay beside it.
  float past = max(u - v_seam.a, 0.0) * (x1 - x0) + abs(h - 0.48) * v_state.y;
  return col + front * step(0.001, v_seam.a) * (1.0 - slot) * light * 0.42 * exp(-past * 0.16);
}

// The first page of a report has its lines, to be told from afar for what it is; and from near, where its name isn't on it.
vec3 printed(vec3 col, vec3 n) {
  bool lined = v_form.w > 1.5;
  float far = lined ? 1.0 : 1.0 - smoothstep(0.46, 0.62, u_k);
  float size = lined ? v_box.z / 61.0 : 1.0;
  vec2 p = v_in + v_box.zw;
  float wide = 2.0 * v_box.z;
  float text = 0.0;
  for (int i = 0; i < 5; i++) {
    float y = (i == 0 ? 24.0 : 40.0 + float(i) * 17.0) * size;
    float to = i == 0 ? 0.74 : i == 4 ? 0.52 : 0.84;
    float d = rounded(p - vec2(0.13 * wide + 0.5 * (to - 0.13) * wide, y), vec2(0.5 * (to - 0.13) * wide, (i == 0 ? 5.0 : 2.6) * size), 2.0 * size);
    text = max(text, (1.0 - smoothstep(-0.6, 0.9, d * u_k * u_px)) * (i == 0 ? 0.62 : 0.3));
  }
  return mix(col, lin(v_side.rgb) * 0.62, text * far * step(0.99, n.z) * min(v_form.w, 1.0));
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
  // What comes up out of the floor, or goes back into it, is seen only over it.
  if (v_at.z < 0.0) discard;
  vec3 n = normalize(v_n);
  float h = clamp((v_at.z - v_state.x) / max(v_state.y, 0.01), 0.0, 1.0);
  vec3 to = normalize(eyeAt() - v_at);
  Here at = here(n, h);
  vec3 light = lightOn(at.seen, n, v_at) + her(v_at, n, at.reaches);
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
    float a = 0.3 * exp(-v_at.z / 26.0);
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
  float room = i_more.y > 1.5 ? i_rise.y * 1.8 : 34.0 + i_rise.z * 3.2;
  v_at = i_box.xy + a_unit * (i_box.zw + room) - u_sun.xy / u_sun.z * i_rise.z * 0.5;
  v_box = i_box;
  v_rise = i_rise;
  v_more = i_more;
  gl_Position = place(vec3(v_at, i_rise.x));
}`

export const FLOOR_FRAGMENT = `${HEAD}${SEEN}${SUN}
uniform vec3 u_shade;
uniform vec3 u_line;
uniform vec3 u_warm;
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
  // The light of what is lit falls on the floor around it, and is light: it adds more than it covers.
  if (v_more.y > 1.5) {
    float d = max(rounded(p, v_box.zw, v_more.x), 0.0) / v_rise.y;
    float a = v_rise.w * exp(-d * d * 2.2) * (1.0 - smoothstep(1.0, 1.7, d));
    colour = vec4((v_more.y > 2.5 ? u_warm : u_line) * a, a * 0.6);
    return;
  }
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
  vec3 col = lin(u_clay) * 0.9 * (lightOn(seen, n, vec3(v_box.xy + q, v_at.z - down)) + her(vec3(v_box.xy + q, v_at.z - down), n, hersAt(seenAt).x));
  // The lip nearest the eye catches the window.
  float lip = smoothstep(-2.6 * max(px, 0.6), 0.0, d) * smoothstep(0.1, 0.9, dot(normalize(p / v_box.zw + 1e-4), vec2(0.4, 0.92)));
  col += vec3(0.16) * lip * room();
  col = mix(col, lin(u_clay) * 0.93 * lightOn(floorsAt(v_at.xy), vec3(0.0, 0.0, 1.0), v_at), v_cut.w * 0.4);
  colour = vec4(shown(col) * a, a);
}`

/** The room itself: its floor, the window's light on that, and the air at the far end of it, where floor and wall are one. */
export const ROOM_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit, 0.0, 1.0); }`

export const ROOM_FRAGMENT = `${HEAD}${SEEN}${SUN}${PANES}
uniform vec4 u_her;
uniform float u_reach;
uniform vec3 u_sophia;
uniform vec3 u_shade;
/** The air over the room and at its far end, its floor, and what the window gives. */
uniform vec3 u_high;
uniform vec3 u_low;
uniform vec3 u_floor;
uniform vec3 u_sunlit;
out vec4 colour;

vec3 air(vec3 way) {
  float up = clamp(way.z / 0.5, 0.0, 1.0);
  vec3 col = mix(u_low, u_high, 1.0 - pow(1.0 - up, 1.7));
  float towards = max(dot(normalize(way.xy), normalize(u_sun.xy)), 0.0);
  return mix(col, u_sunlit, pow(towards, 5.0) * exp(-up * 2.6) * 0.62);
}
void main() {
  vec2 s = vec2(gl_FragCoord.x, u_size.y * u_px - gl_FragCoord.y) / u_px - u_mid;
  vec3 right = vec3(u_plane[0].x, u_plane[1].x, 0.0), up = vec3(-u_plane[0].y, -u_plane[1].y, u_up);
  vec3 eye = u_eye / u_lens;
  vec3 way = (right * s.x - up * s.y) / u_k - eye;
  vec3 to = normalize(way);
  vec3 col = air(vec3(to.xy, abs(to.z)));
  if (way.z < -1e-3) {
    float t = eye.z / -way.z;
    vec2 at = u_look + eye.xy + way.xy * t;
    // Toward the person the floor goes into the light of the day: what they read stands on it.
    float from = length(s) / u_size.y, near = s.y / u_size.y;
    vec3 ground = mix(u_floor, u_low, 0.72 * smoothstep(0.08, 0.62, near));
    vec2 cell = at / 160.0;
    vec2 px = fwidth(cell);
    vec2 d = abs(fract(cell + 0.5) - 0.5);
    vec2 lines = (1.0 - smoothstep(0.4 * px, 1.2 * px, d)) * (1.0 - smoothstep(0.08, 0.3, px));
    ground = mix(ground, u_shade, max(lines.x, lines.y) * 0.06 * (1.0 - smoothstep(0.16, 0.5, from)));
    // The window on the floor, and what of the room the floor gives back: more, the flatter it is looked along.
    ground = mix(ground, u_sunlit, panes(vec3(at, 0.0)) * u_panes * 0.92);
    ground = mix(ground, col, 0.1 + 0.62 * pow(1.0 - abs(to.z), 5.0));
    vec3 off = vec3(at, 0.0) - u_her.xyz;
    float pool = u_her.w * 1.0 / (1.0 + dot(off, off) / (u_reach * u_reach)) * (0.2 + 0.8 * clamp(u_her.z / length(off), 0.0, 1.0));
    ground = mix(ground, u_shade, u_dusk * 0.16 * (1.0 - clamp(pool * 2.4, 0.0, 1.0)));
    ground = mix(ground, mix(u_sophia, vec3(1.0), 0.7), clamp(pool, 0.0, 1.0) * 0.4);
    col = mix(ground, col, 1.0 - exp(-max(t - 1.15, 0.0) * 0.72));
  }
  colour = vec4(clamp(col + grain(gl_FragCoord.xy) / 200.0, 0.0, 1.0), 1.0);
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
uniform vec3 u_orb;
uniform float u_round;
out vec2 v_unit;
void main() {
  v_unit = a_unit * 5.0;
  vec4 p = place(u_orb);
  p.xy += a_unit * 5.0 * u_round / u_size * 2.0 * p.w;
  gl_Position = p;
}`

export const ORB_FRAGMENT = `${HEAD}${SEEN}
uniform vec3 u_sophia;
uniform float u_round;
uniform float u_there;
in vec2 v_unit;
out vec4 colour;

// What a place in the glass gives off: the clouds she has at heart, which drift, thicker toward the light they gather.
float cloud(vec3 q) {
  float t = u_time * 0.55;
  vec3 w = q * 2.3 + vec3(0.0, t * 0.6, -t * 0.4);
  w += 0.9 * sin(w.yzx * 1.3 + t) + 0.45 * sin(w.zxy * 2.6 - t * 1.4);
  float thick = smoothstep(-0.15, 0.95, sin(w.x) * 0.5 + sin(w.y + 0.8) * 0.35 + sin(w.z * 1.2) * 0.3);
  vec3 off = q - vec3(0.16, -0.16, 0.0);
  return thick * exp(-dot(off, off) * 2.6);
}
// The window, as so small a ball shows it: one soft light where she is turned to it.
float shine(vec3 n) {
  vec2 at = (n.xy - vec2(-0.40, 0.50)) * mat2(0.88, 0.47, -0.47, 0.88);
  return exp(-pow(length(at / vec2(0.21, 0.11)), 2.6));
}
void main() {
  float d = length(v_unit);
  float aa = 1.0 / (u_round * u_px);
  float ball = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float halo = exp(-max(d - 0.9, 0.0) * 1.35) * 0.72 * (1.0 - smoothstep(3.6, 5.0, d));
  vec3 n = vec3(v_unit, sqrt(max(0.0, 1.0 - d * d)));
  vec3 way = refract(vec3(0.0, 0.0, -1.0), n, 0.8);
  float far = -2.0 * dot(n, way);
  float seen = 0.0;
  const int STEPS = 10;
  for (int i = 0; i < STEPS; i++) seen += cloud(n + way * far * (float(i) + 0.5) / float(STEPS)) * far / float(STEPS);
  vec3 deep = u_sophia * vec3(0.84, 0.60, 0.96), bright = vec3(0.92, 0.87, 1.0);
  float day = smoothstep(-1.0, 1.2, n.y * 0.6 - n.x * 0.4) * 0.22;
  // Light gathers at the side away from the window, as it does in a ball of glass.
  float gathers = pow(max(dot(n, normalize(vec3(0.5, -0.72, 0.35))), 0.0), 3.0) * 0.42;
  vec3 col = mix(deep, bright, clamp(day + gathers + seen * 2.1, 0.0, 0.96));
  float edge = 1.0 - n.z;
  col = mix(col, deep, smoothstep(0.35, 0.8, edge) * 0.7);
  col = mix(col, vec3(0.93, 0.90, 1.0), smoothstep(0.80, 0.97, edge) * 0.62);
  col = mix(col, vec3(1.0), clamp(shine(n), 0.0, 1.0) * 0.96);
  // What it gives the air around it is light: it takes less of what is behind than it adds.
  vec4 air = vec4(mix(u_sophia, vec3(1.0), 0.45) * 0.85, 0.7) * halo;
  colour = mix(air, vec4(col, 1.0), ball) * u_there;
}`
