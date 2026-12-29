// How the model is drawn (docs/plans/project-map.md): glazed porcelain for what is done, resin lit from inside for what is
// under way or waits on this person, paper for reports. The light on them is worked out beforehand (light.ts); here each point is looked at from the eye. Places are in
// the map's units with heights over the ground; the last step to the screen is the camera's (../camera.ts), so words and
// solids agree.
import { SUN } from './light-shaders.ts'

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
`

/** The camera, the same for every part. */
export const SEEN = `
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
/** How far it is into the night, 0…1. */
uniform float u_dark;

// How far off a point is: 1 for the place looked at.
float away(vec3 p) { return max(0.12, 1.0 - u_lens * dot(u_eye, vec3(p.xy - u_look, p.z))); }
vec2 flat2(vec3 p) { vec2 g = u_plane * (p.xy - u_look); return u_k * vec2(g.x, g.y - u_up * p.z); }
const float NEAR = 0.04, FAR = 6.0;
vec4 place(vec3 p) {
  float w = away(p);
  vec2 s = u_mid * w + flat2(p);
  return vec4(s.x / u_size.x * 2.0 - w, w - s.y / u_size.y * 2.0, ((FAR + NEAR) * w - 2.0 * FAR * NEAR) / (FAR - NEAR), w);
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
// How what waits breathes, each in its own time: the piece and its light on the floor alike.
float breath(vec2 whose) { return 1.0 + 0.22 * sin(u_time * 1.35 + dot(whose, vec2(0.013, 0.017))); }
float rounded(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
`

/** What goes under the head or the foot of the page goes out before it gets there: a list is longer than the window. */
const SIGHT = `
uniform vec2 u_sight;
float sight() {
  float y = u_size.y - gl_FragCoord.y / u_px;
  return smoothstep(u_sight.x - 14.0, u_sight.x + 10.0, y) * (1.0 - smoothstep(u_sight.y - 10.0, u_sight.y + 14.0, y));
}
`

/** The window of the room as it falls on what is in it: three tall panes and the wall between, their edges a little soft. */
const PANES = `
uniform float u_panes;
float bar(float x, float at, float half_, float soft) { return smoothstep(half_, half_ + soft, abs(x - at)); }
float panes(vec3 p) {
  vec2 way = normalize(u_sun.xy);
  vec2 q = p.xy - u_sun.xy * (p.z / u_sun.z);
  // The day goes on outside: what falls in wanders, slower than one sees it go.
  float u = dot(q, vec2(-way.y, way.x)) + 30.0 * sin(u_time * 0.17) + 12.0 * sin(u_time * 0.41 + 1.0);
  float v = dot(q, way) + 34.0 * sin(u_time * 0.13 + 2.0);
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
uniform sampler2D u_tops;
uniform sampler2D u_hers;
uniform vec4 u_region;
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

// The light on the tops at a place on the map, and whether hers reaches there.
vec4 topsAt(vec2 p) { return textureLod(u_tops, (p - u_region.xy) / u_region.zw, 0.0); }
float hersAt(vec2 p) { return textureLod(u_hers, (p - u_region.xy) / u_region.zw, 0.0).x; }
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
const float ROUGH = 0.07;
vec3 studio(vec3 way) {
  float up = way.z * 0.5 + 0.5;
  vec3 col = mix(vec3(0.42, 0.40, 0.50), vec3(0.80, 0.79, 0.88), smoothstep(0.35, 1.0, up));
  const vec3 GLASS = normalize(vec3(-0.06, -0.66, 0.75));
  vec3 across = normalize(cross(GLASS, vec3(0.0, 0.0, 1.0)));
  vec3 upright = cross(across, GLASS);
  float ahead = dot(way, GLASS);
  if (ahead > 0.05) {
    vec2 at = vec2(dot(way, across), dot(way, upright)) / ahead;
    float soft = 0.02 + ROUGH * 0.6;
    float pane = 1.0 - smoothstep(-soft, soft, rounded(at, vec2(0.74, 0.27), 0.02));
    float bars = smoothstep(0.012, 0.012 + soft, min(abs(fract(at.x / 0.37 + 0.5) - 0.5) * 0.37, abs(at.y)));
    col += vec3(3.1, 2.95, 2.8) * pane * mix(1.0, bars, 1.0 - ROUGH * 5.0) * (1.0 - 0.45 * ROUGH);
  }
  float wall = smoothstep(0.25, 0.8, way.x) * (1.0 - smoothstep(0.2, 0.75, way.z));
  // At night the window is dark, and what is polished sees only the lamps.
  return mix(col + vec3(0.36, 0.34, 0.46) * wall, col * vec3(0.17, 0.165, 0.2), u_dark);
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
uniform float u_back;
// Taken where the piece is, never past its edge: a dot half on it would say what is beyond.
centroid out vec3 v_at;
centroid out float v_up;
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
  v_up = a_ring.w;
  v_in = in2;
  v_box = vec4(i_box.xy, hold);
  v_form = i_form;
  v_state = i_state;
  v_top = i_top;
  v_side = i_side;
  v_seam = i_seam;
  float high = v_at.z + dot(v_at.xy - i_box.xy, i_lean.xy);
  gl_Position = place(vec3(v_at.xy, u_back > 0.5 ? -high : high));
}`

export const SOLID_FRAGMENT = `${HEAD}${SEEN}${SIGHT}${LIGHT}
uniform float u_back;
centroid in vec3 v_at;
centroid in float v_up;
in vec2 v_in;
flat in vec4 v_box;
flat in vec4 v_form;
flat in vec4 v_state;
flat in vec4 v_top;
flat in vec4 v_side;
flat in vec4 v_seam;
out vec4 colour;

// Which way it faces on the cut edge, this far in from the wall (1 at it, 0 on the top): round a corner every point its
// own way, however few the steps the corner is made of.
vec3 facing(float in1) {
  vec2 q = abs(v_in) - v_box.zw + v_form.x;
  vec2 away2 = q.x > 0.0 && q.y > 0.0 ? normalize(q) : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  away2 *= vec2(v_in.x < 0.0 ? -1.0 : 1.0, v_in.y < 0.0 ? -1.0 : 1.0);
  float c = cos(v_form.z), s = sin(v_form.z);
  return vec3(mat2(c, s, -s, c) * away2 * in1, sqrt(1.0 - in1 * in1));
}

// The light on a solid here: a top has its own, and a wall more of the room the higher it is.
struct Here { vec4 seen; float reaches; };
Here here(vec3 n, float h) {
  vec2 held = v_box.xy + clamp(v_at.xy - v_box.xy, -v_box.zw + 2.0, v_box.zw - 2.0);
  Here up = Here(topsAt(held), hersAt(held));
  Here side = Here(vec4(mix(0.59, 0.78, h * 0.75), 1.0, 0.0, 0.0), 0.4 * h);
  float t = smoothstep(0.12, 0.92, n.z);
  return Here(mix(side.seen, up.seen, t), mix(side.reaches, up.reaches, t));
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
  return mix(col, mix(lin(v_side.rgb) * 0.62, vec3(0.32, 0.32, 0.40), u_dark), text * far * step(0.99, n.z) * min(v_form.w, 1.0));
}

// How much of a piece the floor gives back at its foot, and how high up it there is none left.
const vec2 GIVES_BACK = vec2(0.5, 24.0);

// Resin: the light in it is at its foot, and is seen through it from wherever the eye is.
vec3 resin(vec3 n, vec3 to, float h, vec3 light) {
  vec3 own = lin(v_seam.rgb), pale = lin(v_top.rgb);
  vec3 in3 = refract(-to, n, 0.72);
  float deep = max(v_at.z - v_state.x - 1.0, 0.5) / max(-in3.z, 0.25);
  vec2 foot = v_in + in3.xy * min(deep, 46.0);
  float core = 1.0 - smoothstep(-5.0, 4.0, rounded(foot, v_box.zw - 13.0, max(v_form.x - 5.0, 3.0)));
  float edge = smoothstep(-9.0, 0.0, rounded(v_in, v_box.zw, v_form.x));
  float wall = 1.0 - smoothstep(0.1, 0.7, n.z);
  // What is under way has a current in it, and a gleam that goes round its edge; what waits on the person breathes.
  bool warm = own.r > own.b;
  float gives = warm ? breath(v_box.xy) : 1.0;
  vec2 swim = foot * 0.034 + v_box.xy * 0.01;
  swim += 0.9 * vec2(sin(swim.y * 1.3 + u_time * 0.55), sin(swim.x * 1.1 - u_time * 0.45));
  float current = warm ? 0.5 - (gives - 1.0) * 1.6 : smoothstep(0.1, 0.95, 0.5 + 0.5 * sin(swim.x * 1.7 + swim.y * 1.2 - u_time * 0.8));
  // One that is open is written on: its light keeps to its edge, and what is under the words is pale and still.
  float open = smoothstep(90.0, 180.0, v_box.z) * core;
  current = mix(current, 0.5, open);
  vec2 round2 = v_in / v_box.zw;
  float gleam = warm ? 0.0 : pow(0.5 + 0.5 * cos(atan(round2.y, round2.x) - u_time * 1.25 - v_box.y * 0.02), 14.0);
  // At night its light keeps to its edge and its foot: what is written on it is on the dark of it.
  float holds = mix(1.0, 0.34, u_dark);
  vec3 body = mix(mix(pale, own, holds * mix(0.42, 0.06 + (warm ? 0.16 : 0.44) * current, core) * (1.0 - 0.72 * open)), own, wall * (0.94 - 0.5 * h));
  vec3 col = body * (light * 0.6 + 0.34);
  col += mix(own, pale, 0.72) * holds * core * (0.24 + 0.5 * wall * (1.0 - h)) * gives * (warm ? 1.0 : 1.12 - 0.5 * current);
  // At night it is lit from inside, and is seen for that.
  col += own * core * 0.5 * wall * (1.0 - h) * gives * u_dark * (1.0 - 0.8 * open);
  col += mix(own, vec3(1.0), 0.7) * gleam * wall * h * 0.8;
  return col + mix(own, vec3(1.0), 0.5) * edge * (1.0 - wall) * (0.2 + 1.1 * gleam);
}

void main() {
  // What comes up out of the floor, or goes back into it, is seen only over it.
  if (v_at.z < 0.0) discard;
  // From here the whole cut edge may be no wider than a dot: what a dot shows is what all of it in there comes to.
  float in1 = 1.0 + rounded(v_in, v_box.zw, v_form.x) / max(min(v_form.y, v_state.y), 0.01);
  float across = min(fwidth(in1), 2.0);
  bool cut = v_up > 0.0 && in1 + across > 0.0;
  vec3 ways[4];
  vec3 n = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    ways[i] = facing(v_up <= 0.0 ? 1.0 : clamp(in1 + ((float(i) + 0.5) / 4.0 - 0.5) * across, 0.0, 1.0));
    n += ways[i];
  }
  n = normalize(n);
  float h = clamp((v_at.z - v_state.x) / max(v_state.y, 0.01), 0.0, 1.0);
  // What the floor gives back is the piece as an eye under the floor would see it.
  vec3 to = normalize(eyeAt() * vec3(1.0, 1.0, u_back > 0.5 ? -1.0 : 1.0) - v_at);
  Here at = here(n, h);
  vec3 light = lightOn(at.seen, n, v_at) + her(v_at, n, at.reaches);
  // One that is open is read: it is never as dark as the shade it is in.
  light = mix(light, max(light, vec3(1.0)), 0.6 * smoothstep(90.0, 150.0, v_box.z) * step(0.99, n.z));
  bool paper = v_side.a > 1.5;
  float wall = 1.0 - smoothstep(0.0, 0.5, n.z);
  vec3 stuff = lin(mix(v_top.rgb, v_side.rgb, wall * (paper ? 0.1 : 0.3))) * (paper ? 1.0 : 0.96);
  vec3 col = stuff * light;
  float lit = clamp(v_seam.a, 0.0, 1.0) * (paper ? 0.5 : 1.0);
  if (lit > 0.0) col = mix(col, resin(n, to, h, light), lit);
  if (paper) col = printed(col, n);
  // Glaze and resin are polished, paper not at all.
  if (!paper) {
    vec3 back = vec3(0.0);
    if (cut) for (int i = 0; i < 4; i++) back += 0.25 * studio(reflect(-to, ways[i])) * mirror(dot(ways[i], to));
    else back = studio(reflect(-to, n)) * mirror(dot(n, to));
    float open = mix(0.35, 1.0, smoothstep(0.1, 0.95, at.seen.x));
    col += back * open * room() * (1.0 - 0.6 * v_state.w);
  }
  // Stepped back, a piece is plain clay.
  vec3 clay = lin(mix(vec3(0.955, 0.945, 0.98), vec3(0.20, 0.205, 0.25), u_dark)) * 0.93 * light;
  col = mix(col, clay, v_state.w * 0.66);
  float there = u_back > 0.5 ? GIVES_BACK.x * pow(max(0.0, 1.0 - v_at.z / GIVES_BACK.y), 2.0) : 1.0;
  colour = vec4(clamp(shown(col), 0.0, 1.0) * there, there) * sight();
}`

/** The shadow of what stands on the floor, the light it gives off there, or the outline of what will stand there. */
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

export const FLOOR_FRAGMENT = `${HEAD}${SEEN}${SIGHT}${SUN}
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
// Dashes with round ends, as many as go into a quarter of the way round, so they are the same everywhere and meet.
float outline(vec2 p) {
  vec2 size = v_box.zw - 1.0;
  float r = min(v_more.x, min(size.x, size.y));
  vec2 side = size - r, q = abs(p) - side;
  float turn = r * 1.5707963, quarter = side.x + turn + side.y;
  float along = q.x > 0.0 && q.y > 0.0 ? side.y + r * atan(q.y, q.x) : q.x > q.y ? abs(p.y) : quarter - abs(p.x);
  float each = quarter / max(1.0, floor(quarter / 14.0 + 0.5));
  float off = max(abs(fract(along / each + 0.5) - 0.5) * each - 0.24 * each, 0.0);
  float d = length(vec2(off, rounded(p, size, r)));
  // As thick on the screen from everywhere, and as soft across as it is along, however it is seen.
  float dot1 = length(vec2(dFdx(d), dFdy(d)));
  float wide = 0.42 + 0.62 / (u_k * u_px);
  return (1.0 - smoothstep(-0.75, 0.75, (d - wide) / max(dot1, 1e-4))) * v_more.z;
}
void main() {
  vec2 p = v_at - v_box.xy;
  // The light of what is lit falls on the floor around it, and is light: it adds more than it covers.
  if (v_more.y > 1.5) {
    float d = max(rounded(p, v_box.zw, v_more.x), 0.0) / v_rise.y;
    float a = v_rise.w * exp(-d * d * 2.2) * (1.0 - smoothstep(1.0, 1.7, d)) * (v_more.y > 2.5 ? breath(v_box.xy) : 1.0);
    colour = vec4((v_more.y > 2.5 ? u_warm : u_line) * a, a * 0.6) * sight();
    return;
  }
  bool drawn = v_more.y > 0.5;
  float a = drawn ? outline(p) : shadow(p);
  colour = vec4((drawn ? u_line : u_shade) * a, a) * sight();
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
    ground = mix(ground, mix(u_sophia, vec3(1.0), mix(0.7, 0.1, u_dark)), clamp(pool, 0.0, 1.0) * mix(0.4, 0.34, u_dark));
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

/** Someone in the room: a small ball of milk glass, lit from inside as they speak. It has their initial on it (people.tsx). */
export const PERSON_FRAGMENT = `${HEAD}${SEEN}
uniform vec3 u_you;
uniform float u_round;
uniform float u_there;
uniform float u_voice;
in vec2 v_unit;
out vec4 colour;
void main() {
  float d = length(v_unit);
  float aa = 1.0 / (u_round * u_px);
  float ball = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float lit = 1.0 - pow(1.0 - clamp(u_voice, 0.0, 1.0), 2.0);
  vec3 n = vec3(v_unit, sqrt(max(0.0, 1.0 - d * d)));
  // Milk glass: the light of the window from over the left shoulder, a little of it through to the other side.
  float day = clamp(dot(n, normalize(vec3(-0.45, 0.62, 0.64))), 0.0, 1.0);
  float through = pow(clamp(dot(n, normalize(vec3(0.5, -0.75, 0.4))), 0.0, 1.0), 2.0);
  vec3 milk = mix(vec3(0.835, 0.80, 0.80), vec3(1.0, 0.995, 0.985), smoothstep(0.0, 0.85, day));
  milk = mix(milk, mix(u_you, vec3(1.0), 0.62), through * 0.5);
  // Their voice: from the heart out, so the edge is the last to take it.
  vec3 glow = mix(u_you, vec3(1.0, 0.95, 0.86), 0.30 + 0.45 * n.z * n.z);
  vec3 col = mix(milk, glow, lit * (0.35 + 0.65 * n.z));
  float edge = 1.0 - n.z;
  col = mix(col, vec3(1.0), smoothstep(0.62, 0.95, edge) * 0.5);
  vec2 at = (n.xy - vec2(-0.40, 0.50)) * mat2(0.88, 0.47, -0.47, 0.88);
  col = mix(col, vec3(1.0), exp(-pow(length(at / vec2(0.21, 0.11)), 2.6)) * 0.9);
  float halo = exp(-max(d - 0.92, 0.0) * mix(3.2, 1.25, lit)) * (0.10 + 0.72 * lit) * (1.0 - smoothstep(3.4, 5.0, d));
  vec4 air = vec4(mix(u_you, vec3(1.0), 0.35) * 0.9, 0.66) * halo;
  colour = mix(air, vec4(col, 1.0), ball) * u_there;
}`
