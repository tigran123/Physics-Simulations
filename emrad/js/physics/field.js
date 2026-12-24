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
export function fieldLW(hist, cm, px, py, t, out) {
  const tp = retardedTime(hist, cm, px, py, t, st);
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
 * against their spacing: sigma ≥ 1.5 (1 + v_max/cm) h keeps the sum exact to many digits.
 *
 *   out = [Ex, Ey, cm·Bz]
 */
export function fieldIntegral(hist, cm, px, py, t, sigma, out) {
  const b = hist.buf, h = hist.h, n = hist.n;
  const tFirst = hist.tFirst;
  const inv2s2 = 0.5 / (sigma * sigma);
  const norm = h / (sigma * Math.sqrt(2 * Math.PI));
  const cut = 6 * sigma;
  let ex = 0, ey = 0, bz = 0;
  // Past the newest sample the charge is carried on uniformly for as long as the bell
  // reaches, so that points nearer than light goes in that time are not short-changed.
  const extra = Math.ceil(cut / h);
  const last = hist.slotOf(n - 1) * 6;
  for (let j = 0; j < n + extra; j++) {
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
    const R = Math.hypot(rx, ry);
    const u = t - (tFirst + j * h) - R / cm;
    if (u > cut || u < -cut) continue;
    const g = norm * Math.exp(-u * u * inv2s2);
    const gp = -2 * u * inv2s2 * g;
    const nx = rx / R, ny = ry / R;
    const bx = vx / cm, by = vy / cm;
    const near = g / (R * R), far = gp / (cm * R);
    ex += near * nx + far * (nx - bx);
    ey += near * ny + far * (ny - by);
    bz += (near + far) * (bx * ny - by * nx);
  }
  const eps = cm * cm;
  out[0] = eps * ex; out[1] = eps * ey; out[2] = eps * bz;
  return out;
}

/**
 * The power the charge is radiating, by Liénard's formula, in units of q²/(4πε₀) c:
 *
 *   P = (2/3) γ⁶ [ a² − (v × a)² ]        (c = 1, vacuum)
 */
export function radiatedPower(vx, vy, ax, ay) {
  const g2 = 1 / (1 - vx * vx - vy * vy);
  const cross = vx * ay - vy * ax;
  return (2 / 3) * g2 * g2 * g2 * (ax * ax + ay * ay - cross * cross);
}
