// The electric and magnetic field of the moving charge, two ways.
//
// Both give the field of a unit positive charge with q/(4πε₀) = 1 and c = 1, in a medium
// where signals travel at cm = 1/n (cm = 1 is vacuum).  The caller multiplies by the sign
// of the charge.  The motion is in the x-y plane and so are the field points, hence E
// lies in the plane and B is along z.  B is returned as cm·B, which has E's units and, in
// a pure wave, E's size.

import { retardedTime } from './retarded.js';

// Indices into the result of fieldLW.
export const EVX = 0, EVY = 1, ERX = 2, ERY = 3, BV = 4, BR = 5, TRET = 6, DIST = 7, KAPPA = 8;

const st = new Float64Array(6);

/**
 * The exact (Liénard–Wiechert) field at the point (px, py) at time t.  Needs the charge
 * slower than cm everywhere in its history.
 *
 *   E = (1/n²) [ (n̂ − β)(1 − β²) / (κ³R²)  +  n̂ × ((n̂ − β) × β̇) / (cm κ³ R) ],   κ = 1 − n̂·β
 *
 * with everything on the right taken at the retarded time, β = v/cm, R and n̂ the distance
 * and direction from where the charge was then.  The first term is the velocity field: it
 * falls off as 1/R² and is all there is for a charge in uniform motion.  The second is
 * the radiation: it needs acceleration and falls off as 1/R.  They are returned apart:
 *
 *   out = [Ex, Ey of the velocity field,  Ex, Ey of the radiation,
 *          cm·Bz of each,  retarded time,  R,  κ]
 */
export function fieldLW(hist, cm, px, py, t, out, from = 0) {
  const tp = retardedTime(hist, cm, px, py, t, st, from);
  const rx = px - st[0], ry = py - st[1];
  const R = Math.hypot(rx, ry);
  const nx = rx / R, ny = ry / R;
  const bx = st[2] / cm, by = st[3] / cm;
  const bdx = st[4] / cm, bdy = st[5] / cm;
  const kappa = 1 - nx * bx - ny * by;
  const k3 = kappa * kappa * kappa;
  const eps = cm * cm;                                   // 1/n²
  const cv = eps * (1 - bx * bx - by * by) / (k3 * R * R);
  out[EVX] = cv * (nx - bx);
  out[EVY] = cv * (ny - by);
  // In the plane n̂ × (ẑ w) = w (n_y, −n_x), with w the z-component of (n̂ − β) × β̇.
  const w = (nx - bx) * bdy - (ny - by) * bdx;
  const cr = eps * w / (cm * k3 * R);
  out[ERX] = cr * ny;
  out[ERY] = -cr * nx;
  // cm·B = n̂ × E
  out[BV] = nx * out[EVY] - ny * out[EVX];
  out[BR] = -cr;
  out[TRET] = tp;
  out[DIST] = R;
  out[KAPPA] = kappa;
  return out;
}

// The bell of the history integral, and how the sum over it is kept short.
//
// The bell is  g(u) = (315/256w) (1 − (u/w)²)⁴  for |u| < w, and nothing beyond; it has
// unit area, and its width in the usual sense (its standard deviation) is σ when
// w = √11 σ.  Not Gauss's bell: that one never ends, a sum over it has to be cut off
// somewhere, and the cut leaves an error as large as one step of the history against σ²,
// which stops the sum converging just when σ is made small.  This one ends by itself,
// smoothly enough (three derivatives) for a sum over the samples to be accurate.
//
// The samples are taken BLOCK at a time: a block none of whose samples can be within the
// bell for this point is passed over on the evidence of its middle sample alone.  The
// shader (render/shaders.js) does the same, with the same numbers.
export const SUPPORT = Math.sqrt(11), BLOCK = 16;

/**
 * The field as an integral over the whole history, with no retarded time to find:
 *
 *   E    = (1/n²) ∫ [ g(u) n̂/R²  +  g′(u) (n̂ − β)/(cm R) ] dt′
 *   cm·B = (1/n²) ∫ [ g(u)/R²  +  g′(u)/(cm R) ] (β × n̂) dt′,      u = t − t′ − R/cm
 *
 * where g is a narrow bell of unit area and width sigma.  With g a delta function this is
 * the exact field again; with a bell it is that field smoothed over the time sigma, which
 * is what a detector of finite bandwidth reads.  It does not care how many moments of the
 * past reach the point, so it also holds for a charge faster than light in the medium,
 * where the exact field is infinite on the Cherenkov cone.
 *
 * The samples of the history are the points of the sum, so sigma must not be small
 * against their spacing: with sigma ≥ 2.5 (1 + v_max/cm) h the sum is good to a part in
 * a thousand, and below that it soon is not.
 *
 * The history has a beginning, and the integral would see the charge spring into being
 * there.  `taper` fades the oldest so many samples in instead; where that matters is far
 * off, at the distance light has gone in the history's whole length.
 *
 *   out = [Ex, Ey, cm·Bz]
 */
