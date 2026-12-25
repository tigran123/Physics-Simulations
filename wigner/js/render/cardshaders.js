// A quantum state carried by the graphics card: physics/propagator.js and shared/fft.js
// over again in GLSL, with the sums of physics/observables.js.  render/card.js runs these
// programs; window.wigner.selftest() holds the card's state against JavaScript's, and
// `npm run check` runs that.  A change to either side is not done until it passes.
//
// W is kept two real lines to a complex one, as propagator.js transforms it: a texel
// holds, in its red and green, the same place of two neighbouring rows (for the kinetic
// part, which transforms along x) or the same momentum of two neighbouring columns (for
// the potential's, along p).  So there are two shapes of texture, for a lattice of n a
// side:
//
//   rows     n by n/2: texel (i, J) is ( W at place i of row 2J, of row 2J + 1 )
//   columns  n/2 by n: texel (I, j) is ( W at momentum j of column 2I, of column 2I + 1 )
//
// and the state at rest, between pictures, is of the first.  A transform's first stage
// can take its elements from a texture of the other shape, so nothing is spent on
// turning one into the other.
//
// No program here takes a sine, a cosine or an exponential.  Every turn that is needed
// is worked out in JavaScript, in double, and handed over in a texture: those of the
// transform, and for each part of a step the turn of every wave (physics/cardtables.js).
// What is left for the card is to add and to multiply, which every card does alike; its
// own sine is good to seven figures on one and to three on another
// (emrad/js/render/pondshaders.js has the story).
//
// And no program here multiplies by a cosine and a sine either.  A turn is made as three
// shears (`rot`, below; cardtables.js says why): the inverse transform is then the exact
// undoing of the forward one, stage by stage, and a step back the exact undoing of a
// step forward, whatever was lost of the shears' two numbers in single precision.  With
// cosines and sines a state's purity fell steadily, by a part in a thousand a minute.

