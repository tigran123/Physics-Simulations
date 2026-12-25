// A closed curve in the plane, carried along by the classical flow: Liouville's theorem
// to look at.  The flow keeps areas, so whatever the curve is stretched and wound into,
// the area inside it is what it was.
//
// The curve is kept as points, and each point moves by the map the classical picture
// moves by (characteristics.js), which keeps areas exactly.  But points that begin as
// neighbours do not stay neighbours: in a well whose period depends on the amplitude the
// curve grows longer in proportion to the time, and a polygon of the points it began
// with would cut its corners.  So after every picture a point is put in wherever two
// neighbours have parted, or the curve turns sharply between them: on the cubic through
// the four points about the gap, which is where the true curve very nearly is.
//
// The area is the polygon's, by the surveyor's formula.  It is constant to a few parts
// in a hundred thousand for as long as there is room for more points; after that
// (MOST_POINTS) the polygon is simply carried, and its area is no longer the curve's.

import { leap } from './characteristics.js';

export const MOST_POINTS = 32768;
const BEND = 0.2;             // radians a curve may turn at a point before its neighbours are too far off
const PASSES = 3;             // times a curve is gone over for gaps after one picture

export class Curve {
  constructor(capacity = MOST_POINTS) {
    this.x = new Float64Array(capacity);
    this.p = new Float64Array(capacity);
    this.spareX = new Float64Array(capacity);
    this.spareP = new Float64Array(capacity);
    this.n = 0;
    this.full = false;          // whether it has grown as long as it may
  }

  /** The ellipse about (x0, p0) of half-axes rx and rp. */
  static ellipse(x0, p0, rx, rp, count = 256) {
    const c = new Curve();
    for (let i = 0; i < count; i++) { const a = (2 * Math.PI * i) / count; c.x[i] = x0 + rx * Math.cos(a); c.p[i] = p0 + rp * Math.sin(a); }
    c.n = count;
    return c;
  }

  /** The area inside, counted positive whichever way round the points go. */
  get area() {
    const { x, p, n } = this;
    let twice = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) twice += x[j] * p[i] - x[i] * p[j];
    return Math.abs(twice) / 2;
  }

  /** n steps of dt of the classical flow (leap, in characteristics.js) for every point. */
  advance(v, dU, dt, n) { leap(this.x, this.p, v, dU, dt, n, this.n); }

  /**
   * Puts points in where they are wanted.  `lx` and `lp` are lengths that make x and p
   * comparable (the box's sides), and `longest` the greatest distance two neighbours may
   * be apart, as a share of those.
   */
  refine(lx, lp, longest = 1 / 300) {
    for (let pass = 0; pass < PASSES && !this.full; pass++) if (!this.#once(lx, lp, longest)) break;
  }

  #once(lx, lp, longest) {
    const { x, p, n } = this, nx = this.spareX, np = this.spareP, cap = nx.length;
    const ix = 1 / lx, ip = 1 / lp, shortest = longest / 32;
    let m = 0, added = 0;
    for (let i = 0; i < n; i++) {
      const a = i === 0 ? n - 1 : i - 1, b = i, c = i + 1 === n ? 0 : i + 1, d = c + 1 === n ? 0 : c + 1;
      nx[m] = x[b]; np[m] = p[b]; m++;
      // The gap from b to c: its length, and how much the curve turns at its two ends.
      const ux = (x[c] - x[b]) * ix, up = (p[c] - p[b]) * ip, len = Math.hypot(ux, up);
      let split = len > longest;
      if (!split && len > shortest) {
        const vx = (x[b] - x[a]) * ix, vp = (p[b] - p[a]) * ip, wx = (x[d] - x[c]) * ix, wp = (p[d] - p[c]) * ip;
        const turn = (qx, qp, rx, rp) => Math.abs(Math.atan2(qx * rp - qp * rx, qx * rx + qp * rp));
        split = turn(vx, vp, ux, up) > BEND || turn(ux, up, wx, wp) > BEND;
      }
      if (split) {
        if (m + (n - i) >= cap) { this.full = true; split = false; }
        else {
          nx[m] = (-x[a] + 9 * x[b] + 9 * x[c] - x[d]) / 16; np[m] = (-p[a] + 9 * p[b] + 9 * p[c] - p[d]) / 16;
          m++; added++;
        }
      }
    }
    this.spareX = x; this.spareP = p; this.x = nx; this.p = np; this.n = m;
    return added > 0;
  }

  /** The points as x, p, x, p, …, 32-bit, for handing to the page. */
  packed() {
    const out = new Float32Array(2 * this.n);
    for (let i = 0; i < this.n; i++) { out[2 * i] = this.x[i]; out[2 * i + 1] = this.p[i]; }
    return out;
  }
}
