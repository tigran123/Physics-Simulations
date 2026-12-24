// The pond on the graphics card: physics/water.js and physics/fft.js over again in GLSL.
// PondMap.selftest() runs the same short script through both and compares the surfaces,
// and `npm run check` runs that; a change to either side is not done until it passes.
//
// The pond's state is one texture, a texel to a Fourier component (kx across, ky up, in
// the transform's own order: 0, 1, …, n/2 − 1, −n/2, …, −1), holding the complex height
// in its red and green and the complex rate of change in its blue and alpha.  Every
// program here reads one such texture and writes another.
//
// No program here takes a sine, a cosine or an exponential.  Every one that is needed is
// worked out in JavaScript and handed over in a small texture of two rows, the first for
// the columns of the grid and the second for its rows ("uLine" below).  What is left for
// the card is to add and to multiply, which every card does alike; its own sine is good
// to seven figures on one and to three on another (the software renderer that headless
// Chrome falls back on is of the second kind, and the check found it out).

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform ivec2 uN;             // the grid: components each way
out vec4 o;

vec2 turn(vec2 z, vec2 c) { return vec2(z.x * c.x - z.y * c.y, z.x * c.y + z.y * c.x); }
`;

/**
 * One step: Pond.step().  Each component swings about the dimple the fingers would hold
 * at their mid-step places, the sum of ± S e^(−ik·u) over them, and is carried over the
 * step by its own matrix.  There are never more than four fingers: one to a charge.
 */
export const STEP = HEAD + `
uniform sampler2D uState;
uniform sampler2D uP;         // the matrix of each component for this step: p11, p12, p21, p22
uniform sampler2D uS;         // the dimple's components
uniform sampler2D uLine;      // each finger's place, two rows a finger: e^(−i kx ux) for each column, then e^(−i ky uy) for each row
uniform int uFingers;         // how many; none: the water left to itself
uniform float uPush[4];       // +1 for a finger that presses, −1 for one that lifts
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, p, 0), P = texelFetch(uP, p, 0);
  vec2 rest = vec2(0.0);
  for (int f = 0; f < 4; f++) {
    if (f >= uFingers) break;
    rest += uPush[f] * turn(texelFetch(uLine, ivec2(p.x, 2 * f), 0).xy, texelFetch(uLine, ivec2(p.y, 2 * f + 1), 0).xy);
  }
  rest *= texelFetch(uS, p, 0).r;
  vec2 h = s.xy - rest, v = s.zw;
  o = vec4(rest + P.x * h + P.y * v, P.z * h + P.w * v);
}`;

/** Pond.shift(): the box moved by whole cells is a turn of every component. */
export const SHIFT = HEAD + `
uniform sampler2D uState;
uniform sampler2D uLine;      // the turn for each column, and for each row
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 c = turn(texelFetch(uLine, ivec2(p.x, 0), 0).xy, texelFetch(uLine, ivec2(p.y, 1), 0).xy);
  vec4 s = texelFetch(uState, p, 0);
  o = vec4(turn(s.xy, c), turn(s.zw, c));
}`;

/**
 * One stage of the transform along one axis (fft.js): every element is the sum or the
 * difference of two, `uHalf` apart, one of them turned.  The first stage takes its
 * elements from where the reversal of their indices' bits puts them; the last of an
 * inverse transform divides by the length.  Both complex numbers of a texel go through
 * together.
 */
export const FFT = HEAD + `
uniform sampler2D uSrc;
uniform sampler2D uLine;      // e^(2πi j/n), j < n/2: row 0 for the length along x, row 1 for that along y
uniform int uAxis;            // 0 along x, 1 along y
uniform int uHalf;            // half the length of this stage's groups
uniform int uStride;          // n over the length of this stage's groups: the step through uLine
uniform int uBits;            // log₂ of the length along the axis
uniform bool uFirst;
uniform float uSign;          // −1 forward, +1 inverse
uniform float uScale;
int reversed(int i) {
  int r = 0;
  for (int b = 0; b < uBits; b++) r = (r << 1) | ((i >> b) & 1);
  return r;
}
vec4 element(int i, ivec2 p) {
  if (uFirst) i = reversed(i);
  return texelFetch(uSrc, uAxis == 0 ? ivec2(i, p.y) : ivec2(p.x, i), 0);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int i = uAxis == 0 ? p.x : p.y;
  int j = i % (2 * uHalf);
  bool low = j < uHalf;
  int k = low ? j : j - uHalf;
  vec4 a = element(low ? i : i - uHalf, p), b = element(low ? i + uHalf : i, p);
  vec2 w = texelFetch(uLine, ivec2(k * uStride, uAxis), 0).xy;
  w.y *= uSign;
  vec4 wb = vec4(turn(b.xy, w), turn(b.zw, w));
  o = (low ? a + wb : a - wb) * uScale;
}`;

/**
 * The sponge, Pond.absorb(): in place, the height and its rate are damped towards the
 * box's edges.  They are real there; what the transform's rounding left in their
 * imaginary parts is dropped.
 */
export const SPONGE = HEAD + `
uniform sampler2D uSrc;
uniform sampler2D uLine;      // what is left after the sponge, for each column and for each row
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uSrc, p, 0);
  float m = texelFetch(uLine, ivec2(p.x, 0), 0).x * texelFetch(uLine, ivec2(p.y, 1), 0).x;
  o = vec4(s.x * m, 0.0, s.z * m, 0.0);
}`;

/**
 * The picture: the surface between the grid's points by cubic B-splines, which also
 * give its slope; a crest in one colour and a trough in the other, as the field's map
 * has them (shaders.js, twoWay), and the light from the upper left.
 */
export const SHOW = HEAD + `
uniform sampler2D uSurface;   // the height where it lives, in red
uniform vec2 uOrigin;         // the pixel at which grid point (0, 0) lies
uniform float uCell;          // pixels to a cell
uniform float uGain;
uniform float uSlope;         // cells to a grid square: makes a slope per cell a slope per square
uniform vec3 uBack, uCrest, uTrough;
uniform float uLight, uRelief;

