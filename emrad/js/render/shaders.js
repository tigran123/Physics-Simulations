// The field of the charges, computed for every pixel on the graphics card.
//
// The two fragment shaders below are physics/retarded.js and physics/field.js over again
// in GLSL.  EXACT finds, for each charge, the retarded time for the pixel's point and
// evaluates the Liénard–Wiechert field there; INTEGRAL sums the history integral, for
// when a charge is or lately was faster than light in the medium and the first has no
// answer.  Either adds up what the charges give, each with its sign.  They must stay the
// same as the JavaScript; FieldMap.selftest() renders the raw numbers and compares them
// with the JavaScript's, point by point.
//
// The histories come in as one texture, 1024 texels wide, eight rows to a charge: sample
// i of charge c, counted from the oldest, is at (i mod 1024, 8c + i div 1024) with
// position in .xy and velocity in .zw, and four rows further down its acceleration in
// .xy.  Positions are relative to the camera's point and times are counted back from
// now, so that 32-bit floats are enough however long the simulator has been running and
// however far a charge has gone.  There are never more than four charges (MAX_CHARGES of
// physics/presets.js), and the loops below are that long.

export const VERTEX = `#version 300 es
// One triangle that covers the screen, from the vertex number alone.
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uHist;
uniform int uN;          // samples held, oldest first
uniform float uH;        // time between samples
uniform float uCm;       // light speed in the medium
uniform int uCount;      // how many charges
uniform float uSigns[4]; // and the sign of each
uniform vec2 uCentre;    // the camera's point, in this buffer's pixels
uniform float uUnit;     // units of length per pixel
uniform int uMode;       // 0 the bare page, 1 radiation, 2 |E|, 3 B, 4 energy flow
uniform float uGain;
uniform int uRaw;        // write numbers, not the picture: 1 the field and 2 the flux function, for the self-test; 3 the colour with the flux function beside it, for SCREEN below
uniform vec3 uBack;      // the page's background: the colour of no field
uniform float uLight;    // 1 on a light page, 0 on a dark one
out vec4 color;

ivec2 cell(int c, int i) { return ivec2(i & 1023, 8 * c + (i >> 10)); }
float age(int i) { return float(uN - 1 - i) * uH; }        // how long ago sample i was

// For a quantity that has no sign: from the page's own colour, on a dark page up through
// violet and orange to pale yellow, on a light one down through yellow and red to
// purple (no darker: the lines over it are dark).  Either way the stronger the field, the farther from the page.
vec3 heat(float t) {
  t = clamp(t, 0.0, 1.0);
  if (uLight > 0.5) {
    vec3 c = mix(uBack, vec3(1.0, 0.89, 0.52), smoothstep(0.0, 0.25, t));
    c = mix(c, vec3(0.97, 0.55, 0.24), smoothstep(0.25, 0.5, t));
    c = mix(c, vec3(0.76, 0.17, 0.36), smoothstep(0.5, 0.78, t));
    return mix(c, vec3(0.45, 0.10, 0.48), smoothstep(0.78, 1.0, t));
  }
  vec3 c = mix(uBack, vec3(0.21, 0.06, 0.42), smoothstep(0.0, 0.25, t));
  c = mix(c, vec3(0.72, 0.21, 0.45), smoothstep(0.25, 0.5, t));
  c = mix(c, vec3(0.98, 0.56, 0.32), smoothstep(0.5, 0.78, t));
  return mix(c, vec3(1.0, 0.97, 0.78), smoothstep(0.78, 1.0, t));
}
// For a quantity with a sign: blue below zero, red above, the page's colour at zero.
vec3 twoWay(float x) {
  float t = clamp(abs(x), 0.0, 1.0);
  if (uLight > 0.5) {
    // A tint on white is harder to see than a glow on black: weak fields get a lift.
    vec3 base = x > 0.0 ? vec3(0.83, 0.10, 0.08) : vec3(0.05, 0.27, 0.85);
    return mix(uBack, base, pow(t, 0.72));
  }
  vec3 base = x > 0.0 ? vec3(0.92, 0.20, 0.13) : vec3(0.10, 0.38, 0.98);
  return mix(uBack, mix(base, vec3(1.0), 0.5 * t * t * t) * 0.92, t);
}
// Squeezes any size into 0..1: straight at first, then ever slower.
float tone(float x) { return x / (1.0 + x); }

// The colour for a field E, with cm·B of the whole field and of what is to be shown as
// "radiation".
vec3 tint(vec2 E, float B, float Brad) {
  if (uMode == 0) return uBack;
  if (uMode == 1) return twoWay(sign(Brad) * tone(abs(Brad) * 5.0 * uGain));
  if (uMode == 2) return heat(tone(length(E) * 2.0 * uGain));
  if (uMode == 3) return twoWay(sign(B) * tone(abs(B) * 5.0 * uGain));
  return heat(tone(length(E) * abs(B) * 25.0 * uGain * uGain));
}
// A little noise, less than one step of the display, so that smooth slopes do not band.
float grainOf(vec2 at) { return (fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; }
vec4 paint(vec2 E, float B, float Brad) { return vec4(tint(E, B, Brad) + grainOf(gl_FragCoord.xy), 1.0); }
`;

