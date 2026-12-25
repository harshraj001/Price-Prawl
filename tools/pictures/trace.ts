/** The shaders that follow the light for jar.ts. Solid shapes are distances to walk along, coins are met directly. */
const vertexShader = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position, 1.); }`;

const fragmentShader = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location = 0) out vec4 oLight;
layout(location = 1) out vec4 oThrough;
uniform vec4 uAt[130], uTurn[130];
uniform int uCoins, uFrame;
uniform bool uBare; // only a coin, no jar
uniform vec2 uCoin, uSize;
uniform vec3 uEye, uRight, uUp, uAim;
uniform sampler2D uStamp, uLabel, uLight, uThrough;
const float PI = 3.14159265;
const int GLASS = 1, GOLD = 2, LID = 3, PAPER = 4, STRING = 5, RING = 6;

uint state;
float rnd() {
  state = state * 747796405u + 2891336453u;
  uint w = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return float((w >> 22u) ^ w) / 4294967296.;
}

// ---- Shapes ----
float slab(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r;
}
float join(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}
float dentIn(float a, float b, float k) { return -join(-a, b, k); } // a without b, with a soft edge

float glass(vec3 p) {
  float r = length(p.xz);
  float outer = slab(vec2(r, p.y - 1.05), vec2(1., 1.05), p.y > 1.05 ? .47 : .2);
  outer = join(outer, slab(vec2(r, p.y - 2.1), vec2(.71, .32), .02), .1);
  if (p.y > 1.95) {
    float turn = atan(p.z, p.x) / (2. * PI), pitch = .125;
    float line = abs(mod(p.y - 2.2 - turn * pitch + pitch * .5, pitch) - pitch * .5);
    outer = join(outer, max(length(vec2(r - .705, line)) - .03, p.y - 2.4), .035);
    outer = join(outer, length(vec2(r - .71, p.y - 2.075)) - .034, .03);
  }
  float inner = slab(vec2(r, p.y - 1.085), vec2(.925, .935), p.y > 1.085 ? .4 : .17);
  inner = join(inner, slab(vec2(r, p.y - 2.3), vec2(.63, .6), .02), .1);
  return max(outer, -inner);
}
float lid(vec3 p) {
  float r = length(p.xz), a = atan(p.z, p.x);
  float ribs = .006 * cos(a * 72.) * smoothstep(2.345, 2.37, p.y) * smoothstep(2.53, 2.5, p.y);
  float d = slab(vec2(r, p.y - 2.44), vec2(.83 + ribs, .145), .05);
  d = join(d, length(vec2(r - .83, p.y - 2.312)) - .038, .03); // the rolled rim
  d = dentIn(d, slab(vec2(r, p.y - 2.62), vec2(.7, .055), .02), .03);
  d = join(d, slab(vec2(r, p.y - 2.56), vec2(.6, .02), .015), .03);
  d = max(d, -slab(vec2(r, p.y - 2.3), vec2(.77, .16), .02));
  return dentIn(d, slab(vec2(length(vec2(max(abs(p.x) - .27, 0.), p.z)), p.y - 2.5), vec2(.055, .3), .001), .02);
}
float rod(vec3 p, vec3 a, vec3 b, float r) {
  vec3 q = p - a, d = b - a;
  return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r;
}
/** Turns a point to where the tag hangs: straight, at the front. */
const float SIDE = .5, LEAN = -.13;
vec3 atTag(vec3 p) {
  p.xz = mat2(cos(SIDE), sin(SIDE), -sin(SIDE), cos(SIDE)) * p.xz;
  p -= vec3(0., 1.6, 1.024);
  p.xy = mat2(cos(LEAN), sin(LEAN), -sin(LEAN), cos(LEAN)) * p.xy;
  p.y += .34;
  return p;
}
float tag(vec3 q) {
  float d = slab(q.xy, vec2(.27, .3375), .025);
  d = max(d, (abs(q.x) + q.y - .43) * .7071);
  d = max(d, .032 - length(q.xy - vec2(0., .262)));
  vec2 w = vec2(d, abs(q.z) - .009);
  return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - .003;
}
float cord(vec3 p, vec3 q) {
  float r = length(p.xz), a = atan(p.z, p.x);
  float d = length(vec2(r - .782, p.y - 2.066)) - .024;
  vec3 s = p;
  s.xz = mat2(cos(SIDE), sin(SIDE), -sin(SIDE), cos(SIDE)) * p.xz;
  d = min(d, length(s - vec3(0., 2.055, .8)) - .045);
  d = min(d, rod(s, vec3(-.01, 2.055, .8), vec3(-.012, 1.915, .95), .018));
  d = min(d, rod(s, vec3(-.012, 1.915, .95), vec3(-.005, 1.77, 1.02), .018));
  d = min(d, rod(s, vec3(-.005, 1.77, 1.02), vec3(0., 1.53, 1.046), .018));
  d = min(d, rod(s, vec3(.02, 2.055, .8), vec3(.1, 1.9, .965), .016)); // the loose ends of the knot
  d = min(d, rod(s, vec3(.1, 1.9, .965), vec3(.13, 1.79, 1.022), .016));
  return d + .0025 * sin((s.x - s.y * 1.2 + a * .8) * 95.);
}
float solid(vec3 p, out int what) {
  float d = 1e3;
  what = LID;
  if (p.y > 2.1) d = lid(p); else d = 2.2 - p.y;
  vec3 q = atTag(p);
  float near = length(vec3(max(abs(q.x) - .3, 0.), max(abs(q.y) - .4, 0.), q.z));
  float t = near > .1 ? near : tag(q);
  if (t < d) { d = t; what = PAPER; }
  if (near < .1) {
    t = length(vec2(length(q.xy - vec2(0., .262)) - .04, max(0., abs(q.z) - .008))) - .013;
    if (t < d) { d = t; what = RING; }
  }
  if (p.y > 1.4 && p.y < 2.2) { t = cord(p, q) * .9; if (t < d) { d = t; what = STRING; } }
  else { t = p.y > 1.4 ? p.y - 2.1 : 1.5 - p.y; if (t < d) d = max(t, .02); }
  return d;
}

// ---- Light ----
float pane(vec3 d, vec3 to, vec2 size, float soft) {
  vec3 z = normalize(to), x = normalize(cross(vec3(0., 1., 0.), z)), y = cross(z, x);
  float f = dot(d, z);
  if (f <= 0.) return 0.;
  vec2 p = abs(vec2(dot(d, x), dot(d, y)) / f) - size;
  return smoothstep(soft, -soft, max(p.x, p.y));
}
/** A photo studio: a big soft window on the left, narrow lights at the back and right, a warm floor. */
vec3 studio(vec3 d) {
  vec3 c = mix(vec3(.30, .27, .25), vec3(.62, .66, .74), smoothstep(-.1, .9, d.y));
  c *= .55 + .45 * smoothstep(-.8, .5, d.z);
  c += vec3(1., .93, .82) * 8.5 * pane(d, vec3(-.75, .62, .62), vec2(.42, .55), .05);
  c += vec3(1., .96, .9) * 5. * pane(d, vec3(1., .3, .18), vec2(.13, .8), .04);
  c += vec3(1., .86, .66) * 7. * pane(d, vec3(-.85, .3, -.75), vec2(.16, .8), .05);
  c += vec3(1., .86, .66) * 5. * pane(d, vec3(.75, .45, -.8), vec2(.2, .7), .05);
  c += vec3(1., .97, .93) * 2.6 * pane(d, vec3(.1, 1., .12), vec2(.6, .5), .15);
  c += vec3(1., .9, .72) * 1.5 * pane(d, vec3(.1, .75, 1.), vec2(1.1, .3), .3); // what the coins that face us shine with
  return c;
}
vec3 floorLight(vec3 p) {
  float r = length(p.xz);
  return vec3(.62, .46, .26) * mix(.25, 1., smoothstep(.7, 1.9, r));
}

// ---- Meeting things ----
struct Hit { float t; int what; vec3 n; vec2 uv; };
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

bool bounds(vec3 o, vec3 d, out float a, out float b) {
  const float R = 1.34;
  float A = dot(d.xz, d.xz), B = dot(o.xz, d.xz), C = dot(o.xz, o.xz) - R * R, D = B * B - A * C;
  a = 0.; b = 0.;
  if (D < 0.) return false;
  D = sqrt(D);
  a = (-B - D) / max(A, 1e-7); b = (-B + D) / max(A, 1e-7);
  float y0 = (-.001 - o.y) / d.y, y1 = (2.66 - o.y) / d.y;
  a = max(a, min(y0, y1)); b = min(b, max(y0, y1));
  a = max(a, 0.);
  return b > a;
}
vec3 slope(vec3 p, bool ofGlass) {
  const vec2 e = vec2(1., -1.) * .0008;
  int w;
  if (ofGlass) return normalize(e.xyy * glass(p + e.xyy) + e.yyx * glass(p + e.yyx) + e.yxy * glass(p + e.yxy) + e.xxx * glass(p + e.xxx));
  return normalize(e.xyy * solid(p + e.xyy, w) + e.yyx * solid(p + e.yyx, w) + e.yxy * solid(p + e.yxy, w) + e.xxx * solid(p + e.xxx, w));
}
void coins(vec3 o, vec3 d, inout Hit hit) {
  for (int i = 0; i < uCoins; i++) {
    vec3 c = o - uAt[i].xyz;
    float b = dot(c, d), k = dot(c, c) - b * b;
    if (k > uCoin.x * uCoin.x + uCoin.y * uCoin.y) continue;
    vec4 back = vec4(-uTurn[i].xyz, uTurn[i].w);
    vec3 p = turn(back, c), v = turn(back, d);
    float A = dot(v.xz, v.xz), B = dot(p.xz, v.xz), C = dot(p.xz, p.xz) - uCoin.x * uCoin.x, D = B * B - A * C;
    if (D < 0.) continue;
    D = sqrt(D);
    float s0 = (-B - D) / max(A, 1e-7), s1 = (-B + D) / max(A, 1e-7);
    float iy = 1. / (abs(v.y) < 1e-6 ? 1e-6 : v.y), y0 = (-uCoin.y - p.y) * iy, y1 = (uCoin.y - p.y) * iy;
    float t0 = max(s0, min(y0, y1)), t1 = min(s1, max(y0, y1));
    if (t0 > t1 || t0 < 1e-4 || t0 >= hit.t) continue;
    vec3 at = p + v * t0, n;
    float r = length(at.xz), edge = .022;
    vec2 uv = vec2(-1.);
    if (s0 > min(y0, y1)) {
      float a = atan(at.z, at.x);
      n = vec3(at.x / r, 0., at.z / r);
      float bend = clamp((abs(at.y) - uCoin.y + edge) / edge, 0., 1.);
      n += vec3(-n.z, 0., n.x) * .55 * sin(a * 64.) * (1. - bend);
      n.y += sign(at.y) * bend;
    } else {
      float up = sign(at.y), bend = clamp((r - uCoin.x + edge) / edge, 0., 1.);
      uv = vec2(-at.x * up, at.z) / uCoin.x * .5 + .5;
      vec2 e = vec2(1. / 256., 0.);
      vec2 g = vec2(texture(uStamp, uv + e.xy).r - texture(uStamp, uv - e.xy).r, texture(uStamp, uv + e.yx).r - texture(uStamp, uv - e.yx).r);
      n = vec3(g.x * up * 1.25, up, -g.y * 1.25);
      n.xz += at.xz / uCoin.x * .2; // faces are a little round, so light runs across them
      n.xz += at.xz / r * bend * .9;
    }
    hit.t = t0; hit.what = GOLD; hit.uv = uv;
    hit.n = normalize(turn(uTurn[i], n));
  }
}
/** What a ray meets first inside the space around the jar. */
Hit meet(vec3 o, vec3 d, bool inGlass) {
  Hit hit = Hit(1e3, 0, vec3(0.), vec2(-1.));
  if (uBare) { coins(o, d, hit); return hit; }
  float a, b;
  if (!bounds(o, d, a, b)) return hit;
  float t = a, s = inGlass ? -1. : 1.;
  bool deep = !inGlass && length(o.xz) < .93 && o.y > .1 && o.y < 2.4;
  if (deep) coins(o, d, hit);
  float end = min(b, hit.t);
  int what = 0;
  for (int i = 0; i < 220; i++) {
    if (t > end) return hit;
    vec3 p = o + d * t;
    float g = s * glass(p), k = inGlass ? 1e3 : solid(p, what);
    float step1 = min(g, k);
    if (step1 < .0005) {
      hit.t = t;
      hit.what = g < k ? GLASS : what;
      hit.n = slope(p, g < k);
      return hit;
    }
    t += step1 * .86;
  }
  hit.t = t; hit.what = GLASS; hit.n = slope(o + d * t, true);
  return hit;
}

// ---- Bouncing ----
void frame(vec3 n, out vec3 x, out vec3 y) {
  float s = n.z >= 0. ? 1. : -1., a = -1. / (s + n.z), b = n.x * n.y * a;
  x = vec3(1. + s * n.x * n.x * a, s * b, -s * n.x);
  y = vec3(b, s + n.y * n.y * a, -n.y);
}
vec3 spread(vec3 n) {
  vec3 x, y;
  frame(n, x, y);
  float r = sqrt(rnd()), a = rnd() * 2. * PI;
  return normalize(x * r * cos(a) + y * r * sin(a) + n * sqrt(max(0., 1. - r * r)));
}
/** A tiny facet of a rough surface, as seen from v (Heitz). */
vec3 facet(vec3 n, vec3 v, float rough) {
  vec3 x, y;
  frame(n, x, y);
  vec3 w = vec3(dot(v, x), dot(v, y), max(dot(v, n), .001)), h = normalize(vec3(rough * w.xy, w.z));
  float l = dot(h.xy, h.xy);
  vec3 a = l > 0. ? vec3(-h.y, h.x, 0.) / sqrt(l) : vec3(1., 0., 0.), b = cross(h, a);
  float r = sqrt(rnd()), f = 2. * PI * rnd(), t1 = r * cos(f), t2 = r * sin(f), s = .5 * (1. + h.z);
  t2 = (1. - s) * sqrt(1. - t1 * t1) + s * t2;
  vec3 m = t1 * a + t2 * b + sqrt(max(0., 1. - t1 * t1 - t2 * t2)) * h;
  m = normalize(vec3(rough * m.xy, max(0., m.z)));
  return x * m.x + y * m.y + n * m.z;
}
float mirror(float c, float from, float to) {
  float s = from / to * sqrt(max(0., 1. - c * c));
  if (s >= 1.) return 1.;
  float k = sqrt(1. - s * s), a = (to * c - from * k) / (to * c + from * k), b = (from * c - to * k) / (from * c + to * k);
  return .5 * (a * a + b * b);
}

/** How much of the light above is kept from a spot on the floor. */
float shade(vec3 p) {
  vec3 d = rnd() < .55 ? spread(vec3(0., 1., 0.)) : normalize(vec3(-.6, .95, .5) + .55 * (vec3(rnd(), rnd(), rnd()) - .5) * 2.);
  vec3 o = p + vec3(0., .002, 0.);
  float kept = 0.;
  bool inGlass = false;
  for (int i = 0; i < 6; i++) {
    Hit hit = meet(o, d, inGlass);
    if (hit.what == 0) break;
    if (hit.what != GLASS) return 1.;
    kept += (1. - kept) * .16;
    vec3 n = inGlass ? -hit.n : hit.n;
    o += d * hit.t - n * .0016;
    inGlass = !inGlass;
  }
  return kept;
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  state = uint(at.x) * 1973u + uint(at.y) * 9277u + uint(uFrame) * 26699u + 1u;
  rnd(); state ^= state >> 13u; rnd();
  vec2 spot = (gl_FragCoord.xy - .5 + vec2(rnd(), rnd())) / uSize * 2. - 1.;
  vec3 o = uEye, d = normalize(uAim + uRight * spot.x + uUp * spot.y - uEye);
  vec3 light = vec3(0.), through = vec3(0.), power = vec3(1.);
  bool inGlass = false, straight = true, clear = true, rich = false;

  for (int i = 0; i < 18; i++) {
    Hit hit = meet(o, d, inGlass);
    float ground = d.y < 0. ? -o.y / d.y : 1e3;
    if (hit.what == 0 || (!uBare && !inGlass && ground > 0. && ground < hit.t)) {
      bool low = !uBare && ground > 0. && ground < 1e3;
      vec3 p = o + d * ground;
      if (straight && dot(d, normalize(uAim - uEye)) > .1) {
        // Nothing but glass in the way: here the page looks through
        float dark = low && length(p.xz) < 4. ? (i == 0 ? shade(p) * smoothstep(1., .8, abs(spot.x)) * smoothstep(-1., -.93, spot.y) : .5 * smoothstep(1.7, .8, length(p.xz))) : 0.;
        through += power * (1. - dark * .72);
        light += power * dark * .72 * vec3(.05, .022, .004);
      } else {
        // Upright glass seen from above mirrors nothing but table, so it gets narrow windows of its own down there
        vec3 far = low ? floorLight(p) : studio(d);
        if (low && clear) far = far * .4
          + vec3(1., .95, .86) * 6. * pane(d, vec3(-.97, -.28, .26), vec2(.13, .6), .03)
          + vec3(1., .95, .86) * 3. * pane(d, vec3(-.98, -.28, -.12), vec2(.03, .6), .02)
          + vec3(1., .9, .76) * 4. * pane(d, vec3(.94, -.28, -.3), vec2(.07, .6), .03);
        light += min(power * far, vec3(6.));
      }
      break;
    }
    o += d * hit.t;
    vec3 n = hit.n;
    if (hit.what == GLASS) {
      if (inGlass) { power *= exp(-hit.t * vec3(.62, .13, .3)); n = -n; }
      float c = max(0., -dot(d, n)), from = inGlass ? 1.5 : 1., to = inGlass ? 1. : 1.5, f = mirror(c, from, to);
      // Light that turns around inside the wall still comes from behind the jar
      if (rnd() < f) { d = reflect(d, n); o += n * .0014; straight = straight && f > .999; }
      else { d = normalize(refract(d, n, from / to)); o -= n * .0014; inGlass = !inGlass; }
      continue;
    }
    straight = clear = false;
    if (dot(n, d) > 0.) n = normalize(n - 1.05 * dot(n, d) * d);
    if (hit.what == GOLD) {
      vec3 h = facet(n, -d, .045 + .03 * rnd());
      float c = max(0., -dot(d, h)), high = hit.uv.x < 0. ? .7 : texture(uStamp, hit.uv).r;
      vec3 tint = mix(vec3(.98, .54, .09), vec3(1., .69, .17), high);
      // Gold between gold would turn red, which it does, but nobody's idea of gold is red
      if (rich) tint = mix(tint, vec3(1., .86, .5), .75);
      rich = true;
      d = reflect(d, h);
      if (dot(d, n) < 0.) d = spread(n);
      power *= tint + (1. - tint) * pow(1. - c, 5.);
      o += n * .0012;
    } else {
      vec3 color = vec3(.42, .004, .05);
      float shine = 1., rough = .012;
      if (hit.what == PAPER) {
        vec3 q = atTag(o);
        color = pow(texture(uLabel, vec2(q.x / .54 + .5, q.y / .675 + .5)).rgb, vec3(2.2)) * .74;
        shine = .25; rough = .3;
      } else if (hit.what == STRING) { color = vec3(.62, .42, .21); shine = 0.; }
      else if (hit.what == RING) color = vec3(.42, .004, .05);
      float f = shine * mirror(max(0., -dot(d, n)), 1., 1.5);
      if (rnd() < f) d = reflect(d, facet(n, -d, rough)); else { d = spread(n); power *= color; }
      if (dot(d, n) < 0.) d = reflect(d, n);
      o += n * .002;
    }
    if (i > 4) {
      float keep = min(.96, max(power.r, max(power.g, power.b)));
      if (rnd() > keep) break;
      power /= keep;
    }
  }
  vec4 a = uFrame == 0 ? vec4(0.) : texelFetch(uLight, at, 0), b = uFrame == 0 ? vec4(0.) : texelFetch(uThrough, at, 0);
  oLight = a + vec4(light, 1.);
  oThrough = b + vec4(through, 1.);
}`;
export const TRACE = { vertexShader, fragmentShader };