export function fieldIntegral(hist, cm, px, py, t, sigma, out, taper = 0) {
  const b = hist.buf, h = hist.h, n = hist.n;
  const tFirst = hist.tFirst;
  const w = SUPPORT * sigma;
  // No sample of a block is farther from its middle one than BLOCK steps in time, or in
  // space than the charge goes in that time, which is less than light does in vacuum.
  const slack = w + BLOCK * h * (1 + 1 / cm);
  let ex = 0, ey = 0, bz = 0;
  // Past the newest sample the charge is carried on uniformly for as long as the bell
  // reaches, so that points nearer than light goes in that time are not short-changed.
  const extra = Math.ceil(w / h);
  const last = hist.slotOf(n - 1) * 6;
  for (let k = 0; k < n + extra; k += BLOCK) {
    if (k + BLOCK <= n) {
      const o = hist.slotOf(k + BLOCK / 2) * 6;
      const um = t - (tFirst + (k + BLOCK / 2) * h) - Math.hypot(px - b[o], py - b[o + 1]) / cm;
      if (um > slack || um < -slack) continue;
    }
    const end = Math.min(k + BLOCK, n + extra);
    for (let j = k; j < end; j++) {
      let x, y, vx, vy;
      if (j < n) {
        const o = hist.slotOf(j) * 6;
        x = b[o]; y = b[o + 1]; vx = b[o + 2]; vy = b[o + 3];
      } else {
        const dt = (j - n + 1) * h;
        vx = b[last + 2]; vy = b[last + 3];
        x = b[last] + vx * dt; y = b[last + 1] + vy * dt;
      }
      const rx = px - x, ry = py - y;
      const R = Math.max(1e-4, Math.hypot(rx, ry));
      const q = (t - (tFirst + j * h) - R / cm) / w;        // u/w
      const p = 1 - q * q;
      if (p <= 0) continue;
      const p3 = p * p * p;
      let g = p3 * p, gp = -8 * q * p3 / w;                  // without the 315/256w in front
      if (j < taper) { const f = j / taper, fade = f * f * (3 - 2 * f); g *= fade; gp *= fade; }
      const nx = rx / R, ny = ry / R;
      const bx = vx / cm, by = vy / cm;
      const near = g / (R * R), far = gp / (cm * R);
      ex += near * nx + far * (nx - bx);
      ey += near * ny + far * (ny - by);
      bz += (near + far) * (bx * ny - by * nx);
    }
  }
  const norm = (cm * cm * h * 315) / (256 * w);             // 1/n², the step, the bell's area
  out[0] = norm * ex; out[1] = norm * ey; out[2] = norm * bz;
  return out;
}

// Several charges.  Maxwell's equations are linear: the field of several charges is the
// sum of the fields each would have alone, each reckoned from its own retarded time.
// (The energy is not such a sum: it goes as the field squared, and that is interference.)
// `charges` are objects with a history `hist` and a `sign`, +1 or −1; every charge here
// has the same size of charge.  Their histories keep step: sample j of one is of the
// same moment as sample j of another.

const one = new Float64Array(9);

/**
 * The exact field of several charges at (px, py) at time t; each must be slower than cm.
 * `from` is as in fieldLW, the same sample for all.
 *
 *   out = [Ex, Ey, cm·Bz, cm·Bz of the radiation parts alone]
 */
export function fieldSum(charges, cm, px, py, t, out, from = 0) {
  let ex = 0, ey = 0, bz = 0, br = 0;
  for (const c of charges) {
    fieldLW(c.hist, cm, px, py, t, one, from);
    ex += c.sign * (one[EVX] + one[ERX]); ey += c.sign * (one[EVY] + one[ERY]);
    bz += c.sign * (one[BV] + one[BR]); br += c.sign * one[BR];
  }
  out[0] = ex; out[1] = ey; out[2] = bz; out[3] = br;
  return out;
}

/** The same by the history integral, for when some charge is or lately was faster than cm: out = [Ex, Ey, cm·Bz]. */
export function fieldIntegralSum(charges, cm, px, py, t, sigma, out, taper = 0) {
  let ex = 0, ey = 0, bz = 0;
  for (const c of charges) {
    fieldIntegral(c.hist, cm, px, py, t, sigma, one, taper);
    ex += c.sign * one[0]; ey += c.sign * one[1]; bz += c.sign * one[2];
  }
  out[0] = ex; out[1] = ey; out[2] = bz;
  return out;
}

/**
 * The power the charge is radiating, by Liénard's formula, in units of q²/(4πε₀) c:
 *
 *   P = (2/3) γ⁶ [ a² − (v × a)² ]        (c = 1, vacuum)
 *
 * In a medium below its light speed the same with c/n for c and n²ε₀ for ε₀, which comes
 * to n times the formula with β and γ reckoned against c/n.  At and above the medium's
 * light speed there is no such formula (with the same n at every frequency the Cherenkov
 * power is infinite), and the answer is NaN.
 */
export function radiatedPower(vx, vy, ax, ay, cm = 1) {
  const bx = vx / cm, by = vy / cm;
  const g2 = 1 / (1 - bx * bx - by * by);
  if (!(g2 > 0)) return NaN;
  const cross = bx * ay - by * ax;
  return (2 / 3) * (g2 * g2 * g2 * (ax * ax + ay * ay - cross * cross)) / cm;
}