export const EXACT = COMMON + `
uniform int uFirst;      // use the history from this sample on (see retarded.js)

// The field lines of charges that all stay on one axis, drawn here because here they
// cost nothing: they are the curves on which the flux function ψ of physics/flux.js is
// half a step off a whole number of steps, and ψ needs only what the field needs, each
// charge's place and speed when it sent what arrives.
uniform vec4 uAxis;      // a point of the axis, and its direction
uniform float uStep;     // ψ from one line to the next; 0: no lines
uniform vec4 uLine;      // their colour, and how solid
uniform float uWidth;    // half their width, in this buffer's pixels

float reachLeft(int c, int i, vec2 p) {                     // > 0: light from sample i of charge c has passed p
  return uCm * age(i) - distance(p, texelFetch(uHist, cell(c, i), 0).xy);
}

// The state of charge c a fraction u of the way from sample j to the next.
//
// As History.sample of trajectory.js: the position is the quintic through position,
// velocity and acceleration; the velocity is the cubic through the stored velocities and
// accelerations; the acceleration is that cubic's slope.  The velocity and acceleration
// are NOT the quintic's derivatives, and this is why: a position is known here to one
// part in ten million, a float's worth, and differentiating twice over a step of 1/64
// divides that by the step squared, which would put a false acceleration of a tenth of a
// unit into every pixel, and a false radiation with it.
void between(int c, int j, float u, out vec2 r, out vec2 v, out vec2 a) {
  vec4 s0 = texelFetch(uHist, cell(c, j), 0), s1 = texelFetch(uHist, cell(c, j + 1), 0);
  vec2 a0 = texelFetch(uHist, cell(c, j) + ivec2(0, 4), 0).xy;
  vec2 a1 = texelFetch(uHist, cell(c, j + 1) + ivec2(0, 4), 0).xy;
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

// Charge c as it was when it sent what arrives at p now: r, v, a.
void sender(int c, vec2 p, out vec2 r, out vec2 v, out vec2 a) {
  if (reachLeft(c, uFirst, p) < 0.0) {
    // Earlier than the oldest sample used: uniform motion, a quadratic.
    vec4 s0 = texelFetch(uHist, cell(c, uFirst), 0);
    vec2 D = p - s0.xy;
    float T = age(uFirst);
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
    int lo = uFirst, hi = uN - 1;
    for (int k = 0; k < 13; k++) {
      if (hi - lo <= 1) break;
      int mid = (lo + hi) / 2;
      if (reachLeft(c, mid, p) >= 0.0) lo = mid; else hi = mid;
    }
    float fa = reachLeft(c, lo, p), fb = reachLeft(c, lo + 1, p);
    float u = fa - fb > 0.0 ? clamp(fa / (fa - fb), 0.0, 1.0) : 0.0;
    float ua = 0.0, ub = 1.0;
    for (int k = 0; k < 6; k++) {
      between(c, lo, u, r, v, a);
      vec2 d = p - r;
      float R = length(d);
      float f = uCm * (age(lo) - u * uH) - R;
      if (f > 0.0) ua = u; else ub = u;
      float next = u - f / ((-uCm + dot(d, v) / R) * uH);
      u = (next >= ua && next <= ub) ? next : 0.5 * (ua + ub);
    }
    between(c, lo, u, r, v, a);
  }
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCentre) * uUnit;
  vec2 E = vec2(0.0);
  float B = 0.0, Brad = 0.0;                                // cm·B: of the whole field, of the radiation
  float psi = 0.0;
  for (int c = 0; c < 4; c++) {
    if (c >= uCount) break;
    vec2 r, v, a;
    sender(c, p, r, v, a);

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

    float q = uSigns[c];
    E += q * (Ev + Er); B += q * (Bv + Br); Brad += q * Br;
    // The cosine of the angle to the axis at which that light left, in the charge's own frame.
    float cosT = dot(n, uAxis.zw), bu = dot(b, uAxis.zw);
    psi += q * (1.0 - (cosT - bu) / (1.0 - bu * cosT));
  }
  if (uRaw == 1) { color = vec4(E, B, Brad); return; }
  if (uRaw == 2) { color = vec4(psi, 0.0, 0.0, 0.0); return; }
  if (uRaw == 3) { color = vec4(tint(E, B, Brad), psi); return; }
  color = paint(E, B, Brad);
  if (uStep > 0.0) {
    // How far ψ is from the nearest line's, and how many pixels that is: ψ changes at
    // the rate ρ n²|E| across the lines, ρ being the distance from the axis.  So the
    // line has one width everywhere, without asking the card for a slope: where lines
    // crowd, or end, the card's own would be the difference of two unrelated pixels.
    float g = psi / uStep - 0.5;
    float off = abs(g - floor(g + 0.5)) * uStep;
    float rho = abs(dot(p - uAxis.xy, vec2(-uAxis.w, uAxis.z)));
    float slope = rho * length(E) / (uCm * uCm);
    float away = off / max(slope * uUnit, 1e-20);
    float a = uLine.a * (1.0 - smoothstep(uWidth - 0.5, uWidth + 0.5, away));
    color.rgb = mix(color.rgb, uLine.rgb, a);
  }
}`;

