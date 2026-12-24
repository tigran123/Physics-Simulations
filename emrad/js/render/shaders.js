// The field of the charge, computed for every pixel on the graphics card.
//
// The fragment shader below is physics/retarded.js and physics/field.js over again in
// GLSL: find the retarded time for this pixel's point, evaluate the Liénard–Wiechert
// field there, turn it into a colour.  The two must stay the same; FieldMap.selftest()
// renders the raw numbers and compares them with the JavaScript's, point by point.
//
// The history comes in as a texture, 1024 texels wide: sample i, counted from the oldest,
// is at (i mod 1024, i div 1024) with position in .xy and velocity in .zw, and four rows
// further down its acceleration in .xy.  Positions are relative to the camera's point and
// times are counted back from now, so that 32-bit floats are enough however long the
// simulator has been running and however far the charge has gone.

export const VERTEX = `#version 300 es
// One triangle that covers the screen, from the vertex number alone.
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uHist;
uniform int uN;          // samples held, oldest first
uniform float uH;        // time between samples
uniform float uCm;       // light speed in the medium
uniform float uSign;     // of the charge
uniform vec2 uCentre;    // the camera's point, in this buffer's pixels
uniform float uUnit;     // units of length per pixel
uniform int uMode;       // 1 radiation, 2 |E|, 3 B, 4 energy flow
uniform float uGain;
uniform bool uRaw;       // write the numbers themselves, for the self-test
out vec4 color;

ivec2 cell(int i) { return ivec2(i & 1023, i >> 10); }
float age(int i) { return float(uN - 1 - i) * uH; }        // how long ago sample i was
float reachLeft(int i, vec2 p) {                            // > 0: light from sample i has passed p
  return uCm * age(i) - distance(p, texelFetch(uHist, cell(i), 0).xy);
}

// The state a fraction u of the way from sample j to the next.
//
// The position is the quintic of trajectory.js.  The velocity and acceleration are NOT
// its derivatives here, as they are there: a position is known to one part in ten
// million, a float's worth, and differentiating twice over a step of 1/64 divides that
// by the step squared, which would put a false acceleration of a tenth of a unit into
// every pixel, and a false radiation with it.  Instead the velocity is the cubic through
// the stored velocities and accelerations, and the acceleration is that cubic's slope.
// For a smooth motion the two ways agree far more closely than a float can tell.
void between(int j, float u, out vec2 r, out vec2 v, out vec2 a) {
  vec4 s0 = texelFetch(uHist, cell(j), 0), s1 = texelFetch(uHist, cell(j + 1), 0);
  vec2 a0 = texelFetch(uHist, cell(j) + ivec2(0, 4), 0).xy;
  vec2 a1 = texelFetch(uHist, cell(j + 1) + ivec2(0, 4), 0).xy;
  vec2 V0 = s0.zw * uH, V1 = s1.zw * uH, A0 = a0 * uH * uH, A1 = a1 * uH * uH, D = s1.xy - s0.xy;
  vec2 c3 = 10.0 * D - 6.0 * V0 - 4.0 * V1 - 1.5 * A0 + 0.5 * A1;
  vec2 c4 = -15.0 * D + 8.0 * V0 + 7.0 * V1 + 1.5 * A0 - A1;
  vec2 c5 = 6.0 * D - 3.0 * V0 - 3.0 * V1 - 0.5 * A0 + 0.5 * A1;
  r = s0.xy + u * (V0 + u * (0.5 * A0 + u * (c3 + u * (c4 + u * c5))));
  vec2 dv = s1.zw - s0.zw, m0 = a0 * uH, m1 = a1 * uH;
  vec2 q2 = 3.0 * dv - 2.0 * m0 - m1, q3 = m0 + m1 - 2.0 * dv;
  v = s0.zw + u * (m0 + u * (q2 + u * q3));
  a = (m0 + u * (2.0 * q2 + u * 3.0 * q3)) / uH;
}

// Black through violet and orange to pale yellow, for a quantity that has no sign.
vec3 heat(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = mix(vec3(0.0), vec3(0.21, 0.06, 0.42), smoothstep(0.0, 0.25, t));
  c = mix(c, vec3(0.72, 0.21, 0.45), smoothstep(0.25, 0.5, t));
  c = mix(c, vec3(0.98, 0.56, 0.32), smoothstep(0.5, 0.78, t));
  return mix(c, vec3(1.0, 0.97, 0.78), smoothstep(0.78, 1.0, t));
}
// Blue below zero, red above, black at zero.
vec3 twoWay(float x) {
  float t = clamp(abs(x), 0.0, 1.0);
  vec3 base = x > 0.0 ? vec3(0.92, 0.20, 0.13) : vec3(0.10, 0.38, 0.98);
  return mix(base, vec3(1.0), 0.5 * t * t * t) * t * 0.92;
}
// Squeezes any size into 0..1: straight at first, then ever slower.
float tone(float x) { return x / (1.0 + x); }

void main() {
  vec2 p = (gl_FragCoord.xy - uCentre) * uUnit;

  // The charge as it was when it sent what arrives at p now: r, v, a.
  vec2 r, v, a;
  if (reachLeft(0, p) < 0.0) {
    // Earlier than the oldest sample: uniform motion, a quadratic.
    vec4 s0 = texelFetch(uHist, cell(0), 0);
    vec2 D = p - s0.xy;
    float T = age(0);
    float A = uCm * uCm - dot(s0.zw, s0.zw);
    float B = uCm * uCm * T - dot(D, s0.zw);
    float C = dot(D, D) - uCm * uCm * T * T;
    // The root (B − S)/A, written so that two nearly equal numbers are never subtracted:
    // ahead of a fast charge B and S agree to more digits than a float has.
    float S = sqrt(max(0.0, B * B + A * C));
    float u = B > 0.0 ? -C / (B + S) : (B - S) / A;
    r = s0.xy + s0.zw * u; v = s0.zw; a = vec2(0.0);
  } else {
    // Between two samples: bisect for which two, then Newton on the quintic.
    int lo = 0, hi = uN - 1;
    for (int k = 0; k < 13; k++) {
      if (hi - lo <= 1) break;
      int mid = (lo + hi) / 2;
      if (reachLeft(mid, p) >= 0.0) lo = mid; else hi = mid;
    }
    float fa = reachLeft(lo, p), fb = reachLeft(lo + 1, p);
    float u = fa - fb > 0.0 ? clamp(fa / (fa - fb), 0.0, 1.0) : 0.0;
    float ua = 0.0, ub = 1.0;
    for (int k = 0; k < 6; k++) {
      between(lo, u, r, v, a);
      vec2 d = p - r;
      float R = length(d);
      float f = uCm * (age(lo) - u * uH) - R;
      if (f > 0.0) ua = u; else ub = u;
      float next = u - f / ((-uCm + dot(d, v) / R) * uH);
      u = (next >= ua && next <= ub) ? next : 0.5 * (ua + ub);
    }
    between(lo, u, r, v, a);
  }

  // The Liénard–Wiechert field, the velocity part and the radiation apart.
  vec2 d = p - r;
  float R = length(d);
  vec2 n = d / R, b = v / uCm, bd = a / uCm;
  float kappa = 1.0 - dot(n, b);
  float k3 = kappa * kappa * kappa, eps = uCm * uCm;
  vec2 Ev = eps * (1.0 - dot(b, b)) / (k3 * R * R) * (n - b);
  float w = (n.x - b.x) * bd.y - (n.y - b.y) * bd.x;
  float cr = eps * w / (uCm * k3 * R);
  vec2 Er = cr * vec2(n.y, -n.x);
  float Bv = n.x * Ev.y - n.y * Ev.x, Br = -cr;            // cm·B of each

  if (uRaw) { color = uSign * vec4(Ev + Er, Bv + Br, Br); return; }

  vec3 c;
  if (uMode == 1) c = twoWay(sign(Br) * uSign * tone(abs(Br) * 5.0 * uGain));
  else if (uMode == 2) c = heat(tone(length(Ev + Er) * 2.0 * uGain));
  else if (uMode == 3) c = twoWay(sign(Bv + Br) * uSign * tone(abs(Bv + Br) * 5.0 * uGain));
  else c = heat(tone(length(Ev + Er) * abs(Bv + Br) * 25.0 * uGain * uGain));
  // A little noise, less than one step of the display, so that smooth slopes do not band.
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = vec4(c + noise / 255.0, 1.0);
}`;
