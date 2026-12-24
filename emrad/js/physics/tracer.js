// The field lines of several charges, followed step by step through their summed field.
//
// The lines of a sum of fields are not the lines of each.  Where the charges all stay on
// one axis there is a formula for them (flux.js); otherwise there is nothing for it but
// to set out from a charge and go where the summed field points.
//
// A line sets out as its charge's own line (lines.js): close enough to a charge its own
// field is all there is, and its own lines are known exactly, with the aberration and the
// precession that tell which way each leaves.  From a short way out the line follows the
// sum: the unit vector along E is integrated by Dormand and Prince's pair of Runge–Kutta
// methods, of the fifth order and the fourth, whose difference says how wrong each step
// is, and the step is made as long as keeps that under TOL.  (A plain fourth-order method
// with a step set by how fast the line turns was tried first, and drifted a tenth of a
// radian from the true line over ten units of a hard-driven charge's field.)  It ends when it
// leaves the box given, or reaches a charge of the other sign: there it is carried in
// along THAT charge's own line, the one that passes through the point reached.
//
// Every charge has `count` lines, each at its own fixed place in the even fan of that
// charge's rest frame, as a charge alone has.  A plus sends its lines forward, along E.
// A minus sends its lines backward, against E, and they are followed the same way; but
// one of them that turns out to end on a plus is not drawn, for the plus has drawn that
// connection already, with a line of its own.  So what is drawn at a minus is the lines
// that come in to it from the plus charges, wherever they come in, and those of its own
// that come from far away.
//
// Which way the fan of a charge is turned is free: any even fan of its lines is as true
// a picture as any other.  A charge with none of the other sign about keeps the fan a
// charge alone has.  One that has such a partner turns its fan to it: its lines are set
// evenly either side of that one of its own lines which passes through where the partner
// now is.  So a pair that turns about itself, as the classical atom does, carries its
// lines round with it, and near it the picture turns as a whole, which is what the field
// of a turning dipole does.  (With fans fixed in the charges' own frames the direction
// from each to the other swept across them, and a line began or ceased to join the two
// eight times a second.)
//
// The place of a line thus depends on nothing but its own charge and where its partner
// is, and a line moves smoothly as the charges move.  (An earlier way sent from a minus only as many lines as
// had not come in, spread evenly over the gaps between those that had.  It kept the
// count exact and the picture restless: in the classical atom a line of the nucleus
// begins or ceases to reach the electron every seventh frame or so, and each time all
// the others at the electron were spaced anew.)  What remains is true of the field: when
// a line of a plus ceases to reach a minus, its far end swings away, and one of the
// minus's own, which ended on that plus, now comes from far away and appears.
//
// What cannot be had this way is a line that ends on no charge: a loop that has left a
// group of charges whose sum is nothing.  Far from such a group no line is drawn at all.
//
// The field is asked for through a function, field(x, y, out), which may be the exact
// sum (slow: a microsecond a charge) or a look into a grid of it that the graphics card
// has filled (gridField below).  A grid cannot say what the field does close to a charge,
// so such a function comes with another, field.exact, and a distance, field.near: a step
// that begins nearer a charge than that asks the exact one throughout.  (That distance is
// no more than the way out to which a line is its charge's own, where it can be: the
// exact sum costs a hundred times a look into the grid, and a line that had to ask it for
// its first few steps would spend most of its time there.)  tests/tracer.test.js follows lines both ways and holds
// them against what is known in closed form.

import { fieldSum } from './field.js';

const TWO_PI = 2 * Math.PI;
const OWN = 0.3;          // how far from a charge a line is that charge's own, at most
const SHARE = 0.3;        // and never more than this much of the way to the nearest other charge
const TOL = 5e-5;         // how far wrong one step may be, in units of length
const LONG = 0.6;         // the longest step
const BEND = 0.45;        // and no step over which the line's direction changes by more than this much of its length
// The shortest step.  A line turns sharply in two kinds of
// place.  In a kink, the shell a jolt of the charge sends out, the field is strong, the
// line is a true feature, and the step goes as short as FINE to follow it.  By a point
// where the field vanishes its direction is anything, and no shortness of step is short
// enough: there the step stops at COARSE and the line goes by.  They are told apart by
// how the field compares with what the charges' bare Coulomb fields would add up to.
const FINE = 0.004, COARSE = 0.03, FAINT = 0.2;
const STEPS = 400;        // a line has no more steps than this

