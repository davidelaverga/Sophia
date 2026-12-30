// How the room is drawn (docs/plans/studio-room.md): what each thing in it is made of, under its lights added up, at this
// hour and as far as Sophia is awake; on the table her light is given back, and there is the light of whoever is heard. It is
// placed by the map's own camera (shaders.ts), so what lies on its table or hangs on its board is on it. And whoever sits
// there: a picture of them, standing on their seat.
import { BOARD } from '../set/place.ts'
import { REACH } from '../set/shape.ts'
import { VOICES } from './hall.ts'
import { HEAD, SEEN } from './shaders.ts'

/** As many chairs as the table has (tools/room-set/meeting.py), and how far one that nobody sits on is put in to it. */
export const CHAIRS_AT = 10
const TUCKED = 0.26
/** How far from the middle of the table they stand, in metres. */
const CHAIR_AT = 2.18

/** How large her orb is, in metres (tools/room-set/room.py). */
const ORB = 0.215

/** From the room's metres to the map's units: how it lies about the map (set/lie.ts). */
export const LAY = `
uniform mat4 u_lay;
vec3 laid(vec3 p) { return (u_lay * vec4(p, 1.0)).xyz; }
// As place() has it, but for what is behind the eye: the room is all round it, and the card leaves that out.
vec4 spot(vec3 p) {
  float w = 1.0 - u_lens * dot(u_eye, vec3(p.xy - u_look, p.z));
  vec2 s = u_mid * w + flat2(p);
  return vec4(s.x / u_size.x * 2.0 - w, w - s.y / u_size.y * 2.0, ((FAR + NEAR) * w - 2.0 * FAR * NEAR) / (FAR - NEAR), w);
}
`

/** Seen from outside, how high the wall is at each part of the way round: whole behind, a kerb before. */
const CUT = `
float topAt(float y, float cut) { return mix(4.6, mix(0.34, 3.6, smoothstep(-0.7, 0.46, y / 5.7)), cut); }
`

/** The wall's thickness, its face and its shade (shell.ts). */
export const SHELL_VERTEX = `${HEAD}${SEEN}${LAY}${CUT}
layout(location = 0) in vec2 a_ring;
uniform float u_cut;
out float v_edge;
out vec3 v_out;
out float v_high;
const float OUT[6] = float[](5.67, 6.0, 6.0, 6.0, 5.96, 7.3);
void main() {
  int edge = int(a_ring.y + 0.5);
  float round = a_ring.x * 6.2831853;
  v_out = vec3(cos(round), sin(round), 0.0);
  float top = topAt(v_out.y * 5.7, u_cut);
  v_high = edge < 3 ? top : 0.0;
  v_edge = a_ring.y;
  gl_Position = spot(laid(vec3(v_out.xy * OUT[edge], v_high)));
}`

export const SHELL_FRAGMENT = `${HEAD}
in float v_edge;
in vec3 v_out;
in float v_high;
uniform vec3 u_wall;
/** How much of it is there, and how much of the evening. */
uniform vec2 u_is;
out vec4 colour;
void main() {
  if (v_edge > 3.5) {
    float off = clamp(v_edge - 4.0, 0.0, 1.0);
    colour = vec4(vec3(0.16, 0.15, 0.22), 1.0) * pow(1.0 - off, 2.2) * mix(0.26, 0.4, u_is.y) * u_is.x;
    return;
  }
  // The cut is what the light falls on; the face is turned from it.
  float lit = v_edge < 1.5 ? 1.0 : 0.79 + 0.09 * dot(v_out.xy, vec2(0.5, -0.86)) - 0.05 * exp(-v_high * 3.0);
  colour = vec4(u_wall * lit, 1.0) * u_is.x;
}`

/** How much the table gives back at a place this far from her light over it, as that goes out from her or comes back (finish.ts). */
const GIVEN = `
float givenAt(float off, float how) { return smoothstep(0.0, 1.0, clamp(how * 3.0 - off, 0.0, 1.0)); }`

/** The wind there at a place of the room, either way (docs/plans/room-alive.md): what stirs by it goes together, the leaves and their shade. */
const WIND = `
float windAt(vec2 p, float t) { return (0.6 * sin(t * 0.78 + p.x * 0.6) + 0.4 * sin(t * 0.47 + 1.7 + p.y * 0.5)) * (0.55 + 0.45 * sin(t * 0.19)); }`

/** The leaves of the garden stir (docs/plans/room-alive.md): the crowns together, a hand's breadth at the most and more the higher they are, and each leaf a
 * little by itself. They are told by where in the room's pictures they are (tools/room-set/looks.py), and each by its own few dots there. */
const STIRS = `${WIND}
uniform vec2 u_airs;
uniform float u_time3;
vec3 stirred(vec3 p, vec2 at) {
  if (u_airs.x <= 0.0) return p;
  vec2 px = at * 2048.0, cell = vec2(0.0);
  float high = 0.0;
  if (px.x > 1792.0 && px.y > 608.0 && px.y < 1022.0) {
    float one = floor((px.y - 608.0) / 138.0);
    cell = (px - vec2(1792.0, 642.0 + 138.0 * one)) / vec2(256.0, 102.0);
    if (cell.y < 0.0) return p;
    cell = floor(cell * 22.0) + one * 31.0;
    high = clamp((p.z - 0.5) / 1.6, 0.0, 1.0);
  } else if (px.x > 1024.0 && px.x < 1660.0 && px.y > 1432.0 && px.y < 1528.0) {
    vec2 one = floor((px - vec2(1024.0, 1432.0)) / vec2(106.0, 48.0));
    cell = floor((px - vec2(1024.0, 1432.0) - one * vec2(106.0, 48.0)) / vec2(104.0, 46.0) * 11.0) + one * 17.0;
    high = clamp(p.z, 0.0, 1.0);
  } else return p;
  float t = u_time3, own = dot(cell, vec2(1.7, 2.9));
  p.xy += vec2(0.8, 0.6) * windAt(p.xy, t) * pow(high, 1.4) * 0.03 * u_airs.x;
  return p + vec3(sin(t * 2.1 + own), cos(t * 1.7 + own * 1.3), sin(t * 1.9 + own * 0.7)) * 0.007 * high * u_airs.x;
}`

