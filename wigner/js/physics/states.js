// Wigner functions to start from, each in closed form.
//
// The Wigner function of a state ψ is
//
//     W(x, p) = (1/πħ) ∫ ψ*(x + y) ψ(x − y) exp(2ipy/ħ) dy
//
// real, of total 1, and with the densities for its shadows: ∫W dp = |ψ(x)|², ∫W dx =
// |φ(p)|².  It is not a probability: it may be negative, though never over a region much
// larger than ħ.  Where it is negative is where the state is doing what no classical
// ensemble can.
//
//   packet    a Gaussian of widths σx and σp about (x0, p0).  With σx·σp = ħ/2 it is a
//             pure state, the minimum the uncertainty relation allows; with more, a
//             mixture of such.  It cannot have less.
//   cat       two minimum packets superposed, ψ₁ + e^(iφ)ψ₂.  Between the two there are
//             fringes, half of them negative, as strong as the packets themselves however
//             far apart those are.
//   mixture   the same two packets, one or the other: no fringes.
//   number    the n-th level of a harmonic well, moved to (x0, p0): rings, alternately
//             positive and negative, n of them where W is nothing.
//
// A packet is ψ₀ moved by x0 and pushed by p0 with the symmetric phase,
// ψ(x) = exp(ip0(x − x0/2)/ħ)·ψ₀(x − x0), so that a cat of a packet and its mirror image
// with φ = 0 is even, and with φ = π odd.
//
// Each state is first a function W(x, p) of the whole plane (`wigner`), because the
// classical evolution wants it at points that are on no lattice (characteristics.js), and
// then that function sampled on a lattice (`make`).

/** The least σp that goes with a σx. */
export const minimalSp = (sx, hbar = 1) => hbar / (2 * sx);

/** How many widths out from its middle a Gaussian is taken to reach: e^(−21) of its top. */
const REACH = 6.5;

/**
 * exp(−(x − x0)²/2σx² − (p − p0)²/2σp²)/(2πσxσp).  Nine and a half widths out, where it
 * is e^(−45) of its top, it is called nothing and the exponential not taken: most points
 * asked about are further off than that.
 */
function gauss(x0, p0, sx, sp) {
  const a = 1 / (2 * sx * sx), b = 1 / (2 * sp * sp), norm = 1 / (2 * Math.PI * sx * sp);
  return (x, p) => { const q = a * (x - x0) * (x - x0) + b * (p - p0) * (p - p0); return q > 45 ? 0 : norm * Math.exp(-q); };
}

/** The widths a packet is given: σp is never less than the uncertainty relation allows. */
export function widths({ sx, sp }, hbar = 1) {
  const least = minimalSp(sx, hbar);
  return { sx, sp: sp === undefined || sp === null ? least : Math.max(sp, least) };
}

/**
 * ⟨ψ₁|ψ₂⟩ for two minimum packets of the same width σx, as { abs, arg }:
 * exp(−σx²Δp²/2ħ² − Δx²/8σx²) · exp(i(p₂x₁ − p₁x₂)/2ħ).
 */
export function overlap(a, b, sx, hbar = 1) {
  const dx = a.x0 - b.x0, dp = a.p0 - b.p0;
  return {
    abs: Math.exp((-sx * sx * dp * dp) / (2 * hbar * hbar) - (dx * dx) / (8 * sx * sx)),
    arg: (b.p0 * a.x0 - a.p0 * b.x0) / (2 * hbar),
  };
}

/**
 * The cat of two minimum packets, at (x1, p1) and (x2, p2), ψ₁ + e^(iφ)ψ₂:
 *
 *     W = N² [ W₁ + W₂ + (2/πħ) G(x − x̄, p − p̄) cos( (Δx(p − p̄) − Δp(x − x̄))/ħ + arg⟨ψ₁|ψ₂⟩ + φ ) ]
 *
 * G a Gaussian of the packets' own widths about the point midway (x̄, p̄), Δ the first
 * packet's place less the second's, and N² = 1/(2 + 2|⟨ψ₁|ψ₂⟩| cos(arg⟨ψ₁|ψ₂⟩ + φ)).
 */
function catFn({ x1, p1, x2, p2, sx, phase = 0 }, hbar) {
  const sp = minimalSp(sx, hbar);
  const one = gauss(x1, p1, sx, sp), two = gauss(x2, p2, sx, sp);
  const xm = 0.5 * (x1 + x2), pm = 0.5 * (p1 + p2), dx = x1 - x2, dp = p1 - p2;
  const mid = gauss(xm, pm, sx, sp);                         // 1/(πħ) at its top, as each packet's is
  const o = overlap({ x0: x1, p0: p1 }, { x0: x2, p0: p2 }, sx, hbar);
  const N2 = 1 / (2 + 2 * o.abs * Math.cos(o.arg + phase));
  return (x, p) => N2 * (one(x, p) + two(x, p)
    + 2 * mid(x, p) * Math.cos((dx * (p - pm) - dp * (x - xm)) / hbar + o.arg + phase));
}

/** Packets added as alternatives: [{ weight, x0, p0, sx, sp }], the weights made to total 1. */
function mixtureFn(parts, hbar) {
  const total = parts.reduce((s, q) => s + (q.weight ?? 1), 0);
  const fs = parts.map((q) => { const { sx, sp } = widths(q, hbar); return [(q.weight ?? 1) / total, gauss(q.x0, q.p0, sx, sp)]; });
  return (x, p) => { let s = 0; for (const [w, f] of fs) s += w * f(x, p); return s; };
}

