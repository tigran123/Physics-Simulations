// The lattice a Wigner function is kept on: nx places by np momenta.
//
// Both directions are periodic, because the transform that carries the function forward
// (shared/fft.js) knows no other kind: the plane is rolled into a torus.  What leaves on
// the right comes back on the left.  Where that is the truth (a free particle, a pendulum)
// it is said so; elsewhere the box is made wide enough for nothing to reach its edge, and
// observables.js keeps watch on the edges.
//
// W is one Float64Array, a row to a momentum: the value at (x_i, p_j) is W[j·nx + i].
//
// Each direction has a dual, the variable of its Fourier transform: λ goes with x and θ
// with p.  They are listed in the transform's own order, zero first, then the positive
// ones, then the negative: element k of a transformed row belongs to lambda[k].  The one
// in the middle, the lattice's highest, is its own negative; propagator.js says what
// follows from that.

const TWO_PI = 2 * Math.PI;

function duals(n, step) {
  const out = new Float64Array(n);
  for (let k = 0; k < n; k++) out[k] = (TWO_PI * (k <= n / 2 ? k : k - n)) / (n * step);
  return out;
}

const power2 = (n) => n >= 4 && !(n & (n - 1));

export class Grid {
  /** `x` and `p` are [from, to): the first place is `from`, the last one step short of `to`. */
  constructor({ x, p, nx, np = nx }) {
    if (!power2(nx) || !power2(np)) throw new Error(`a lattice's sides must be powers of two, not ${nx} by ${np}`);
    if (!(x[1] > x[0]) || !(p[1] > p[0])) throw new Error('a lattice needs a box with some width and some height');
    this.nx = nx; this.np = np; this.size = nx * np;
    this.x0 = x[0]; this.x1 = x[1]; this.p0 = p[0]; this.p1 = p[1];
    this.Lx = x[1] - x[0]; this.Lp = p[1] - p[0];
    this.dx = this.Lx / nx; this.dp = this.Lp / np;
    this.cell = this.dx * this.dp;                 // the area a lattice point stands for
    this.xs = new Float64Array(nx);
    this.ps = new Float64Array(np);
    for (let i = 0; i < nx; i++) this.xs[i] = x[0] + i * this.dx;
    for (let j = 0; j < np; j++) this.ps[j] = p[0] + j * this.dp;
    this.lambda = duals(nx, this.dx);
    this.theta = duals(np, this.dp);
  }

  /**
   * The smallest Planck's constant this lattice serves a state that fills the box: the
   * fringes of a state as wide as the box are 2πħ/Lx apart in p, and a fringe wants four
   * lattice points (two is the least that means anything, and leaves no room for the
   * fringes' own outline); and the same with x and p exchanged.  A state that keeps to a
   * part of the box can do with proportionally less.  observables.js's `fineness` says
   * whether a given state is in fact served.
   */
  get hbarMin() {
    return (2 * Math.max(this.Lx * this.dp, this.Lp * this.dx)) / Math.PI;
  }
}