// Where a line is put together, four numbers a vertex, before it is copied out at its own
// length: one piece of memory for all, so that a frame's lines leave little to be cleared up.
let work = new Float64Array(4 * 2048);

// Dormand and Prince's coefficients: the points within the step where the direction is
// asked for, how the earlier answers are mixed to get there, and the weights of the
// difference between the two orders' results.  The fifth-order result is the mix that
// reaches the last point, so its direction there serves as the first of the next step.
const A2 = 1 / 5;
const A3 = [3 / 40, 9 / 40];
const A4 = [44 / 45, -56 / 15, 32 / 9];
const A5 = [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729];
const A6 = [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656];
const B = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84];
const ERR = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

/**
 * The field lines of `charges` ({ hist, lines, sign }) at time t.
 *
 *   field(x, y, out)   the summed field at a point, into out[0], out[1]
 *   o.cm               the light speed of the medium
 *   o.count            lines to a charge
 *   o.box              [left, bottom, right, top]: a line that leaves it is followed no farther
 *   o.from             as in fieldLW
 *
 * Returns the lines, each { p, n, of, to, along, head, tail }: `p` holds n vertices, four
 * numbers each: x, y, and the unit vector along the line there, in the direction the
 * vertices run.  The line begins on charge `of` and ends on charge `to`, or `to` is −1.
 * `along` is +1 if the field points the way the vertices run, −1 if against (a line sent
 * backward from a minus; such a line that ends on a plus is not among those returned).
 * `slot` is its place in its charge's fan: 2π(slot + ½)/count round from the charge's
 * own line through its partner, or, with no partner, from where a charge alone begins.
 * The first `head` vertices and the last `tail` are of a charge's own line, not followed
 * through the sum.
 */