export const HALL_VERTEX = `${HEAD}${SEEN}${LAY}${STIRS}
layout(location = 0) in vec3 a_at;
layout(location = 1) in vec2 a_in;
uniform float u_open;
// Of each chair: where round the table it is, as a way; how far in to it, and how far it is away from here.
uniform vec4 u_chairs[${String(CHAIRS_AT)}];
uniform float u_seats;
out vec3 v_at;
out vec2 v_in;
out float v_wall;
/** What hangs over the table is cut by the page's own edge: it is over the bar there, and isn't drawn. */
out float v_cut;
// The wall is in seven parts, with the board, the shelves and the windows each whole on one: from where round to where.
const float ENDS[8] = float[](63.0, 117.0, 150.0, 207.0, 258.0, 313.0, 368.0, 423.0);
const float ROUND = 5.02, FOOT = 5.7;
vec3 opened(vec3 p) {
  float r = length(p.xy);
  v_wall = 0.0;
  if (r < ROUND - 0.4 || p.z < 0.012) {
    // What stands in it goes down into its floor.
    float down = smoothstep(0.42, 0.95, u_open) * 1.15;
    return p.z < 0.012 ? p : vec3(p.xy, p.z - down);
  }
  float round = degrees(atan(p.y, p.x));
  if (round < ENDS[0]) round += 360.0;
  for (int i = 0; i < 7; i++) if (round >= ENDS[i]) v_wall = float(i + 1);
  int part = int(v_wall);
  float middle = radians((ENDS[part - 1] + ENDS[part]) / 2.0);
  vec2 out2 = vec2(cos(middle), sin(middle));
  // Each lies down outwards from its foot, one a little after another.
  float t = clamp(u_open * 1.35 - 0.05 * mod(v_wall * 3.0, 7.0), 0.0, 1.0);
  float by = 1.5708 * t * t * (3.0 - 2.0 * t);
  float off = dot(p.xy, out2) - FOOT * cos(radians((ENDS[part] - ENDS[part - 1]) / 2.0));
  float along = off * cos(by) + p.z * sin(by), up = p.z * cos(by) - off * sin(by);
  return vec3(p.xy + out2 * (along - off), max(up, 0.02));
}
// A chair nobody sits on is in to the table, and comes out from it for whoever comes.
vec3 tucked(vec3 p) {
  if (u_seats < 0.5) return p;
  vec4 its = vec4(0.0);
  float near = -1.0;
  for (int i = 0; i < ${String(CHAIRS_AT)}; i++) {
    float is = dot(normalize(p.xy), u_chairs[i].xy);
    if (is > near) { near = is; its = u_chairs[i]; }
  }
  return vec3(p.xy - its.xy * its.z * ${String(TUCKED)}, p.z - its.w * 1.2);
}
void main() {
  v_at = stirred(tucked((a_at * 2.0 - 1.0) * float(${String(REACH)})), a_in);
  v_in = a_in;
  v_wall = 0.0;
  vec4 hangs = spot(laid(vec3(0.0, 0.0, 3.0)));
  v_cut = step(0.86, hangs.y / hangs.w);
  gl_Position = spot(laid(u_open > 0.0 ? opened(v_at) : v_at));
}`

