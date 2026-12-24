// What a group of charges sends to someone far away.
//
// Far off, in the direction n̂, only the radiation part of each charge's field is left,
// and it falls off as one over the distance R.  For one charge
//
//     R E  =  n̂ × ((n̂ − β) × β̇) / κ³  =  [ (n̂ − β)(n̂·β̇) − κ β̇ ] / κ³,      κ = 1 − n̂·β,
//
// in the units of field.js (and, in a medium, with β and β̇ reckoned against its light
// speed).  Call that vector A.  Several charges add their fields, so what arrives is
// Σ qᵢ Aᵢ, and the power through a unit of solid angle goes as its square: not the sum of
// the squares.  Where the waves of two charges arrive in step there is four times what
// one sends, where they arrive out of step nothing.  That is interference, and it is all
// in the cross terms of the square.
//
// What arrives far away at one moment did not leave the charges at one moment: a charge
// nearer the observer by d sent its share d/c later.  The waves that travel abreast in
// the direction n̂ are those for which
//
//     t′ − n̂·r(t′)/c  =  u
//
// has one value u for every charge; each charge's t′ is found from that.  The power is
// then what the far observer receives in a unit of his own time, the same clock for all
// the charges.  (For one charge Liénard's formula gives the power in a unit of the
// charge's time, which is the same on the average over a motion that repeats, and not
// moment by moment; tests/farfield.test.js checks the average.)
//
// Positions are reckoned from a point fixed in the lab, the middle of the scene: the far
// observers are then a fixed sphere of them.  (Reckoned from a point that moves, from the
// charge itself, the same sums are of a sphere that moves, and come out wrong by the
// order of its speed against light's: 8% for a charge at 0.6 c on its circle.)
//
// And the moment matters.  Charges a wavelength apart send, in most directions, waves
// that are out of step by some part of a period, and the square of their sum then swings
// with the phase of the wave: at one moment twice what the charges would send alone, a
// quarter of a period later nothing.  What is steady, and is the measure of their
// interference, is the average over a period.  `Running` below keeps one.
//
// The charges move in the plane; n̂ may point out of it.

const s = new Float64Array(6);

/**
 * The moment t′ at which a charge sent what crosses, at the time u, the plane through
 * (cx, cy) that faces the direction (nx, ny) (of a unit vector whose third part does not
 * matter here): t′ − [nx (x(t′) − cx) + ny (y(t′) − cy)]/cm = u.  The charge's state then
 * is left in `out`.  Newton's method: the left side rises with t′ at the rate κ, which is
 * positive while the charge is slower than cm.
 */
export function sentAt(hist, cm, nx, ny, cx, cy, u, out = s) {
  let tp = u;
  for (let it = 0; it < 20; it++) {
    hist.sample(tp, out);
    const f = tp - (nx * (out[0] - cx) + ny * (out[1] - cy)) / cm - u;
    const step = f / (1 - (nx * out[2] + ny * out[3]) / cm);
    tp -= step;
    if (Math.abs(step) < 1e-13 * (1 + Math.abs(tp))) break;
  }
  hist.sample(tp, out);
  return tp;
}

/**
 * The moment to reckon from, for the waves that leave `charges` ({ hist, sign }) about
 * the time t, places being reckoned from `mid`: as late a `u` as lets every charge's
 * share, in every direction, have been sent by t.
 */
export function abreast(charges, cm, t, mid = ORIGIN) {
  // how far from the middle any charge has been of late (four units of time back)
  let reach = 0;
  for (const { hist } of charges) {
    for (let back = 0; back <= 4; back += 0.125) { hist.sample(t - back, s); reach = Math.max(reach, Math.hypot(s[0] - mid[0], s[1] - mid[1])); }
  }
  return { mid, u: t - (1.05 * reach + 0.05) / cm };
}
const ORIGIN = [0, 0];

/**
 * The far field of the charges in the direction (nx, ny, nz), for the waves abreast at
 * (`mid`, `u`): out[0..2] = Σ qᵢ Aᵢ, and out[3] = Σ |Aᵢ|², what the squares alone would
 * come to.  Returns |Σ qᵢ Aᵢ|².
 */