export function traceLines(charges, field, { cm, t, count, box, from = 0, tol = TOL }) {
  const at = charges.map(({ hist }) => { const o = hist.slotOf(hist.n - 1) * 6; return [hist.buf[o], hist.buf[o + 1]]; });
  // How far out each charge's lines are its own.
  const own = at.map((a, i) => {
    let d = Infinity;
    at.forEach((b, j) => { if (j !== i) d = Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1])); });
    return Math.min(OWN, SHARE * d);
  });
  const e = [0, 0], q = [0, 0];
  let k1 = [0, 0], k7 = [0, 0];
  const k2 = [0, 0], k3 = [0, 0], k4 = [0, 0], k5 = [0, 0], k6 = [0, 0];
  const lines = [], even = TWO_PI / count;
  // Which way each charge's fan is turned: to the nearest charge of the other sign, if there is one.
  const turned = charges.map((c, i) => {
    let partner = -1, d = Infinity;
    charges.forEach((o, j) => {
      const dj = Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]);
      if (o.sign !== c.sign && dj < d) { d = dj; partner = j; }
    });
    return partner < 0 || !(d > 1e-9) ? 0 : c.lines.angleOf(at[partner][0], at[partner][1], t, cm, null, from);
  });

  // The line in the making: its vertices are in `work`, `len` numbers of it.
  let len = 0;
  const push = (x, y, tx, ty) => {
    if (len + 4 > work.length) { const more = new Float64Array(2 * work.length); more.set(work); work = more; }
    work[len] = x; work[len + 1] = y; work[len + 2] = tx; work[len + 3] = ty;
    len += 4;
  };

  /** The piece of charge i's own line at the angle alpha, from `m0` samples back to `m1`: appended. */
  const ownPiece = (i, alpha, m0, m1) => {
    const { hist, lines: fl } = charges[i], c = Math.cos(alpha), s = Math.sin(alpha), newest = hist.n - 1;
    const step = m1 > m0 ? 1 : -1, first = len;
    for (let m = m0; m !== m1 + step; m += step) {
      if (newest - m < from) break;
      fl.point(c, s, newest - m, t, cm, q);
      push(q[0], q[1], 0, 0);
    }
    // directions from the neighbours
    const p = work;
    for (let k = first; k < len; k += 4) {
      const a = Math.max(first, k - 4), b = Math.min(len - 4, k + 4);
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], d = Math.sqrt(dx * dx + dy * dy) || 1;
      p[k + 2] = dx / d; p[k + 3] = dy / d;
    }
  };

  /** One line: from charge i in place `slot` of its fan, `way` = +1 along the field or −1 against it. */
  const run = (i, slot, way) => {
    const { hist } = charges[i], alpha = turned[i] + (slot + 0.5) * even;
    const back = Math.max(1, Math.round(own[i] / (cm * hist.h)));
    len = 0;
    ownPiece(i, alpha, 0, back);
    const head = len / 4;
    let x = work[len - 4], y = work[len - 3], h = Math.max(0.25 * own[i], 0.01), to = -1, tail = 0;
    let size = 0;                        // of the field where it was last asked for
    let ask = field.exact || field;      // whom to ask, this step
    const dir = (px, py, d) => {
      ask(px, py, e);
      size = Math.sqrt(e[0] * e[0] + e[1] * e[1]);     // (not Math.hypot: this is asked for tens of thousands of times a frame, and hypot is several times slower)
      if (!(size > 0)) return false;
      d[0] = (way * e[0]) / size; d[1] = (way * e[1]) / size;
      return true;
    };
    let alive = dir(x, y, k1);
    if (alive) { work[len - 2] = k1[0]; work[len - 1] = k1[1]; }
    for (let step = 0; alive && step < STEPS; step++) {
      // No step so long that it could pass a charge by; and how the field here (asked
      // for last, for k1) compares with the charges' bare Coulomb fields, in the medium.
      let near = Infinity, bare = 0;
      for (let k = 0; k < at.length; k++) {
        const ax = x - at[k][0], ay = y - at[k][1], d2 = ax * ax + ay * ay;
        if (d2 < near) near = d2;
        bare += 1 / d2;
      }
      near = Math.sqrt(near);
      const shortest = size < FAINT * cm * cm * bare ? COARSE : FINE;
      let nx, ny;
      for (;;) {
        const hh = Math.min(h, LONG, Math.max(0.35 * near, FINE));
        if (field.exact) ask = near < field.near ? field.exact : field;
        alive = dir(x + hh * A2 * k1[0], y + hh * A2 * k1[1], k2)
          && dir(x + hh * (A3[0] * k1[0] + A3[1] * k2[0]), y + hh * (A3[0] * k1[1] + A3[1] * k2[1]), k3)
          && dir(x + hh * (A4[0] * k1[0] + A4[1] * k2[0] + A4[2] * k3[0]), y + hh * (A4[0] * k1[1] + A4[1] * k2[1] + A4[2] * k3[1]), k4)
          && dir(x + hh * (A5[0] * k1[0] + A5[1] * k2[0] + A5[2] * k3[0] + A5[3] * k4[0]), y + hh * (A5[0] * k1[1] + A5[1] * k2[1] + A5[2] * k3[1] + A5[3] * k4[1]), k5)
          && dir(x + hh * (A6[0] * k1[0] + A6[1] * k2[0] + A6[2] * k3[0] + A6[3] * k4[0] + A6[4] * k5[0]), y + hh * (A6[0] * k1[1] + A6[1] * k2[1] + A6[2] * k3[1] + A6[3] * k4[1] + A6[4] * k5[1]), k6);
        if (!alive) break;
        nx = x + hh * (B[0] * k1[0] + B[2] * k3[0] + B[3] * k4[0] + B[4] * k5[0] + B[5] * k6[0]);
        ny = y + hh * (B[0] * k1[1] + B[2] * k3[1] + B[3] * k4[1] + B[4] * k5[1] + B[5] * k6[1]);
        alive = dir(nx, ny, k7);
        if (!alive) break;
        const wx = ERR[0] * k1[0] + ERR[2] * k3[0] + ERR[3] * k4[0] + ERR[4] * k5[0] + ERR[5] * k6[0] + ERR[6] * k7[0];
        const wy = ERR[0] * k1[1] + ERR[2] * k3[1] + ERR[3] * k4[1] + ERR[4] * k5[1] + ERR[5] * k6[1] + ERR[6] * k7[1];
        const wrong = hh * Math.sqrt(wx * wx + wy * wy);
        const bx = k7[0] - k1[0], by = k7[1] - k1[1], bend = Math.sqrt(bx * bx + by * by);
        // The step this one's error says would have done, a little short of it for safety.
        let want = 0.9 * hh * Math.min(4, Math.max(0.2, Math.pow(tol / Math.max(wrong, 1e-300), 0.2)));
        // And no longer than keeps the line's bend over a step small.  A step that spans
        // a sharp bend is not to be trusted whatever error it owns to; and the picture is
        // drawn through the vertices with their directions, and wants them that close.
        if (bend > BEND) want = Math.min(want, (hh * BEND) / bend);
        if ((wrong > tol || bend > BEND) && hh > shortest) { h = Math.max(shortest, Math.min(want, 0.7 * hh)); continue; }
        h = want;
        break;
      }
      if (!alive) break;
      x = nx; y = ny;
      // The direction at the end is the next step's first.  (If the next step asks the
      // other of the two fields, it begins with this one's answer: they differ by less
      // than the step's own error where one hands over to the other.)
      const was = k1; k1 = k7; k7 = was;
      push(x, y, k1[0], k1[1]);
      if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) break;
      // Come within reach of a charge of the other sign: the line ends on it.
      for (let j = 0; j < charges.length && to < 0; j++) {
        if (j === i || charges[j].sign === charges[i].sign) continue;
        const ax = x - at[j][0], ay = y - at[j][1];
        if (ax * ax + ay * ay < own[j] * own[j]) to = j;
      }
      if (to >= 0) {
        if (way < 0) return;                // a minus's line that ends on a plus: the plus has drawn it
        const c = charges[to], a = c.lines.angleOf(x, y, t, cm, q, from);
        // in along that charge's own line, from the sample just nearer the charge than the point reached
        const m = Math.floor((t - q[0]) / c.hist.h - 1e-9), before = len;
        if (m >= 0) ownPiece(to, a, m, 0);
        tail = (len - before) / 4;
        // (its directions, taken from its neighbours, run toward the charge: the way the vertices run)
        break;
      }
    }
    lines.push({ p: work.slice(0, len), n: len / 4, of: i, to, along: way, slot, head, tail });
  };

  charges.forEach((c, i) => { for (let k = 0; k < count; k++) run(i, k, c.sign > 0 ? 1 : -1); });
  return lines;
}

