// How light gets about the model (docs/plans/project-map.md). The model is drawn once from straight above as heights, and
// from those every place on it is asked what it can see: how much of the sky, how much of the window, and how much of what
// shines on it. The answers are kept as a picture of the model, so looking round it costs nothing. Sophia's own light,
// which moves, is asked of the same heights as it goes.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`

/** Where the picture of the model lies on the map: its corner and its size. */
const REGION = `uniform vec4 u_region;
`

/** The way to the window the model is lit by (hour.ts), and how large it is. */
export const SUN = `uniform vec3 u_sun;
const float WIDE = 0.17;
`

/** The model from above: how high the top of a piece is and how high its foot, the floor under it, and what it gives off. */
export const FIELD_VERTEX = `${HEAD}${REGION}
layout(location = 0) in vec2 a_unit;
layout(location = 1) in vec4 i_box;
layout(location = 2) in vec4 i_heights;
out vec2 v_in;
flat out vec4 v_box;
flat out vec4 v_heights;
void main() {
  v_in = a_unit * i_box.zw;
  v_box = i_box;
  v_heights = i_heights;
  vec2 at = (i_box.xy + v_in - u_region.xy) / u_region.zw;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`

export const FIELD_FRAGMENT = `${HEAD}
in vec2 v_in;
flat in vec4 v_box;
flat in vec4 v_heights;
uniform float u_floor;
out vec4 field;
void main() {
  vec2 q = abs(v_in) - v_box.zw + v_heights.z;
  if (min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) > v_heights.z) discard;
  field = u_floor > 0.5 ? vec4(0.0, 0.0, v_heights.x, 0.0) : vec4(v_heights.x, v_heights.y, 0.0, v_heights.w);
}`

export const PICTURE_VERTEX = `${HEAD}
layout(location = 0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit, 0.0, 1.0); }`

const MARCH = `
uniform sampler2D u_field;
uniform float u_high;
uniform float u_turn;
vec4 fieldAt(vec2 p) { return textureLod(u_field, (p - u_region.xy) / u_region.zw, 0.0); }
bool inside(vec3 q, vec4 f) { return q.z < f.b || (q.z > f.g && q.z < f.r); }
// What stands on a floor hides it; what goes by under that floor doesn't.
bool coveredBy(vec4 f) { return f.r > f.b && f.r > 0.0 && f.g <= f.b + 1.0; }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// Points spread evenly however many are taken, a different set for every place.
vec2 spread(vec2 at, float n) {
  return fract(vec2(grain(at), grain(at + 47.3)) + n * vec2(0.7548776662, 0.5698402910));
}
`

/** For each place on the bases, and on the pieces: the sky it sees, the window it sees, and the violet and the warm light on it. */
export const GATHER_FRAGMENT = `${HEAD}${REGION}${SUN}${MARCH}
layout(location = 0) out vec4 o_floor;
layout(location = 1) out vec4 o_tops;
const int RAYS = 6;
const int STEPS = 12;

// What comes from one way: from the sky, or off what is in the way.
vec3 from(vec3 at, vec3 way, float start) {
  float t = start;
  for (int j = 0; j < STEPS; j++) {
    vec3 q = at + way * t;
    if (q.z > u_high) break;
    vec4 f = fieldAt(q.xy);
    if (inside(q, f)) {
      if (q.z < f.b) return vec3(0.36, 0.0, 0.0);
      float shines = abs(f.a) * (1.0 - 0.6 * clamp((q.z - f.g) / max(f.r - f.g, 1.0), 0.0, 1.0));
      return vec3(0.4 * (1.0 - 0.6 * abs(f.a)), f.a > 0.0 ? shines : 0.0, f.a < 0.0 ? shines : 0.0);
    }
    t *= 1.44;
  }
  return vec3(0.78 + 0.5 * max(dot(way, u_sun), 0.0), 0.0, 0.0);
}

float window(vec3 at, vec2 seed) {
  float a = seed.x * 6.2831853, r = sqrt(seed.y) * WIDE;
  vec3 side = normalize(cross(u_sun, vec3(0.0, 1.0, 0.0)));
  vec3 way = normalize(u_sun + r * (cos(a) * side + sin(a) * cross(side, u_sun)));
  float t = 1.6 + seed.x;
  for (int j = 0; j < STEPS; j++) {
    vec3 q = at + way * t;
    if (q.z > u_high) break;
    if (inside(q, fieldAt(q.xy))) return 0.0;
    t *= 1.36;
  }
  return 1.0;
}

vec4 gather(vec3 at) {
  vec4 all = vec4(0.0);
  for (int i = 0; i < RAYS; i++) {
    vec2 s = spread(gl_FragCoord.xy, u_turn * float(RAYS) + float(i));
    float r = sqrt(s.x), a = 6.2831853 * s.y;
    vec3 way = vec3(r * cos(a), r * sin(a), sqrt(1.0 - s.x));
    vec3 light = from(at, way, 1.4 + 0.8 * s.y);
    all.xzw += light / float(RAYS);
    if (i < 2) all.y += 0.5 * window(at, s.yx);
  }
  return all;
}

void main() {
  vec2 p = u_region.xy + gl_FragCoord.xy / vec2(textureSize(u_field, 0)) * u_region.zw;
  vec4 f = fieldAt(p);
  bool covered = coveredBy(f);
  // Where nothing stands yet, or what does is still under its floor, it is open: it comes up in the light.
  const vec4 OPEN = vec4(0.95, 1.0, 0.0, 0.0);
  o_floor = f.b <= 0.0 ? OPEN : covered ? vec4(0.0) : gather(vec3(p, f.b + 0.4));
  o_tops = f.r <= max(f.b, 0.0) ? OPEN : gather(vec3(p, f.r + 0.4));
}`

/** Which places on the bases, and on the pieces, Sophia's light reaches from where it is. */
export const HERS_FRAGMENT = `${HEAD}${REGION}${MARCH}
uniform vec3 u_at;
out vec4 reached;
float sees(vec3 p, float n) {
  vec2 s = spread(gl_FragCoord.xy, n) - 0.5;
  vec3 way = u_at + vec3(s * 26.0, 0.0) - p;
  for (int j = 1; j < 15; j++) {
    float t = (float(j) - 0.5 + s.x) / 15.0;
    vec3 q = p + way * t * t;
    if (q.z > u_high) break;
    if (inside(q, fieldAt(q.xy))) return 0.0;
  }
  return 1.0;
}
void main() {
  vec2 p = u_region.xy + gl_FragCoord.xy * 2.0 / vec2(textureSize(u_field, 0)) * u_region.zw;
  vec4 f = fieldAt(p);
  vec2 all = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float n = u_turn * 2.0 + float(i);
    bool covered = coveredBy(f);
    if (f.b > 0.0 && !covered) all.x += 0.5 * sees(vec3(p, f.b + 0.5), n);
    if (f.r > 0.0) all.y += 0.5 * sees(vec3(p, f.r + 0.5), n);
  }
  reached = vec4(all, 0.0, 1.0);
}`
