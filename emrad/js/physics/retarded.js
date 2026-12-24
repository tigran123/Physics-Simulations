// When did the charge send what a point receives now?
//
// A point P at time t feels the charge as it was at the retarded time t′, the one for
// which light leaving the charge then reaches P now:  c_m (t − t′) = |P − r(t′)|.
// While the charge is slower than c_m, the left side minus the right falls steadily as
// t′ grows, so there is exactly one such moment.  (Above c_m there are none or two, and
// field.js integrates over the history instead of asking.)

const tmp = new Float64Array(6);

/**
 * The retarded time for the point (px, py) at time t; signals travel at cm.
 * The state of the charge at that time is left in `s` (six numbers).
 *
 * `from` says to use the history from that sample on and nothing before it: after the
 * charge has been faster than light for a while, the answer is unique again only among
 * the samples since, and only for points the last of the fast ones has already reached
 * (main.js keeps watch on that).
 */
export function retardedTime(hist, cm, px, py, t, s = tmp, from = 0) {
  const b = hist.buf, h = hist.h, n = hist.n;
  const tFirst = hist.tFirst;

  // f(t′) = cm (t − t′) − |P − r(t′)| at sample j
  const fAt = (j) => {
    const o = hist.slotOf(j) * 6;
    return cm * (t - tFirst - j * h) - Math.hypot(px - b[o], py - b[o + 1]);
  };

  // The newest sample not later than t.
  let hi = Math.min(n - 1, Math.floor((t - tFirst) / h + 1e-9));
  if (hi < from || fAt(from) < 0) return beforeBuffer(hist, cm, px, py, t, s, from);

  let lo = from, a, bnd;
  if (fAt(hi) >= 0) {
    // Sent after the newest sample (t lies past it): the stretch [t_hi, t].
    lo = hi;
    a = tFirst + hi * h; bnd = t;
  } else {
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fAt(mid) >= 0) lo = mid; else hi = mid;
    }
    a = tFirst + lo * h; bnd = Math.min(a + h, t);
  }
  if (bnd <= a) { hist.sample(a, s); return a; }

  // Newton on the interpolated path, kept inside [a, bnd] where the sign changes.
  let fa = fAt(lo);
  hist.sample(bnd, s);
  let fb = cm * (t - bnd) - Math.hypot(px - s[0], py - s[1]);
  let tp = fa - fb > 0 ? a + (bnd - a) * fa / (fa - fb) : a;
  for (let it = 0; it < 8; it++) {
    hist.sample(tp, s);
    const rx = px - s[0], ry = py - s[1];
    const R = Math.hypot(rx, ry);
    const f = cm * (t - tp) - R;
    if (f > 0) { a = tp; fa = f; } else { bnd = tp; fb = f; }
    // df/dt′ = −cm + n̂·v, never zero below light speed
    const df = -cm + (R > 0 ? (rx * s[2] + ry * s[3]) / R : 0);
    const next = tp - f / df;
    // Arrived: s already holds the state there.  This must be asked before the bracket
    // is, for a step of nothing lands on the bracket's own edge.
    if (Math.abs(next - tp) <= 1e-15 * (1 + Math.abs(tp))) return tp;
    tp = next > a && next < bnd ? next : 0.5 * (a + bnd);
  }
  hist.sample(tp, s);
  return tp;
}

/** The same question when the answer is older than the oldest sample used: uniform motion, a quadratic. */
function beforeBuffer(hist, cm, px, py, t, s, from) {
  const o = hist.slotOf(from) * 6, b = hist.buf;
  const vx = b[o + 2], vy = b[o + 3];
  const dx = px - b[o], dy = py - b[o + 1];
  const t0 = hist.timeOf(from);
  const T = t - t0;                          // may be negative: t itself before the buffer
  // With u = t′ − t0 ≤ min(0, T):  |D − v u| = cm (T − u)
  const A = cm * cm - vx * vx - vy * vy;
  const B = cm * cm * T - (dx * vx + dy * vy);
  const C = dx * dx + dy * dy - cm * cm * T * T;
  // The root (B − S)/A, written so that two nearly equal numbers are never subtracted:
  // ahead of a fast charge B and S agree to many digits.  (The shader, with 32-bit
  // floats, needs this; here it is for keeping the two alike.)
  const S = Math.sqrt(Math.max(0, B * B + A * C));
  const u = B > 0 ? -C / (B + S) : (B - S) / A;
  const tp = t0 + u;
  s[0] = b[o] + vx * u; s[1] = b[o + 1] + vy * u;
  s[2] = vx; s[3] = vy; s[4] = 0; s[5] = 0;
  return tp;
}