/**
 * The point a fraction u of the way from vertex k of a line to the next: into out[0..1].
 * Between two vertices a line is the cubic that leaves the one and reaches the other in
 * the directions kept with them (Hermite's, with the distance between them for the speed
 * at both ends), which is the curve a canvas draws when handed the two points and, a
 * third of the way along each direction, a control point.  A straight run between
 * vertices would cut the corner of every bend: the steps are as long as the accuracy of
 * the method allows, and that is longer than a polygon can be.
 */
export function between(line, k, u, out) {
  const p = line.p, a = 4 * k, b = a + 4;
  const L = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
  const u2 = u * u, u3 = u2 * u;
  const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2;
  out[0] = h0 * p[a] + h1 * L * p[a + 2] + h2 * p[b] + h3 * L * p[b + 2];
  out[1] = h0 * p[a + 1] + h1 * L * p[a + 3] + h2 * p[b + 1] + h3 * L * p[b + 3];
  return out;
}

/**
 * A field to follow, from a grid of it: `grid` is { data, nx, ny, x0, y0, dx }, with the
 * field at the point (x0 + i·dx, y0 + j·dx) in data[4(j·nx + i)] and the next (as a
 * graphics card hands back a picture of it: four numbers a point, two of them used).
 * Between the points, in proportion; off the grid, the exact sum.  Close to a charge the
 * field changes faster than a grid can say: the function returned carries the exact sum
 * as `.exact`, and as `.near` how close to a charge it is to be asked instead, which is
 * four cells or a quarter of a unit, whichever is more.  (At four cells from a charge, taking the field in
 * proportion between the grid's points turns it by under a hundredth of a radian.)
 */
export function gridField(grid, charges, cm, t, from = 0) {
  const { data, nx, ny, x0, y0, dx } = grid, four = new Float64Array(4);
  const exact = (x, y, out) => { fieldSum(charges, cm, x, y, t, four, from); out[0] = four[0]; out[1] = four[1]; };
  const look = (x, y, out) => {
    const fx = (x - x0) / dx, fy = (y - y0) / dx;
    if (!(fx >= 0 && fy >= 0 && fx < nx - 1 && fy < ny - 1)) { exact(x, y, out); return; }
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = 4 * (j * nx + i), b = a + 4 * nx;
    out[0] = (1 - v) * ((1 - u) * data[a] + u * data[a + 4]) + v * ((1 - u) * data[b] + u * data[b + 4]);
    out[1] = (1 - v) * ((1 - u) * data[a + 1] + u * data[a + 5]) + v * ((1 - u) * data[b + 1] + u * data[b + 5]);
  };
  look.exact = exact;
  look.near = Math.max(0.25, 4 * dx);
  return look;
}
