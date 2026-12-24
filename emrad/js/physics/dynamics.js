// How the charge moves when a hand moves it.
//
// The pointer cannot be the charge: a mouse crosses the screen faster than light does
// here, and the charge may not.  So the charge is a particle of unit mass tied by a
// spring, with friction, to a point that trails the pointer, and it obeys relativistic
// mechanics:
//
//     dp/dt = F,    F = k (s − r) − Γ p,    v = p / √(1 + p²)        (m = c = 1)
//     ds/dt = (pointer − s) / τ,   no faster than sMax
//
// However hard it is pulled its speed stays below 1, and it gets heavier as it nears it,
// as it should.  The acceleration the field needs comes from the same equations,
//
//     a = dv/dt = (F − v (v·F)) / γ,
//
// not from differencing positions.  The trailing point s is there because the pointer
// itself moves in jumps, sixty or so a second, and sometimes across the whole screen:
// tied straight to it the force would jump as often, the acceleration with it, and the
// radiation would carry that ripple.  Behind s the force is continuous, and because s has
// a speed limit of its own (a few times light's, so it is always ahead of the charge)
// the force cannot swing from one extreme to the other in less than many time steps.
// That matters: the history keeps the path as samples, and what happens between two of
// them it can only interpolate.
//
// The pull is capped at Γ·pMax, which caps the momentum at pMax however far the pointer
// runs ahead: without a cap γ grows without bound and κ³ in the field with it.

export class DraggedCharge {
  constructor({ k = 30, damping = 9, vMax = 0.96, trail = 0.2, sMax = 3 } = {}) {
    this.k = k;
    this.damping = damping;
    this.trail = trail;
    this.sMax = sMax;
    this.setVMax(vMax);
    // x, y, px, py, sx, sy
    this.q = new Float64Array(6);
    this.tx = 0; this.ty = 0;           // where the pointer is
    this.k1 = new Float64Array(6); this.k2 = new Float64Array(6);
    this.k3 = new Float64Array(6); this.k4 = new Float64Array(6);
    this.w = new Float64Array(6);
  }

  get x() { return this.q[0]; }
  get y() { return this.q[1]; }

  setVMax(vMax) {
    this.vMax = vMax;
    this.fMax = this.damping * vMax / Math.sqrt(1 - vMax * vMax);
  }

  /** Puts it at rest at (x, y), with the pointer there too. */
  place(x, y) {
    this.q.fill(0);
    this.q[0] = this.q[4] = this.tx = x;
    this.q[1] = this.q[5] = this.ty = y;
  }

  /** The force on a charge at q: into f[at], f[at + 1]. */
  force(q, f, at = 0) {
    let fx = this.k * (q[4] - q[0]), fy = this.k * (q[5] - q[1]);
    const m = Math.hypot(fx, fy);
    if (m > this.fMax) { fx *= this.fMax / m; fy *= this.fMax / m; }
    f[at] = fx - this.damping * q[2];
    f[at + 1] = fy - this.damping * q[3];
  }

  /** dq/dt at q: into d. */
  rate(q, d) {
    const g = Math.sqrt(1 + q[2] * q[2] + q[3] * q[3]);
    d[0] = q[2] / g; d[1] = q[3] / g;
    this.force(q, d, 2);
    let sx = (this.tx - q[4]) / this.trail, sy = (this.ty - q[5]) / this.trail;
    const m = Math.hypot(sx, sy);
    if (m > this.sMax) { sx *= this.sMax / m; sy *= this.sMax / m; }
    d[4] = sx; d[5] = sy;
  }

  /** One step of time h (fourth-order Runge–Kutta). */
  step(h) {
    const { q, k1, k2, k3, k4, w } = this;
    this.rate(q, k1);
    for (let i = 0; i < 6; i++) w[i] = q[i] + 0.5 * h * k1[i];
    this.rate(w, k2);
    for (let i = 0; i < 6; i++) w[i] = q[i] + 0.5 * h * k2[i];
    this.rate(w, k3);
    for (let i = 0; i < 6; i++) w[i] = q[i] + h * k3[i];
    this.rate(w, k4);
    for (let i = 0; i < 6; i++) q[i] += (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }

  /** Position, velocity and acceleration now: into out[0..5]. */
  state(out) {
    const q = this.q, f = this.w;
    const g = Math.sqrt(1 + q[2] * q[2] + q[3] * q[3]);
    const vx = q[2] / g, vy = q[3] / g;
    this.force(q, f);
    const vF = vx * f[0] + vy * f[1];
    out[0] = q[0]; out[1] = q[1];
    out[2] = vx; out[3] = vy;
    out[4] = (f[0] - vx * vF) / g; out[5] = (f[1] - vy * vF) / g;
    return out;
  }
}
