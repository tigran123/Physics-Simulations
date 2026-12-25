// What the graphics card is handed so that it can carry a quantum state (render/card.js):
// everything that is worked out once, here, in double precision, and sent across as
// 32-bit numbers to become a texture.  The card itself only adds and multiplies.
//
// The card keeps W two real lines to a complex one, as propagator.js transforms it: two
// rows as the real and the imaginary part of one row for the kinetic part, two columns
// for the potential's.  So everything here comes in pairs.
//
//   paired(W)      the state, a row of pairs to two rows of W: for a texture nx by np/2,
//                  two numbers to a texel, (W of row 2J, W of row 2J + 1).
//   table(prop, 'T', a)   the turns by a·RT, propagator.js's kinetic rates: a texture
//                  nx/2 + 1 by np/2, four numbers to a texel, at (k, J) the turn for
//                  wave k of row 2J, then the one for row 2J + 1.
//   table(prop, 'U', a)   those by −a·RU, the potential's (every multiplier is written
//                  exp(−i·angle), and the potential's angle is −dt·RU): nx/2 by np/2 + 1,
//                  at (I, l) for wave l of column 2I, then of column 2I + 1.
//   roots(n)       the turns of the transform itself, by 2πj/n for j < n/2.
//   chords(flow, 'JU')    the chords' slopes that make the current along p (current.js),
//                  for the waves from nothing to the highest: nx/2 by np/2 + 1, two
//                  numbers to a texel, at (I, l) the slope for wave l of column 2I, then
//                  of column 2I + 1.  And 'JT', those of the current along x, which a
//                  relativistic energy has: nx/2 + 1 by np/2, at (k, J) for rows 2J, 2J + 1.
//
// The rates are the Propagator's own arrays, so the card turns W by exactly the angles
// JavaScript does; and the angles are multiplied out here, in double, because a card's
// own cosine is not to be trusted (render/cardshaders.js).
//
// A step of dt takes the tables T(dt), T(dt/2) and U(dt): a whole kinetic step, half a
// one, and the potential's.
//
// A turn is not handed over as a cosine and a sine.  In single precision the pair
// (cos, sin) is a number of modulus one only to seven figures, a fixed little more or
// less for each angle, and a card that multiplies by it shrinks or swells what it turns
// by that much every time.  Worst in the transform: there and back with such roots is
// not quite doing nothing, by a fixed amount that every step then repeats, and the
// purity of a state, which nothing in the physics moves, was seen to fall by three
// parts in ten million a picture, a part in a thousand a minute.  So a turn by θ is
// handed over as the two numbers of three shears,
//
//     u += t·v,   v += s·u,   u += t·v,       t = −tan(θ/2),   s = sin θ,
//
// which together are that rotation, and which have this over a cosine and a sine: done
// backwards with −t and −s they are undone exactly, however t and s were rounded.  The
// card's transform back is then the true undoing of its transform there, a turn back in
// time the true undoing of a turn forward, and what is left of single precision is the
// rounding of each sum as it is made, which goes this way and that and heaps up nowhere.
// (`shears` has how the angles beyond a quarter turn are handed over.)

import { sums, fromSums, densities } from './observables.js';

/** W, a row to a momentum, as pairs of rows. */
export function paired(W, nx, np) {
  const out = new Float32Array(nx * np);
  for (let J = 0; J < np / 2; J++) {
    const a = 2 * J * nx, b = a + nx, o = 2 * J * nx;
    for (let i = 0; i < nx; i++) { out[o + 2 * i] = W[a + i]; out[o + 2 * i + 1] = W[b + i]; }
  }
  return out;
}

/** And back: what the card holds, as W. */
export function unpaired(pairs, nx, np, per = 2, out = new Float32Array(nx * np)) {
  for (let J = 0; J < np / 2; J++) {
    const a = 2 * J * nx, b = a + nx, o = per * J * nx;
    for (let i = 0; i < nx; i++) { out[a + i] = pairs[o + per * i]; out[b + i] = pairs[o + per * i + 1]; }
  }
  return out;
}

const PI = Math.PI, TINY = 1e-30;

/**
 * The two numbers of a turn by theta, written into out[o] and out[o + 1].
 *
 * The shears serve a turn of a quarter of a circle at most either way: beyond that
 * tan(θ/2) grows without bound.  A turn of more is one of at most a quarter with half a
 * turn besides, which is a change of both signs and costs nothing.  That half turn is
 * told by the two numbers' signs: t and s are of opposite signs for every angle (or both
 * nothing), so where a half turn goes with them s is handed over with its sign changed,
 * and two numbers of the same sign say so (render/cardshaders.js, rot).  A half turn and
 * no more would be two noughts, which have no sign to agree in: two numbers too small to
 * shear anything stand for it.
 */
export function shears(theta, out, o) {
  let th = theta % (2 * PI), half = false;
  if (th > PI) th -= 2 * PI; else if (th <= -PI) th += 2 * PI;
  if (th > PI / 2) { th -= PI; half = true; } else if (th < -PI / 2) { th += PI; half = true; }
  const t = -Math.tan(th / 2), s = Math.sin(th);
  if (!half) { out[o] = t; out[o + 1] = s; }
  else if (t === 0 || s === 0) { out[o] = TINY; out[o + 1] = TINY; }
  else { out[o] = t; out[o + 1] = -s; }
}