export const INTEGRAL = COMMON + `
uniform float uSigma;    // the bell's width, in time
uniform int uTaper;      // the oldest so many samples fade in

const int BLOCK = 16;
const float SUPPORT = 3.3166247903554;                      // √11: the bell ends at SUPPORT·sigma

// One sample's share of the sum of field.js: a charge at r with velocity v, so long ago.
void add(vec2 p, vec2 r, vec2 v, float ago, float weight, float w, inout vec2 E, inout float B) {
  vec2 d = p - r;
  float R = max(1e-4, length(d));
  float q = (ago - R / uCm) / w;
  float s = 1.0 - q * q;
  if (s <= 0.0) return;
  float s3 = s * s * s;
  float g = weight * s3 * s, gp = weight * (-8.0 * q * s3 / w);
  vec2 n = d / R, b = v / uCm;
  float near = g / (R * R), far = gp / (uCm * R);
  E += near * n + far * (n - b);
  B += (near + far) * (b.x * n.y - b.y * n.x);
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCentre) * uUnit;
  float w = SUPPORT * uSigma;
  float slack = w + float(BLOCK) * uH * (1.0 + 1.0 / uCm);
  int extra = int(ceil(w / uH));
  vec2 E = vec2(0.0);
  float B = 0.0;
  for (int c = 0; c < 4; c++) {
    if (c >= uCount) break;
    vec2 Ec = vec2(0.0);
    float Bc = 0.0;
    vec4 last = texelFetch(uHist, cell(c, uN - 1), 0);
    for (int k = 0; k < uN + extra; k += BLOCK) {
      // A block none of whose samples can be within the bell is passed over whole.
      if (k + BLOCK <= uN) {
        int mid = k + BLOCK / 2;
        float um = age(mid) - distance(p, texelFetch(uHist, cell(c, mid), 0).xy) / uCm;
        if (abs(um) > slack) continue;
      }
      int end = min(k + BLOCK, uN + extra);
      for (int j = k; j < end; j++) {
        if (j < uN) {
          vec4 s = texelFetch(uHist, cell(c, j), 0);
          float fade = 1.0;
          if (j < uTaper) { float f = float(j) / float(uTaper); fade = f * f * (3.0 - 2.0 * f); }
          add(p, s.xy, s.zw, age(j), fade, w, Ec, Bc);
        } else {
          // carried on past the newest sample, uniformly
          float dt = float(j - uN + 1) * uH;
          add(p, last.xy + last.zw * dt, last.zw, -dt, 1.0, w, Ec, Bc);
        }
      }
    }
    E += uSigns[c] * Ec; B += uSigns[c] * Bc;
  }
  float norm = uCm * uCm * uH * 315.0 / (256.0 * w);
  E *= norm; B *= norm;
  if (uRaw == 1) color = vec4(E, B, B);
  // There is no telling velocity field from radiation in this sum; "radiation" shows B.
  else color = paint(E, B, B);
}`;