/** Laguerre's polynomial L_n(z), by its recurrence. */
export function laguerre(n, z) {
  let a = 1, b = 1 - z;
  if (n === 0) return a;
  for (let k = 1; k < n; k++) { const c = ((2 * k + 1 - z) * b - k * a) / (k + 1); a = b; b = c; }
  return b;
}

/**
 * Level n of the well ½mω²x², moved to (x0, p0):
 * W = ((−1)ⁿ/πħ) exp(−2H/ħω) L_n(4H/ħω), H the well's energy reckoned from (x0, p0).
 */
function numberFn({ n, omega, m = 1, x0 = 0, p0 = 0 }, hbar) {
  const sign = n % 2 ? -1 : 1, norm = 1 / (Math.PI * hbar);
  return (x, p) => {
    const q = x - x0, k = p - p0;
    const z = (2 * ((k * k) / (2 * m) + 0.5 * m * omega * omega * q * q)) / (hbar * omega);
    return sign * norm * Math.exp(-z) * laguerre(n, 2 * z);
  };
}

export const KINDS = ['packet', 'cat', 'mixture', 'number'];

/**
 * The two packets a cat or a mixture is made of: the one described, and its mirror image
 * through `centre`.  A cat's are minimum packets, or it is no one wave function; a
 * mixture's may be as wide in p as they are asked to be.
 */
function pair(spec, centre, hbar, minimum = true) {
  const sp = minimum ? minimalSp(spec.sx, hbar) : widths(spec, hbar).sp;
  return [{ x0: spec.x0, p0: spec.p0, sx: spec.sx, sp }, { x0: 2 * centre - spec.x0, p0: -spec.p0, sx: spec.sx, sp }];
}

/**
 * A state from its description, { kind, x0, p0, sx, sp, phase, n }, as a function W(x, p).
 * A cat and a mixture are of the packet at (x0, p0) and its mirror image through `centre`
 * on the x axis, (2·centre − x0, −p0); a number state wants the well's `omega` and the
 * mass.
 */
export function wigner(spec, { hbar = 1, centre = 0, omega = 1, m = 1 } = {}) {
  switch (spec.kind ?? 'packet') {
    case 'packet': { const { sx, sp } = widths(spec, hbar); return gauss(spec.x0, spec.p0, sx, sp); }
    case 'cat': { const [a, b] = pair(spec, centre, hbar); return catFn({ x1: a.x0, p1: a.p0, x2: b.x0, p2: b.p0, sx: spec.sx, phase: spec.phase ?? 0 }, hbar); }
    case 'mixture': return mixtureFn(pair(spec, centre, hbar, false), hbar);
    case 'number': return numberFn({ n: spec.n ?? 1, omega, m, x0: spec.x0, p0: spec.p0 }, hbar);
    default: throw new Error(`no such state: ${spec.kind}`);
  }
}

/**
 * The rectangle { x: [from, to], p: [from, to] } outside which the state is nothing to
 * speak of.
 */
export function support(spec, { hbar = 1, centre = 0, omega = 1, m = 1 } = {}) {
  const around = (list) => ({
    x: [Math.min(...list.map((q) => q.x0 - REACH * q.sx)), Math.max(...list.map((q) => q.x0 + REACH * q.sx))],
    p: [Math.min(...list.map((q) => q.p0 - REACH * q.sp)), Math.max(...list.map((q) => q.p0 + REACH * q.sp))],
  });
  switch (spec.kind ?? 'packet') {
    case 'packet': return around([{ x0: spec.x0, p0: spec.p0, ...widths(spec, hbar) }]);
    case 'cat': return around(pair(spec, centre, hbar));
    case 'mixture': return around(pair(spec, centre, hbar, false));
    case 'number': {
      // exp(−z)·zⁿ is past all notice by z = 2n + 24, where z = 2H/ħω.
      const z = 2 * (spec.n ?? 1) + 24, rx = Math.sqrt((hbar * z) / (m * omega)), rp = Math.sqrt(hbar * z * m * omega);
      return { x: [spec.x0 - rx, spec.x0 + rx], p: [spec.p0 - rp, spec.p0 + rp] };
    }
    default: throw new Error(`no such state: ${spec.kind}`);
  }
}

/**
 * A function of the plane made into one of the lattice's ring: x is brought into the box,
 * and the neighbouring turns are added, so that a packet near the seam is whole.  This is
 * what the particle's own W looks like when the line it lives on is rolled up, and it is
 * what a ring-shaped lattice makes of it by itself.
 */
export function onRing(f, grid) {
  const { x0, Lx } = grid;
  return (x, p) => {
    const y = x - Lx * Math.floor((x - x0) / Lx);
    return f(y - Lx, p) + f(y, p) + f(y + Lx, p);
  };
}

/** A function of the plane sampled on a lattice. */
export function sample(grid, f) {
  const { nx, np, xs, ps } = grid, W = new Float64Array(nx * np);
  for (let j = 0; j < np; j++) {
    const p = ps[j], o = j * nx;
    for (let i = 0; i < nx; i++) W[o + i] = f(xs[i], p);
  }
  return W;
}

/** A state on a lattice; with `wrap`, the lattice's x taken for the ring it is. */
export function make(grid, spec, { wrap = false, ...rest } = {}) {
  const f = wigner(spec, rest);
  return sample(grid, wrap ? onRing(f, grid) : f);
}