/** The turn two such numbers stand for, as its cosine and sine: for the tests, and for whoever reads a table. */
export function turnOf(t, s) {
  const half = t * s > 0;
  if (half) s = -s;
  return half ? [-(1 + t * s), -s] : [1 + t * s, s];
}

/** The turns of a transform of length n: by 2πj/n, for j < n/2. */
export function roots(n) {
  const data = new Float32Array(n);
  for (let j = 0; j < n / 2; j++) shears((2 * PI * j) / n, data, 2 * j);
  return data;
}

/** The turns of a part of a step: { kind, factor, width, height, data }. */
export function table(prop, kind, factor) {
  const { nx, np } = prop.grid;
  if (kind === 'T') {
    const w = nx / 2 + 1, height = np / 2, rate = prop.rateT, data = new Float32Array(4 * w * height);
    for (let J = 0; J < height; J++) {
      const a = 2 * J * w, b = a + w;
      for (let k = 0, o = 4 * J * w; k < w; k++, o += 4) {
        shears(factor * rate[a + k], data, o);
        shears(factor * rate[b + k], data, o + 2);
      }
    }
    return { kind, factor, width: w, height, data };
  }
  const w = np / 2 + 1, width = nx / 2, rate = prop.rateU, data = new Float32Array(4 * width * w);
  for (let I = 0; I < width; I++) {
    const a = 2 * I * w, b = a + w;
    for (let l = 0; l < w; l++) {
      const o = 4 * (l * width + I);
      shears(-factor * rate[a + l], data, o);
      shears(-factor * rate[b + l], data, o + 2);
    }
  }
  return { kind, factor, width, height: w, data };
}

/**
 * The chords' slopes of a Current (current.js) as the card takes them: { kind, factor,
 * width, height, per, data }, `per` the numbers to a texel.  They are even in the wave's
 * number, so half of them are handed over.  Null where there are none: with p²/2m the
 * current along x is W times the velocity, and wants no table.
 */
export function chords(flow, kind) {
  const { nx, np } = flow.grid;
  if (kind === 'JU') {
    const from = flow.chordU, width = nx / 2, height = np / 2 + 1, data = new Float32Array(2 * width * height);
    for (let I = 0; I < width; I++) for (let l = 0; l < height; l++) {
      const o = 2 * (l * width + I);
      data[o] = from[2 * I * np + l]; data[o + 1] = from[(2 * I + 1) * np + l];
    }
    // (None is beyond single numbers, the chords that run up a wall being nothing: current.js.  But were one.)
    for (let o = 0; o < data.length; o++) if (!Number.isFinite(data[o])) data[o] = 0;
    return { kind, factor: 0, width, height, per: 2, data };
  }
  const from = flow.chordT;
  if (!from) return null;
  const width = nx / 2 + 1, height = np / 2, data = new Float32Array(2 * width * height);
  for (let J = 0; J < height; J++) for (let k = 0; k < width; k++) {
    const o = 2 * (J * width + k);
    data[o] = from[2 * J * nx + k]; data[o + 1] = from[(2 * J + 1) * nx + k];
  }
  return { kind, factor: 0, width, height, per: 2, data };
}

/**
 * The beginning, of an engine made for it (engine.js, on the lattice): the first state
 * as pairs, and of it, in double, what a picture carries: the numbers, the two
 * densities, and the greatest |W|, which settles the picture's scale.
 */
export function first(engine) {
  const { grid, W } = engine, { nx, np } = grid, s = sums(grid, W);
  const d = densities(grid, s);
  let top = 0;
  for (let i = 0; i < W.length; i++) { const a = W[i] < 0 ? -W[i] : W[i]; if (a > top) top = a; }
  return {
    n: nx, dt: engine.dt, top,
    W: paired(W, nx, np), rho: new Float32Array(d.rho), eta: new Float32Array(d.eta),
    obs: fromSums(grid, s, { T: engine.prop.kin.T, U: engine.scene.U, hbar: engine.hbar }),
  };
}

/**
 * The lattice's sums (observables.js) from the card's: for every row the four numbers
 * ΣW, ΣW·ξ, ΣW², Σ|W|, ξ being a place's number counted from the middle of the row (a
 * card's single numbers keep a sum about nothing better than one about a far-off x),
 * and for every column ΣW.
 */
export function cardSums(grid, rows, cols) {
  const { nx, np, dx } = grid, mid = grid.x0 + (nx / 2) * dx;
  const row = new Float64Array(np), rowX = new Float64Array(np), squares = new Float64Array(np), absolute = new Float64Array(np);
  const col = new Float64Array(nx);
  for (let j = 0; j < np; j++) {
    row[j] = rows[4 * j]; rowX[j] = mid * rows[4 * j] + dx * rows[4 * j + 1];
    squares[j] = rows[4 * j + 2]; absolute[j] = rows[4 * j + 3];
  }
  for (let i = 0; i < nx; i++) col[i] = cols[4 * i];
  return { row, rowX, squares, absolute, col };
}