float height(ivec2 q) { return texelFetch(uSurface, ivec2(q.x & (uN.x - 1), q.y & (uN.y - 1)), 0).r; }
void weights(float f, out vec4 w, out vec4 d) {
  float g = 1.0 - f;
  w = vec4(g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, -3.0 * f * f * f + 3.0 * f * f + 3.0 * f + 1.0, f * f * f) / 6.0;
  d = vec4(-g * g, 3.0 * f * f - 4.0 * f, -3.0 * f * f + 2.0 * f + 1.0, f * f) / 2.0;
}
float tone(float x) { return x / (1.0 + x); }
void main() {
  vec2 c = (gl_FragCoord.xy - uOrigin) / uCell;
  ivec2 base = ivec2(floor(c));
  vec4 wx, dx, wy, dy;
  weights(c.x - float(base.x), wx, dx);
  weights(c.y - float(base.y), wy, dy);
  float h = 0.0, hx = 0.0, hy = 0.0;
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      float v = height(base + ivec2(i - 1, j - 1));
      h += wx[i] * wy[j] * v; hx += dx[i] * wy[j] * v; hy += wx[i] * dy[j] * v;
    }
  }
  float t = tone(abs(h) * uGain);
  vec3 tint = h > 0.0 ? uCrest : uTrough, col;
  if (uLight > 0.5) col = mix(uBack, tint, pow(t, 0.72));
  else col = mix(uBack, mix(tint, vec3(1.0), 0.5 * t * t * t) * 0.92, t);
  // A slope that faces the light, which is up and to the left, is lit; one that faces away is in shade.
  float lit = tanh(1.2 * uGain * (hx - hy) * uSlope * 0.7071);
  col = mix(col, vec3(lit > 0.0 ? 1.0 : 0.0), uRelief * abs(lit));
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  o = vec4(col + noise / 255.0, 1.0);
}`;