export function farField(charges, cm, nx, ny, nz, mid, u, out) {
  let sx = 0, sy = 0, sz = 0, each = 0;
  for (const { hist, sign } of charges) {
    sentAt(hist, cm, nx, ny, mid[0], mid[1], u, s);
    const bx = s[2] / cm, by = s[3] / cm, dx = s[4] / cm, dy = s[5] / cm;       // β, and β̇ per unit of the medium's light time
    const kappa = 1 - nx * bx - ny * by, nd = nx * dx + ny * dy, k3 = kappa * kappa * kappa;
    const ax = ((nx - bx) * nd - kappa * dx) / k3, ay = ((ny - by) * nd - kappa * dy) / k3, az = (nz * nd) / k3;
    sx += sign * ax; sy += sign * ay; sz += sign * az;
    each += ax * ax + ay * ay + az * az;
  }
  out[0] = sx; out[1] = sy; out[2] = sz; out[3] = each;
  return sx * sx + sy * sy + sz * sz;
}

/**
 * Where the radiation of the group goes, in the plane: f[i] is what a far observer
 * receives in the direction at the angle 2π i/f.length, as |Σ qᵢ Aᵢ|².  Returns the
 * greatest of them.
 */
export function pattern(charges, cm, t, f, middle = ORIGIN) {
  const { mid, u } = abreast(charges, cm, t, middle), out = four;
  let max = 0;
  for (let i = 0; i < f.length; i++) {
    const a = (2 * Math.PI * i) / f.length;
    f[i] = farField(charges, cm, Math.cos(a), Math.sin(a), 0, mid, u, out);
    if (f[i] > max) max = f[i];
  }
  return max;
}
const four = new Float64Array(4);

// Gauss and Legendre's eight points for an integral from −1 to 1, the four above the
// middle, with their weights.  They serve for the height above the plane, from 0 to 1
// (the lower half of the sphere is the mirror image of the upper).
const GAUSS = [[0.1834346424956498, 0.3626837833783620], [0.5255324099163290, 0.3137066458778873], [0.7966664774136267, 0.2223810344533745], [0.9602898564975363, 0.1012285362903763]];
const ROUND = 32;

/**
 * The power the group radiates, in the units of radiatedPower (field.js): `all`, what
 * it does radiate, the waves added and then squared, summed over every direction in
 * space; and `each`, what the same charges would radiate if each were alone, added up.
 * Both for the waves abreast at one moment a little before t, per unit of a far
 * observer's time.  256 directions: eight heights above the plane by Gauss's points,
 * thirty-two round it.
 */
export function powers(charges, cm, t, middle = ORIGIN) {
  const { mid, u } = abreast(charges, cm, t, middle), out = four;
  let all = 0, each = 0;
  for (const [x, w] of GAUSS) {
    for (const side of [-1, 1]) {
      const z = 0.5 * (1 + side * x), rho = Math.sqrt(1 - z * z), weight = 0.5 * w * ((2 * Math.PI) / ROUND);
      for (let j = 0; j < ROUND; j++) {
        const a = (2 * Math.PI * (j + 0.5)) / ROUND;
        all += weight * farField(charges, cm, rho * Math.cos(a), rho * Math.sin(a), z, mid, u, out);
        each += weight * out[3];
      }
    }
  }
  // twice, for the lower half; and cm/4π in front, as for one charge (see radiatedPower)
  const front = (2 * cm) / (4 * Math.PI);
  return { all: front * all, each: front * each };
}

/**
 * The average of some numbers over the latest stretch of time: add(t, values) as time
 * goes on, mean(over, out) for their average over the last `over` of it (the newest
 * alone if `over` is nothing).  For what swings with the phase of a wave and is steady
 * over a period.
 */
export class Running {
  constructor(width) {
    this.width = width;
    this.clear();
  }
  clear() { this.t = []; this.v = []; }
  add(t, values) {
    // Time that has gone back, or not moved, is another run: what was kept is of no use.
    if (this.t.length && t < this.t[this.t.length - 1]) this.clear();
    if (this.t.length && t === this.t[this.t.length - 1]) return;
    this.t.push(t);
    this.v.push(Float64Array.from(values));
    while (this.t.length > 4096) { this.t.shift(); this.v.shift(); }
  }
  /** How much time is held: from the oldest kept to the newest. */
  get span() { return this.t.length ? this.t[this.t.length - 1] - this.t[0] : 0; }
  mean(over, out = new Float64Array(this.width)) {
    out.fill(0);
    const n = this.t.length;
    if (!n) return out;
    const newest = this.t[n - 1];
    let count = 0;
    for (let i = n - 1; i >= 0 && (count === 0 || newest - this.t[i] < over); i--) {
      const v = this.v[i];
      for (let k = 0; k < this.width; k++) out[k] += v[k];
      count++;
    }
    for (let k = 0; k < this.width; k++) out[k] /= count;
    // what is older than is asked for will not be asked for again
    while (this.t.length > 1 && newest - this.t[0] > Math.max(over || 0, 1) * 1.5) { this.t.shift(); this.v.shift(); }
    return out;
  }
}