/**
 * The second pass, for several charges.  Their field costs a retarded time for every
 * charge at every point, and on a large screen of fine pixels that is more than a frame
 * can always afford; but a field is smooth, and need not be worked out at every pixel.
 * So EXACT writes its colours, and the flux function ψ beside them, into a picture of
 * its own, as coarse as speed asks (uRaw = 3), and this draws the screen from that
 * picture, at the screen's own pixels: the colour between the picture's points in
 * proportion, and the field lines where ψ, taken in proportion too, passes a line's
 * value.  The lines are thus as sharp as the screen whatever the picture is; drawn in
 * the first pass they were as coarse as it, and on a screen that kept frames long for
 * reasons of its own they were drawn at four pixels to one.
 *
 * The slope of ψ, which sets the lines' width, is that of the same patch of four points.
 */
export const SCREEN = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uData;      // the colour in rgb, ψ in a
uniform vec2 uRatio;          // points of that picture to a pixel of this buffer, each way
uniform float uStep;          // ψ from one line to the next; 0: no lines
uniform vec4 uLine;           // their colour, and how solid
uniform float uWidth;         // half their width, in this buffer's pixels
out vec4 color;
void main() {
  ivec2 top = textureSize(uData, 0) - 1;
  vec2 d = gl_FragCoord.xy * uRatio - 0.5;
  ivec2 i = ivec2(floor(d));
  vec2 f = d - vec2(i);
  vec4 a = texelFetch(uData, clamp(i, ivec2(0), top), 0), b = texelFetch(uData, clamp(i + ivec2(1, 0), ivec2(0), top), 0);
  vec4 c = texelFetch(uData, clamp(i + ivec2(0, 1), ivec2(0), top), 0), e = texelFetch(uData, clamp(i + ivec2(1, 1), ivec2(0), top), 0);
  vec4 v = mix(mix(a, b, f.x), mix(c, e, f.x), f.y);
  vec3 col = v.rgb;
  if (uStep > 0.0) {
    vec2 slope = vec2(mix(b.a - a.a, e.a - c.a, f.y), mix(c.a - a.a, e.a - b.a, f.x)) * uRatio;      // of ψ, per pixel of this buffer
    float g = v.a / uStep - 0.5;
    float off = abs(g - floor(g + 0.5)) * uStep;
    float away = off / max(length(slope), 1e-20);
    col = mix(col, uLine.rgb, uLine.a * (1.0 - smoothstep(uWidth - 0.5, uWidth + 0.5, away)));
  }
  float noise = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(col + noise, 1.0);
}`;