export const HALL_FRAGMENT = `${HEAD}${CUT}
in vec3 v_at;
in vec2 v_in;
in float v_wall;
in float v_cut;
uniform sampler2D u_made;
uniform sampler2D u_day;
uniform sampler2D u_night;
uniform sampler2D u_hers;
/** The wall has pictures of its own, finer than the rest; and whether they are here for what is drawn. */
uniform sampler2D u_wall_made;
uniform sampler2D u_wall_day;
uniform float u_fine;
/** In what colour a person has it (set/office.ts), and what of it that is of: 0 all, 1 the walls of a room. */
uniform vec4 u_tint;
/** The day, the lamps, hers, and how much of all of it is there. */
uniform vec4 u_gives;
/** How far out of focus it is: what stands before it is what is looked at. */
uniform float u_soft;
uniform float u_open;
/** How far it is where one reads what lies on it, and not where one talks. */
uniform float u_reads;
// What the table gives back: nothing, softly, or clearly, and that something is written on the board.
uniform float u_gives_back;
/** Seen from outside, how far its front wall is down. */
uniform float u_cut;
/** How much of it is lost in the light one goes through, from one room into another. */
uniform float u_mist;
/** From where in the room what her light sends out sets out: over the table, or where a section has her. */
uniform vec3 u_from;
/** How far from her light what furnishes it is paper, in metres; and how much light is on the edge of that. */
uniform vec2 u_bare;
/** A ring of her light on its way out over it: how far it is, and how much of it is left. */
uniform vec2 u_ring;
/** What of it is pointed at (set/places-in.ts), and how much. */
uniform vec2 u_points;
/** What is written on the board, and how much of it is there. */
uniform sampler2D u_page;
uniform float u_ink;
/** How far down the window the app's own bar goes: the board is behind it too, and two texts would be one over the other. */
uniform float u_bar;
uniform vec2 u_size;
uniform float u_px;
uniform vec2 u_airs;
uniform vec3 u_sophia;
uniform vec3 u_you;
/** The eye, and her light, in the room's own metres. */
uniform vec3 u_eye3;
uniform vec3 u_her3;
uniform float u_table;
/** How far she is from over the table; and at work at the board, how much, where her light is on it, and seconds for it to go. */
uniform float u_away;
uniform float u_makes;
uniform vec4 u_step;
uniform vec4 u_sheet;
uniform float u_time3;
uniform vec4 u_voices[${String(VOICES)}];
uniform vec4 u_chairs[${String(CHAIRS_AT)}];
uniform float u_seats;
/** How far it is into the night, 0…1; and what her light is now. */
uniform float u_dark;
uniform vec3 u_herself;
out vec4 colour;

/** Whether this is of the place that is pointed at: the board, the table, the shelves or the windows. */
float pointed() {
  int at = int(u_points.x + 0.5);
  float r = length(v_at.xy);
  if (at == 1) return step(5.0, v_at.y) * step(abs(v_at.x), 2.42) * step(abs(v_at.z - 2.03), 1.04);
  if (at == 2) return step(r, 1.86) * step(0.6, v_at.z) * step(v_at.z, 0.76);
  if (at == 3) return step(v_at.x, -4.6) * step(abs(v_at.y - 0.2), 2.24) * step(0.5, v_at.z) * step(v_at.z, 3.42);
  float off = abs(atan(sin(atan(v_at.y, v_at.x) - 4.0579), cos(atan(v_at.y, v_at.x) - 4.0579)));
  return at == 4 ? step(4.9, r) * step(off, 0.32) * step(0.6, v_at.z) * step(v_at.z, 4.3) : 0.0;
}
/** The walls are painted up to a rail, and are light over it: the app's own bar is read against that. */
float tinted() {
  if (u_tint.a < 0.5) return 1.0;
  return step(v_in.y, 0.1225) * step(v_at.z, 2.6);
}
/** Where in the pictures a place of the floor is (tools/room-set/meeting.py). */
vec2 onFloor(vec2 p) { return vec2(1027.0 + (p.x / 11.6 + 0.5) * 762.0, 259.0 + (0.5 - p.y / 11.6) * 762.0) / 2048.0; }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 shown(vec3 c) {
  vec3 over = 0.7 + 0.3 * (1.0 - exp(-(c - 0.7) / 0.3));
  return pow(max(mix(c, over, step(0.7, c)), 0.0), vec3(1.0 / 2.2));
}
${GIVEN}${WIND}
// Its windows have leaves before them.
uniform float u_leafy;
// The screen that has the board: its colour, as light as it can be, and how much of a colour that is.
uniform vec4 u_screen;
float hashAt(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float dotsAt(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float low = mix(hashAt(i), hashAt(i + vec2(1.0, 0.0)), f.x), high = mix(hashAt(i + vec2(0.0, 1.0)), hashAt(i + 1.0), f.x);
  return mix(low, high, f.y);
}
/** The board's face: how far off it is, its middle's height, and how wide and tall it is. */
const vec4 BOARD = vec4(${[BOARD.y, BOARD.z, BOARD.w, BOARD.h].map((n) => n.toFixed(3)).join(', ')});
const vec3 LAMPS = vec3(1.0, 0.86, 0.71);
/** From this far on all of it is (hall-painter.ts). */
const float ALL_PAPER = 8.19;
/** What it is made of once it is paper, and how light that is by day and in the evening. */
const vec3 PAPER = vec3(0.90, 0.895, 0.915);
vec3 sheet() {
  vec3 lit = mix(vec3(0.905, 0.89, 0.88), vec3(0.966, 0.964, 0.974), clamp(u_gives.x * 1.15, 0.0, 1.0));
  return mix(lit, vec3(0.078, 0.080, 0.102), u_dark);
}
/** The board's own face: paper by day, and at night dark glass with its own light. */
vec3 face(vec3 lit) { return mix(lit, vec3(0.122, 0.126, 0.158), u_dark); }
/** So much of the pictures of a room is its wall (tools/room-set/solid.py). */
const float STRIP = 250.0 / 2048.0;
/** The board gives as much light as paper does: by day, and in the evening. */
/** What is round the board is of the same sheet as it is, out to its own soft corners: so wide it was, in metres, and where the pictures of
    the room have it and the board (tools/room-set/meeting.py). */
const float ROUND = 0.05, CORNER = 0.085;
const vec4 HAS_ROUND = vec4(1792.0, 384.0, 256.0, 124.0) / 2048.0, HAS_BOARD = vec4(1792.0, 256.0, 256.0, 124.0) / 2048.0;
bool isRound() {
  vec2 in_it = (v_in - HAS_ROUND.xy) / HAS_ROUND.zw;
  return min(in_it.x, in_it.y) >= 0.0 && max(in_it.x, in_it.y) <= 1.0 && v_at.y > 5.0;
}
bool offCorner() {
  vec2 q = abs(vec2(v_at.x, v_at.z - BOARD.y)) - vec2(BOARD.z, BOARD.w) * 0.5 - ROUND + CORNER;
  return min(q.x, q.y) > 0.0 && length(q) > CORNER;
}
/** By day light comes in from over the page, and falls on whatever of the room is at the top of it: 1 where the page's own bar is
    written, and none a little under it. */
float skylight() {
  float bar = u_size.x < 761.0 ? 92.0 : 56.0, down = u_size.y - gl_FragCoord.y / u_px;
  return smoothstep(bar * 3.4, bar * 0.6, down) * (1.0 - u_dark) * clamp(u_gives.x * 1.4, 0.0, 1.0);
}
/** A round thing between a place and the light, so far from there: softer the farther off it is, and less. */
float behindOf(vec3 to, float r, vec3 light) {
  float t = dot(to, light), off = length(to - light * t), soft = 0.06 + 0.3 * max(t, 0.0);
  return smoothstep(r + soft, max(r - soft, 0.0), off) * smoothstep(0.0, r, t) / (1.0 + 0.8 * t * t);
}
/** What is left of the light where something stands in it, or close by (docs/plans/room-shade.md): the light that was worked out for the room is a whole sky's,
    which gives hardly any shade, and whoever sits there is not in it. */
float unshaded() {
  bool is_floor = v_at.z < 0.012, is_top = abs(v_at.z - u_table) < 0.004 && dot(v_at.xy, v_at.xy) < 3.3, is_chair = u_seats > 0.5;
  if (!is_floor && !is_top && !is_chair) {
    // The board stands before the wall, and its shade is on that, under it and a little to its right.
    if (dot(v_at.xy, v_at.xy) < 16.0 || v_at.y < BOARD.x + 0.02 || isRound()) return 1.0;
    vec2 off = max(abs(vec2(v_at.x - 0.1, v_at.z - BOARD.y + 0.17)) - vec2(BOARD.z, BOARD.w) * 0.5, 0.0);
    return 1.0 - 0.62 * exp(-dot(off, off) / 0.07) * (1.0 - 0.4 * u_dark);
  }
  // By day it comes from the window, over the left shoulder, and on the table from behind whoever sits there too, where the board and the garden are; and at
  // night from the lamps, over the table.
  float lamps = u_gives.y / (u_gives.x + u_gives.y + 0.001);
  vec3 light = normalize(mix(normalize(vec3(-0.5, -0.56, 0.8)), normalize(vec3(0.0, 0.0, 2.7) - v_at), lamps));
  float left = 1.0;
  // The garden's three trees, each in its pot (tools/room-set/looks.py).
  if (is_floor && u_leafy > 0.0 && v_at.y > 0.2)
    for (int i = 0; i < 3; i++) {
      vec2 pot = (i == 0 ? vec2(3.665, 3.021) : i == 1 ? vec2(-3.639, 3.053) : vec2(4.656, 1.161)) - v_at.xy;
      left *= 1.0 - max(0.78 * smoothstep(0.62, 0.17, length(pot)), 0.45 * behindOf(vec3(pot, 1.7), 0.5, light));
    }
  if (!is_top) {
    vec2 on = v_at.xy + light.xy * (u_table - v_at.z) / light.z;
    float soft = 0.1 + 0.5 * max(u_table - v_at.z, 0.0);
    left *= 1.0 - 0.6 * smoothstep(1.78 + soft, 1.78 - soft, length(on)) * step(v_at.z, u_table);
  }
  // Of the ten chairs only those near enough to give it any.
  float reach = is_floor ? 1.7 : is_top ? 1.9 : 0.8;
  for (int i = 0; i < ${String(CHAIRS_AT)}; i++) {
    vec2 far = u_chairs[i].xy * 2.05 - v_at.xy;
    if (dot(far, far) > reach * reach) continue;
    float who = 1.0 - u_chairs[i].z, there = 1.0 - u_chairs[i].w;
    vec3 seat = vec3(u_chairs[i].xy * (${String(CHAIR_AT)} - ${String(TUCKED)} * u_chairs[i].z), 0.5) - v_at;
    if (is_floor) left *= 1.0 - there * max(0.78 * smoothstep(0.6, 0.2, length(seat.xy)), 0.66 * behindOf(seat, 0.42, light));
    if (who <= 0.0) continue;
    vec3 body = vec3(u_chairs[i].xy * 2.0, 0.86) - v_at;
    // On the table and on their own chair it is darkest right by them.
    float by = max(length(vec3(body.xy, max(abs(body.z) - 0.24, 0.0))) - 0.23, 0.0);
    if (is_top) {
      vec3 back = normalize(vec3(0.0, 5.4, 3.0) - v_at);
      float thrown = max(behindOf(body, 0.25, back), behindOf(body + vec3(0.0, 0.0, 0.42), 0.21, back)) * (1.0 - 0.45 * u_dark);
      left *= 1.0 - who * max(0.62 * exp(-by / 0.13), 0.58 * thrown);
    }
    if (is_chair) left *= 1.0 - who * 0.82 * exp(-by / 0.15);
  }
  return left;
}
float paper() { return mix(0.8 + 0.2 * clamp(u_gives.x * 1.2, 0.0, 1.0), 0.16, u_dark); }
void main() {
  // Between one part of the wall and the next there is nothing.
  if (abs(v_wall - round(v_wall)) > 0.004) discard;
  // An eye that has gone back beyond the wall sees what is in the room: the wall on its side is not before it.
  if (dot(u_eye3.xy, u_eye3.xy) > 28.0 && dot(v_at.xy, v_at.xy) > 24.0 && dot(v_at.xy, u_eye3.xy) > 0.0 && u_cut == 0.0) discard;
  // From outside one looks in over its front: the wall is whole behind, and goes down on both sides to a kerb.
  if (u_cut > 0.0 && dot(v_at.xy, v_at.xy) > 21.0) {
    // The cut goes over the wall's own end, a little in from its face: the two are never at one height.
    if (v_at.z > topAt(v_at.y, u_cut) - 0.02 || dot(v_at.xy, v_at.xy) > 36.0) discard;
  }
  // Nor is what hangs over the table before what lies on it.
  if ((u_eye3.z > 2.3 || v_cut > 0.5) && v_at.z > 2.35 && dot(v_at.xy, v_at.xy) < 9.0 && v_at.z < u_eye3.z + 1.6) discard;
  // The board is one sheet, to its edge: what is round it has the light of the board beside it.
  bool round_it = isRound();
  if (round_it && offCorner()) discard;
  vec2 at_in = v_in;
  if (round_it) {
    vec2 on = vec2(v_at.x / BOARD.z + 0.5, 0.5 - (v_at.z - BOARD.y) / BOARD.w);
    at_in = HAS_BOARD.xy + HAS_BOARD.zw * clamp(on, 0.03, 0.97);
  }
  float away = u_soft * 2.6;
  vec3 hue = lin(u_herself) / max(max(lin(u_herself).r, lin(u_herself).g), lin(u_herself).b);
  vec3 her = mix(vec3(1.0), hue, 0.3 + 0.35 * u_gives.z) * u_gives.z;
  // Where a chair isn't, its shadow isn't either: the light there is that of the floor behind it.
  float gone = 0.0;
  vec2 behind = vec2(0.0);
  if (v_at.z < 0.012 && u_open == 0.0 && u_bare.x < ALL_PAPER)
    for (int i = 0; i < ${String(CHAIRS_AT)}; i++) {
      vec2 its = u_chairs[i].xy * ${String(CHAIR_AT)}, by = v_at.xy - its;
      float is = max(smoothstep(0.0, 0.5, u_chairs[i].z), u_chairs[i].w) * smoothstep(0.7, 0.42, length(by));
      if (is > gone) { gone = is; behind = u_chairs[i].xy; }
    }
  vec2 on_wall = vec2(at_in.x, at_in.y / STRIP);
  float fine = u_fine * step(at_in.y, STRIP);
  vec3 day = texture(u_day, at_in, away).rgb, is_of = vec3(0.0);
  // Of paper it doesn't matter what it was made of: that isn't read, nor is the wall as fine.
  if (u_bare.x < ALL_PAPER) {
    day = mix(day, texture(u_wall_day, on_wall, away).rgb, fine);
    is_of = mix(texture(u_made, at_in, away).rgb, texture(u_wall_made, on_wall, away).rgb, fine);
  }
  float night = texture(u_night, at_in, away).g, hers = texture(u_hers, at_in, away).g;
  if (gone > 0.0) {
    vec3 near = vec3(0.0);
    vec2 lamp = vec2(0.0);
    for (int i = -1; i < 2; i++) {
      vec2 on = behind * (${String(CHAIR_AT)} + 0.62 - 0.12 * abs(float(i))) + vec2(-behind.y, behind.x) * float(i) * 0.36;
      vec2 at = onFloor(on);
      near += textureLod(u_day, at, 3.0).rgb / 3.0;
      lamp += vec2(textureLod(u_night, at, 2.0).g, textureLod(u_hers, at, 2.0).g) / 3.0;
    }
    day = mix(day, near, gone);
    night = mix(night, lamp.x, gone);
    hers = mix(hers, lamp.y, gone);
  }
  vec3 light = lin(day) * 3.2 * u_gives.x;
  // Turned up, the lamps light what was dark more than the wall they are at.
  float lamps = pow(night, 2.2) * 1.4 * u_gives.y;
  light += lamps / (1.0 + lamps * 0.62) * 1.12 * LAMPS;
  light += pow(hers, 2.2) * 1.4 * her * (1.0 - 0.72 * u_away);
  // Beside the board she lights what is by her.
  if (u_away > 0.0) {
    vec3 by = v_at - u_her3;
    light += her * hue * u_away * 0.55 / (0.32 + dot(by, by) * 1.5);
  }
  float left = mix(unshaded(), 1.0, u_open);
  light *= left;
  // A screen that has the board lights what is by it in its own colour: a little, and more at night, when it is what there is.
  if (u_screen.a > 0.0) {
    vec3 off = v_at - vec3(clamp(v_at.x, -2.2, 2.2), BOARD.x, BOARD.y);
    float near = u_screen.a / (1.0 + dot(off, off) * 0.14);
    light = light * mix(vec3(1.0), u_screen.rgb * 1.1, near * 0.6) + lin(u_screen.rgb) * near * mix(0.03, 0.14, u_dark);
  }
  // Where the sun comes in the leaves are before it: their shade lies on the wall and on the floor, and goes with them. Not on the table, which is read.
  if (u_leafy > 0.0 && !round_it && u_dark < 1.0) {
    float sunlit = smoothstep(0.42, 0.74, day.r) * (1.0 - u_dark) * clamp(u_gives.x * 1.3, 0.0, 1.0);
    vec2 on = v_at.z < 0.02 ? v_at.xy : vec2(atan(v_at.y, v_at.x) * 5.2, v_at.z);
    on += vec2(1.0, 0.45) * windAt(v_at.xy, u_time3) * 0.05 * u_airs.x;
    float leaf = smoothstep(0.5, 0.68, 0.62 * dotsAt(on * 5.2) + 0.38 * dotsAt(on * 12.5 + 3.7));
    light *= 1.0 - 0.24 * leaf * sunlit;
  }
  // By day a cloud goes over, now and then: what the window lights is a little less lit and a little more, slowly, and never what is written.
  if (u_airs.y > 0.0 && !round_it) {
    float cloud = 0.6 * sin(v_at.x * 0.5 + v_at.y * 0.35 + u_time3 * 0.23) + 0.4 * sin(v_at.y * 0.8 - u_time3 * 0.14 + 2.0);
    light *= 1.0 + 0.085 * cloud * smoothstep(0.3, 0.7, day.g) * u_airs.y * (1.0 - u_dark) * (1.0 - u_reads);
  }
  // Under the ceiling there is always some more of it: the page's own bar is read against that wall.
  light *= 1.0 + 0.5 * (1.0 - u_dark) * smoothstep(2.7, 3.5, v_at.z);
  // At night that wall is dark, for the same: the lamps light what one is at.
  light *= 1.0 - 0.86 * u_dark * smoothstep(1.9, 3.3, v_at.z);
  // From her light outwards what furnishes it turns to paper: it isn't a ring, as nothing that spreads is.
  float off = length(v_at - u_from) + 0.2 * sin(v_at.x * 2.3 + v_at.z * 2.9) * sin(v_at.y * 1.9 - v_at.z * 1.3);
  // Once all of it is, that is so however far off her light is: on the way from one place to another it can be behind the eye.
  float papered = u_bare.x >= ALL_PAPER ? 1.0 : u_bare.x > 0.0 ? smoothstep(0.0, 0.62, u_bare.x - off) : 0.0;
  float front = u_bare.y * exp(-pow((u_bare.x - off - 0.12) / 0.2, 2.0));
  vec3 c = mix(lin(is_of) * mix(vec3(1.0), u_tint.rgb, tinted()), PAPER * mix(1.0, 0.27, u_dark), papered) * light;
  // What stood on the floor leaves no shadow there as it goes down.
  if (v_at.z < 0.012 && u_open > 0.0) c = mix(c, vec3(0.80, 0.79, 0.85) * (0.72 + 0.28 * u_gives.x) * mix(1.0, 0.03, u_dark), smoothstep(0.3, 0.75, u_open));
  if (abs(v_at.z - u_table) < 0.004 && dot(v_at.xy, v_at.xy) < 3.3) {
    // The wood gives her light back, softly, along the way to the eye.
    vec3 to = normalize(v_at - u_eye3), back = vec3(to.xy, -to.z), way = u_her3 - v_at;
    float along = max(dot(way, back), 0.0), off = length(way - back * along) / (0.2 + 0.09 * along);
    float grazes = 0.10 + 0.9 * pow(1.0 - abs(to.z), 4.0);
    // And the board before it, softly: the farther off it is, the less sharp.
    float any = givenAt(length(v_at.xy), u_gives_back), is_clear = givenAt(length(v_at.xy), u_gives_back - 1.0);
    if (back.y > 0.0 && any > 0.0) {
      vec3 there = v_at + back * ((BOARD.x - v_at.y) / back.y);
      vec2 in2 = vec2(BOARD.z, BOARD.w) * 0.5 - abs(vec2(there.x, there.z - BOARD.y));
      vec2 soft = smoothstep(vec2(mix(-0.2, -0.1, is_clear)), vec2(mix(0.24, 0.13, is_clear)), in2);
      vec3 gives = mix(vec3(1.0, 0.985, 0.96), u_screen.rgb, u_screen.a * 0.85) * soft.x * soft.y * grazes * paper() * mix(0.42, 0.46, is_clear) * any;
      if (is_clear > 0.0 && u_ink > 0.0) {
        vec2 on = vec2(there.x / BOARD.z + 0.5, 0.5 - (there.z - BOARD.y) / BOARD.w);
        gives *= 1.0 - textureLod(u_page, clamp(on, 0.0, 1.0), 3.9).a * u_ink * 0.55;
      }
      c += gives;
    }
    c += any * her * grazes * exp(-off * off * 1.4) * 0.95;
    // And her orb itself is in it, as in waxed wood: as wide as she is, and drawn out toward the one who looks.
    vec3 from = way - back * along;
    float side = dot(from, normalize(vec3(-to.y, to.x, 0.0)));
    float drawn = (side * side + max(0.0, dot(from, from) - side * side) * 0.12) / ${String(ORB * ORB)};
    c += any * mix(vec3(1.0), hue, 0.62) * u_gives.z * (0.12 + grazes) * exp(-drawn * mix(0.85, 1.25, is_clear)) * mix(0.5, 0.62, is_clear);
    // A pool of it lies on the wood about her.
    c += her * hue * 0.22 / (0.5 + dot(v_at.xy, v_at.xy) * 2.6) * (0.35 + c);
    float lit = 0.0;
    for (int i = 0; i < ${String(VOICES)}; i++) {
      vec2 by = v_at.xy - u_voices[i].xy;
      lit += u_voices[i].z / (1.0 + dot(by, by) / 0.13);
      // Their voice goes out over the table, and is gone before it gets across.
      float gone = u_voices[i].w, ring = (length(by) - 0.16 - gone * 1.15) / 0.075;
      lit += step(0.001, gone) * u_voices[i].z * exp(-ring * ring) * (1.0 - gone) * smoothstep(0.0, 0.18, gone) * 0.8;
    }
    // Right by whoever sits there it gives less back too: they are what is over it.
    c *= mix(1.0, left, 0.75);
    c += (1.0 - u_soft) * lit * (0.25 + c) * mix(vec3(1.0), lin(u_you) / lin(u_you).r, 0.8) * 1.9;
  }
  c += u_ring.y * exp(-pow((u_ring.x - off) / 0.24, 2.0)) * mix(vec3(1.0), hue, 0.55) * (0.1 + 0.7 * c);
  // The light of it is a day's, with a little of hers.
  c += front * mix(vec3(1.0, 0.97, 0.92), hue, 0.3) * (0.34 + 1.1 * c);
  // The light goes to it: it is a little brighter, and all else a little less.
  c *= 1.0 + u_points.y * mix(-0.2, 0.2, pointed());
  vec3 seen = shown(c);
  // A little more between what is lit and what isn't, and the corners a little less: one looks at the middle.
  seen = mix(seen, seen * seen * (3.0 - 2.0 * seen), 0.24 * (1.0 - u_reads) * (1.0 - papered));
  vec2 corner = (gl_FragCoord.xy / u_px / u_size - vec2(0.5, 0.54)) * vec2(1.0, 0.92);
  float over = skylight() * (1.0 - papered);
  seen *= 1.0 - mix(0.2, 0.5, u_dark) * (1.0 - over) * (1.0 - papered) * (1.0 - u_cut) * (1.0 - u_reads) * smoothstep(0.3, 0.78, length(corner));
  // Of paper there is less to see the farther off it is: the walls are only light, and the table is what one is at.
  float table = step(0.5, v_at.z) * step(v_at.z, u_table + 0.01) * step(length(v_at.xy), 1.86);
  // A chair is told from whoever sits on it, whatever they wear.
  float chair = step(0.1, v_at.z) * step(v_at.z, 1.25) * step(1.9, length(v_at.xy)) * step(length(v_at.xy), 3.1);
  seen = mix(seen, sheet(), papered * mix(mix(0.84, 0.3, table), 0.5, chair) * (1.0 - front));
  seen *= 1.0 - 0.05 * papered * chair;
  // Where one reads, the table and the floor are as light as what is written on them needs, whatever they are made of.
  float low = 1.0 - smoothstep(0.9, 1.3, v_at.z);
  vec3 reads = mix(vec3(0.945, 0.925, 0.9) * (0.86 + 0.14 * clamp(u_gives.x * 1.2, 0.0, 1.0)), vec3(0.085, 0.087, 0.108), u_dark);
  seen = mix(seen, reads, u_reads * (0.12 + mix(0.31, 0.74, u_dark) * low));
  // What is dark up there takes more of that light than what is light, so what is written over it reads the same on any wall; and
  // each keeps its colour, as nothing is laid over it.
  float lum = dot(clamp(seen, 0.0, 1.0), vec3(0.3, 0.59, 0.11));
  seen = 1.0 - pow(1.0 - clamp(seen, 0.0, 1.0), vec3(1.0 + over * mix(2.5, 0.95, smoothstep(0.35, 0.78, lum)) * smoothstep(1.04, 0.8, lum)) * vec3(1.0, 0.985, 0.95));
  if (round_it || (abs(v_at.y - BOARD.x) < 0.004 && abs(v_at.x) < BOARD.z * 0.5 + ROUND && abs(v_at.z - BOARD.y) < BOARD.w * 0.5 + ROUND))
    seen = mix(seen, mix(face(vec3(0.992, 0.984, 0.972) * paper()), face(min(sheet() + 0.035, 1.0)), papered), mix(mix(0.84, 0.86, papered), 0.9, u_dark));
  // Of paper, it is seen as her colour going over it: there is little to be lit there.
  float going = u_ring.y * exp(-pow((u_ring.x - off) / 0.34, 2.0));
  seen = mix(seen, mix(vec3(0.74, 0.69, 0.98), vec3(0.45, 0.38, 0.86), u_dark), going * papered * mix(0.34, 0.5, u_dark));
  if (u_ink > 0.0 && abs(v_at.y - BOARD.x) < 0.004) {
    // Ink on the board's face: it is where the board is, and behind whatever is before that.
    vec2 on = vec2(v_at.x / BOARD.z + 0.5, 0.5 - (v_at.z - BOARD.y) / BOARD.w);
    if (min(on.x, on.y) > 0.0 && max(on.x, on.y) < 1.0) {
      float down = u_size.y - gl_FragCoord.y / u_px - u_bar;
      vec4 ink = texture(u_page, on, -0.7) * u_ink * smoothstep(-4.0, 14.0, down);
      seen = seen * (1.0 - ink.a) + ink.rgb;
    }
  }
  if (u_makes > 0.0 && abs(v_at.y - BOARD.x) < 0.004) {
    // Her light goes over what she works on, again and again: along the step it is at, and across the sheet. It says that it goes
    // on, and never how far it is.
    vec2 on = vec2(v_at.x / BOARD.z + 0.5, 0.5 - (v_at.z - BOARD.y) / BOARD.w);
    vec2 s = (on - u_step.xy) / u_step.zw, p = (on - u_sheet.xy) / u_sheet.zw;
    float in_step = step(0.0, min(s.x, s.y)) * step(max(s.x, s.y), 1.0);
    float along = fract(u_time3 * 0.62) * 1.7 - 0.35;
    seen = mix(seen, u_sophia, u_makes * in_step * exp(-pow((s.x - along) / 0.26, 2.0)));
    vec2 edge = smoothstep(vec2(-0.012), vec2(0.012), p) * smoothstep(vec2(1.012), vec2(0.988), p);
    float over = fract(u_time3 * 0.23) * 1.9 - 0.45, far = p.x + (p.y - 0.5) * 0.3 - over;
    float beam = exp(-pow(far / 0.13, 2.0)) + 0.35 * exp(-pow((far + 0.16) / 0.3, 2.0));
    seen *= mix(vec3(1.0), mix(vec3(0.80, 0.77, 1.0), u_sophia + 0.35, 0.25), u_makes * edge.x * edge.y * min(1.0, beam) * 0.62);
  }
  // Between one room and another there is only the light of the door.
  seen = mix(seen, mix(vec3(0.42, 0.37, 0.35), vec3(0.985, 0.975, 0.96), clamp(u_gives.x * 1.1, 0.0, 1.0)) * mix(1.0, 0.3, u_dark), u_mist);
  colour = vec4(clamp(seen + grain(gl_FragCoord.xy) / 160.0, 0.0, 1.0), 1.0) * u_gives.w;
}`