/** One triangle over everything: no vertices are given, they are counted. */
export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(2.0 * p - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 o;

/**
 * z turned by the angle whose two numbers are ts (cardtables.js, shears): three shears,
 * and half a turn besides where the two numbers are of the same sign.  With way = −1.0,
 * the same undone: the shears backwards, which is exact whatever ts was rounded to.
 */
vec2 rot(vec2 z, vec2 ts, float way) {
  bool about = ts.x * ts.y > 0.0;            // half a turn besides
  float t = way * ts.x, s = way * (about ? -ts.y : ts.y);
  z.x += t * z.y;
  z.y += s * z.x;
  z.x += t * z.y;
  return about ? -z : z;
}
`;

/**
 * One stage of the transform along one axis (shared/fft.js).
 *
 * Forward, every element is the sum or the difference of two, uHalf apart, the second
 * of them turned back by its root's angle.  The first stage takes its elements from
 * where the reversal of their indices' bits puts them, and may take them from a texture
 * of the other shape.
 *
 * The inverse transform is not the forward one with the turns the other way, as it is
 * in fft.js: it is the forward one undone, its stages in the reverse order and each of
 * them undone.  Of a sum and a difference, half their sum is the first element again,
 * and half their difference, turned forward by the root's angle, the second.  The last
 * stage to be undone is the first that was done, and puts every element back where the
 * reversal of bits took it from.  The halves make up the division by the length.
 */
export const FFT = HEAD + `
uniform sampler2D uSrc;
uniform sampler2D uRoots;     // the turns by 2πj/n, j < n/2, in one row
uniform int uAxis;            // 0: along x, in a texture of rows; 1: along p, in one of columns
uniform int uHalf;            // half the length of this stage's groups
uniform int uStride;          // n over the length of this stage's groups: the step through uRoots
uniform int uBits;            // log₂ n
uniform bool uInverse;
uniform int uEnd;             // forward: 1, the first stage; 2, the first, from the other shape.  Inverse: 1, the last.  Else 0
int reversed(int i) {
  int r = 0;
  for (int b = 0; b < uBits; b++) r = (r << 1) | ((i >> b) & 1);
  return r;
}
vec2 at(int i, ivec2 p) { return texelFetch(uSrc, uAxis == 0 ? ivec2(i, p.y) : ivec2(p.x, i), 0).rg; }
vec2 element(int i, ivec2 p) {
  if (uEnd == 0) return at(i, p);
  i = reversed(i);
  if (uEnd == 1) return at(i, p);
  // Two real numbers of W, from the two texels of the other shape that hold them.
  vec4 a, b;
  if (uAxis == 0) { a = texelFetch(uSrc, ivec2(i >> 1, 2 * p.y), 0); b = texelFetch(uSrc, ivec2(i >> 1, 2 * p.y + 1), 0); }
  else { a = texelFetch(uSrc, ivec2(2 * p.x, i >> 1), 0); b = texelFetch(uSrc, ivec2(2 * p.x + 1, i >> 1), 0); }
  return (i & 1) == 0 ? vec2(a.r, b.r) : vec2(a.g, b.g);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int i = uAxis == 0 ? p.x : p.y;
  if (uInverse && uEnd == 1) i = reversed(i);
  int j = i % (2 * uHalf);
  bool low = j < uHalf;
  int first = low ? i : i - uHalf;
  vec2 ts = texelFetch(uRoots, ivec2((low ? j : j - uHalf) * uStride, 0), 0).xy;
  if (uInverse) {
    vec2 sum = at(first, p), difference = at(first + uHalf, p);
    o = vec4(low ? 0.5 * (sum + difference) : rot(0.5 * (sum - difference), ts, 1.0), 0.0, 0.0);
  } else {
    vec2 a = element(first, p), b = rot(element(first + uHalf, p), ts, -1.0);
    o = vec4(low ? a + b : a - b, 0.0, 0.0);
  }
}`;

/**
 * A part of a step: turn() of propagator.js.  The texel is the transform of a + i·b, a
 * and b two real lines.  The two transforms are taken apart (A at −k is the conjugate of
 * A at k, and so for B), A turned by its own angle and B by its, and put together again.
 * The waves at nothing and at the top are left as they are.
 */
export const TURN = HEAD + `
uniform sampler2D uSrc;
uniform sampler2D uTable;     // at wave k of a pair: the turn for the first line, then the one for the second
uniform int uAxis;
uniform int uN;
uniform float uSign;          // +1 forward in time, −1 back
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int q = uAxis == 0 ? p.x : p.y, top = uN / 2;
  if (q == 0 || q == top) { o = vec4(texelFetch(uSrc, p, 0).rg, 0.0, 0.0); return; }
  int k = q < top ? q : uN - q;
  ivec2 at = uAxis == 0 ? ivec2(k, p.y) : ivec2(p.x, k), mirror = uAxis == 0 ? ivec2(uN - k, p.y) : ivec2(p.x, uN - k);
  vec2 z = texelFetch(uSrc, at, 0).rg, y = texelFetch(uSrc, mirror, 0).rg;
  vec4 t = texelFetch(uTable, at, 0);
  vec2 a = 0.5 * vec2(z.x + y.x, z.y - y.y), b = 0.5 * vec2(z.y + y.y, y.x - z.x);      // A and B at k
  vec2 A = rot(a, t.xy, -uSign), B = rot(b, t.zw, -uSign);                                // times exp(−i·angle), forward in time
  o = q < top ? vec4(A.x - B.y, A.y + B.x, 0.0, 0.0)                                      // A + iB at k
              : vec4(A.x + B.y, B.x - A.y, 0.0, 0.0);                                     // conj(A) + i·conj(B) at −k
}`;

/** A texture as it is, into another. */
export const COPY = HEAD + `
uniform sampler2D uSrc;
void main() { o = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); }`;

// ---- The sums.  Sixteen at a time, and then sixteen of those: a sum of four thousand
// single numbers taken in one go would lose in its last terms what it had in its first.

/**
 * Along each row of W (observables.js, sums): ΣW, ΣW·ξ, ΣW², Σ|W| over sixteen places,
 * ξ being the place's number counted from the middle of the row.  From the state, a
 * texture of rows; one texel for each sixteen places of each row.
 */
export const ROWS = HEAD + `
uniform sampler2D uState;
uniform int uN;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = vec4(0.0);
  for (int g = 0; g < 16; g++) {
    int i = 16 * p.x + g;
    if (i >= uN) break;
    vec4 t = texelFetch(uState, ivec2(i, p.y >> 1), 0);
    float w = (p.y & 1) == 0 ? t.r : t.g;
    s += vec4(w, w * float(i - uN / 2), w * w, abs(w));
  }
  o = s;
}`;

/** Down each column of W: ΣW over sixteen pairs of rows. */
export const COLS = HEAD + `
uniform sampler2D uState;
uniform int uN;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = 0.0;
  for (int g = 0; g < 16; g++) {
    int J = 16 * p.y + g;
    if (2 * J >= uN) break;
    vec4 t = texelFetch(uState, ivec2(p.x, J), 0);
    s += t.r + t.g;
  }
  o = vec4(s, 0.0, 0.0, 0.0);
}`;

/**
 * Of a texture transformed along uAxis, over sixteen waves: the sum of the squares of
 * all but the wave at nothing, and of those in the upper third of the lattice's waves
 * (observables.js, fineness).  The transform of a pair a + i·b has at k and at −k
 * together twice what a's and b's own have at k, so nothing need be taken apart.
 */
export const POWER = HEAD + `
uniform sampler2D uSrc;
uniform int uAxis;
uniform int uN;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 s = vec2(0.0);
  for (int g = 0; g < 16; g++) {
    int q = 16 * (uAxis == 0 ? p.x : p.y) + g;
    if (q >= uN) break;
    vec2 z = texelFetch(uSrc, uAxis == 0 ? ivec2(q, p.y) : ivec2(p.x, q), 0).rg;
    float e = dot(z, z);
    int k = q < uN - q ? q : uN - q;
    if (q > 0) s.x += e;
    if (3 * k > uN) s.y += e;
  }
  o = vec4(s, 0.0, 0.0);
}`;

/** Of two states, over sixteen places of a pair of rows: Σ|a − b| and Σ|b| (observables.js, misfit). */
export const MISFIT = HEAD + `
uniform sampler2D uA;
uniform sampler2D uB;
uniform int uN;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 s = vec2(0.0);
  for (int g = 0; g < 16; g++) {
    int i = 16 * p.x + g;
    if (i >= uN) break;
    vec2 a = texelFetch(uA, ivec2(i, p.y), 0).rg, b = texelFetch(uB, ivec2(i, p.y), 0).rg;
    s += vec2(abs(a.x - b.x) + abs(a.y - b.y), abs(b.x) + abs(b.y));
  }
  o = vec4(s, 0.0, 0.0);
}`;

/** Sums of sums: up to sixteen texels along uAxis into one. */
export const ADD = HEAD + `
uniform sampler2D uSrc;
uniform int uAxis;
uniform int uGroup;           // how many go into one, sixteen at most
uniform int uLimit;           // how many there are along the axis
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = vec4(0.0);
  for (int g = 0; g < 16; g++) {
    if (g >= uGroup) break;
    int q = uGroup * (uAxis == 0 ? p.x : p.y) + g;
    if (q >= uLimit) break;
    s += texelFetch(uSrc, uAxis == 0 ? ivec2(q, p.y) : ivec2(p.x, q), 0);
  }
  o = s;
}`;

// ---- The current of W (physics/current.js).  Along p it is W transformed, every wave
// multiplied by its chord's slope, and transformed back; along x, with p²/2m, W times
// the velocity.  Each is kept as it is made: the one along x in a texture of rows, the
// one along p in a texture of columns.

/**
 * A texture transformed along uAxis, every wave of each of its two lines multiplied by
 * that line's own real number.  The multipliers are even in the wave's number, so the
 * two transforms are taken apart and put together as in TURN, and the waves at nothing
 * and at the top, where each transform is real, are simply multiplied.
 */
export const SCALE = HEAD + `
uniform sampler2D uSrc;
uniform sampler2D uTable;     // at wave k of a pair: the multiplier for the first line, and for the second
uniform int uAxis;
uniform int uN;
uniform float uSign;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int q = uAxis == 0 ? p.x : p.y, top = uN / 2;
  int k = q <= top ? q : uN - q;
  ivec2 at = uAxis == 0 ? ivec2(k, p.y) : ivec2(p.x, k), mirror = uAxis == 0 ? ivec2(uN - k, p.y) : ivec2(p.x, uN - k);
  vec2 m = uSign * texelFetch(uTable, at, 0).rg, z = texelFetch(uSrc, at, 0).rg;
  if (q == 0 || q == top) { o = vec4(m.x * z.x, m.y * z.y, 0.0, 0.0); return; }
  vec2 y = texelFetch(uSrc, mirror, 0).rg;
  vec2 A = m.x * 0.5 * vec2(z.x + y.x, z.y - y.y), B = m.y * 0.5 * vec2(z.y + y.y, y.x - z.x);
  o = q < top ? vec4(A.x - B.y, A.y + B.x, 0.0, 0.0) : vec4(A.x + B.y, B.x - A.y, 0.0, 0.0);
}`;

/** W times the velocity p/m of its row: the current along x for the energy p²/2m. */
export const VELOCITY = HEAD + `
uniform sampler2D uState;
uniform vec3 uP;              // the lowest momentum, the step from one to the next, and one over the mass
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 w = texelFetch(uState, p, 0).rg;
  float j = float(2 * p.y);
  o = vec4(w.x * (uP.x + j * uP.y) * uP.z, w.y * (uP.x + (j + 1.0) * uP.y) * uP.z, 0.0, 0.0);
}`;

const FLOW = HEAD + `
uniform sampler2D uJx;        // the current along x, a texture of rows
uniform sampler2D uJp;        // and along p, one of columns
uniform int uN;
vec2 current(int i, int j) {
  vec4 a = texelFetch(uJx, ivec2(i, j >> 1), 0), b = texelFetch(uJp, ivec2(i >> 1, j), 0);
  return vec2((j & 1) == 0 ? a.r : a.g, (i & 1) == 0 ? b.r : b.g);
}
`;

/** The current at thirty-two by thirty-two places spread evenly over the lattice: the arrows (service.js). */
export const ARROWS = FLOW + `
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  o = vec4(current(((2 * p.x + 1) * uN) / 64, ((2 * p.y + 1) * uN) / 64), 0.0, 0.0);
}`;

/**
 * The square of the current's size, x and p made comparable by the box's sides, the
 * greatest of uGroup places along a row: the first of the stages that find the greatest
 * in each block of the lattice (current.js, stagnation).
 */
export const SIZE = FLOW + `
uniform int uGroup;
uniform vec2 uBox;            // one over the box's sides
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = 0.0;
  for (int g = 0; g < 16; g++) {
    if (g >= uGroup) break;
    int i = uGroup * p.x + g;
    if (i >= uN) break;
    vec2 v = current(i, p.y) * uBox;
    s = max(s, dot(v, v));
  }
  o = vec4(s, 0.0, 0.0, 0.0);
}`;

/** The greatest of up to sixteen texels along uAxis. */
export const MOST = HEAD + `
uniform sampler2D uSrc;
uniform int uAxis;
uniform int uGroup;
uniform int uLimit;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float s = 0.0;
  for (int g = 0; g < 16; g++) {
    if (g >= uGroup) break;
    int q = uGroup * (uAxis == 0 ? p.x : p.y) + g;
    if (q >= uLimit) break;
    s = max(s, texelFetch(uSrc, uAxis == 0 ? ivec2(q, p.y) : ivec2(p.x, q), 0).r);
  }
  o = vec4(s, 0.0, 0.0, 0.0);
}`;

/**
 * Where the current stands still: for sixteen lattice squares, four by four, how many
 * times its direction goes round each, counted as current.js counts it (crossing, there:
 * no angle is reckoned).  A square in a block where the current nowhere reaches uLeast
 * is passed over.  The sixteen answers go into one texel of four bytes, two bits a
 * square (nothing, once anticlockwise, once clockwise), a byte to each row of four: so
 * that a lattice of four thousand a side is read back in four megabytes, and what comes
 * back says of every square exactly what JavaScript would.
 */
export const WIND = FLOW + `
uniform sampler2D uMost;      // the greatest size² in each block of uBlock points a side
uniform int uBlock;
uniform float uLeast;
int crossing(vec2 u, vec2 w) {
  float c = u.x * w.y - u.y * w.x;
  if (u.y < 0.0 && w.y >= 0.0) return c > 0.0 ? 1 : 0;
  if (w.y < 0.0 && u.y >= 0.0) return c < 0.0 ? -1 : 0;
  return 0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 v[25];
  for (int b = 0; b < 5; b++) for (int a = 0; a < 5; a++) v[5 * b + a] = current(min(4 * p.x + a, uN - 1), min(4 * p.y + b, uN - 1));
  ivec4 rows = ivec4(0);
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) {
    int i = 4 * p.x + a, j = 4 * p.y + b;
    if (i >= uN - 1 || j >= uN - 1) continue;
    if (texelFetch(uMost, ivec2(i / uBlock, j / uBlock), 0).r < uLeast) continue;
    vec2 A = v[5 * b + a], B = v[5 * b + a + 1], C = v[5 * b + a + 6], D = v[5 * b + a + 5];      // round the square, anticlockwise
    int turns = crossing(A, B) + crossing(B, C) + crossing(C, D) + crossing(D, A);
    rows[b] |= (turns > 0 ? 1 : turns < 0 ? 2 : 0) << (2 * a);
  }
  o = vec4(rows) / 255.0;
}`;