/** Someone on their seat: turned to the eye, and a little up to it. `u_who`: how wide, how tall, and how far off it they are. */
export const SEAT_VERTEX = `${HEAD}${SEEN}${LAY}
layout(location = 0) in vec2 a_unit;
uniform vec3 u_foot;
uniform vec3 u_who;
uniform vec3 u_eye3;
// The table's height where they are drawn as it gives them back; under 0 where they are drawn themselves.
uniform float u_back;
out vec3 v_in;
out vec3 v_on;
// How far to its right each of the two lights is that fall on them: hers, over the table, and the window's.
out vec2 v_lit;
void main() {
  vec3 to = normalize(u_eye3 - u_foot);
  vec3 right = normalize(vec3(-to.y, to.x, 0.0));
  v_lit = vec2(dot(normalize(-u_foot.xy), right.xy), dot(normalize(vec2(-1.0, -0.25)), right.xy));
  vec3 up = normalize(mix(vec3(0.0, 0.0, 1.0), cross(to, right), 0.7));
  float high = (a_unit.y * 0.5 + 0.45) * u_who.y + u_who.z;
  // What of them is under the table isn't given back by it.
  if (u_back > 0.0) high = max(high, (u_back + 0.012 - u_foot.z) / up.z);
  float down = 0.95 - (high - u_who.z) / u_who.y;
  vec3 p = u_foot + right * a_unit.x * 0.5 * u_who.x + up * high;
  v_in = vec3(a_unit.x * 0.5 + 0.5, down, 1.0);
  v_on = p;
  gl_Position = spot(laid(p));
  if (u_back <= 0.0) {
    // They are flat to the eye, and their chair is round them: of the two they are the nearer, as someone is who sits in it.
    vec4 nearer = spot(laid(p + to * 0.2));
    gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  }
  if (u_back > 0.0) {
    // They are as far under it as they are over it, and are seen where the way to them goes through it.
    vec3 under = vec3(p.xy, 2.0 * u_back - p.z);
    float w = spot(laid(under)).w;
    v_on = mix(u_eye3, under, (u_eye3.z - u_back) / (u_eye3.z - under.z));
    gl_Position = spot(laid(vec3(v_on.xy, u_back + 0.003)));
    v_in *= gl_Position.w / w;
    v_on = vec3(v_on.xy, p.z - u_back) * gl_Position.w / w;
  }
}`

export const SEAT_FRAGMENT = `${HEAD}${GIVEN}
in vec3 v_in;
in vec3 v_on;
in vec2 v_lit;
uniform vec3 u_her_light;
uniform float u_day_in;
uniform vec4 u_screen;
uniform float u_back;
uniform float u_gives_back;
uniform sampler2D u_face;
uniform float u_there;
uniform float u_dark;
out vec4 colour;
void main() {
  vec2 at = v_in.xy / v_in.z;
  if (u_back > 0.0) {
    // Softer and less, the farther over the table that of them is; and only on the table.
    vec3 on = v_on / v_in.z;
    float edge = smoothstep(1.76, 1.6, length(on.xy)) * givenAt(length(on.xy), u_gives_back);
    float is_clear = givenAt(length(on.xy), u_gives_back - 1.0);
    colour = texture(u_face, at, mix(1.2, 0.2, is_clear) + on.z * mix(3.4, 1.9, is_clear)) * u_there * edge * mix(0.38, 0.5, is_clear) * exp(-on.z * mix(1.7, 1.25, is_clear));
    return;
  }
  colour = texture(u_face, at) * u_there;
  // By the lamps, and not by the day.
  colour.rgb *= mix(vec3(1.0), vec3(0.86, 0.81, 0.79), u_dark);
  // They are round, and in the room: the window falls on one side of them and she on the side they have to her, and they are darker down where the table is.
  float turned = clamp((at.x - 0.5) * 3.6, -1.0, 1.0);
  float window = turned * v_lit.y * u_day_in, hers = pow(max(turned * v_lit.x + 0.12, 0.0), 1.3);
  colour.rgb *= 1.0 + vec3(0.17, 0.14, 0.09) * window;
  colour.rgb *= 1.0 - 0.42 * smoothstep(0.64, 0.95, at.y);
  colour.rgb *= mix(vec3(1.0), u_screen.rgb * 1.08, u_screen.a * mix(0.2, 0.34, u_dark));
  colour.rgb += u_her_light * hers * (0.12 * colour.a + 0.34 * colour.rgb);
  if (colour.a < 0.01) discard;
}`
