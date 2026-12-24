// The field lines of several charges that all stay on one straight line, from a formula.
//
// The lines of a sum of fields are not the lines of each, and in general they can only
// be found by following the summed field step by step (tracer.js).  But charges that
// move along one common axis make a field with that axis' symmetry, and such a field
// has a flux function: the flux of E through the disc that the point P, carried round
// the axis, is the rim of.  Call it 2π ψ(P).  No field line crosses a surface on which ψ
// is constant, for nothing flows through the sides of a tube of flux; so in any plane
// through the axis the field lines ARE the curves ψ = constant.
//
// For one charge ψ is known.  In its own rest frame its lines are straight and evenly
// spread, and the light that reaches P now left it at the angle θ′ to the axis, in that
// frame; the disc through P catches all the lines inside the cone of that angle, which
// is the fraction (1 − cos θ′)/2 of them.  Seen from the lab that direction is aberrated,
// as for one charge alone (lines.js):
//
//     cos θ′ = (cos θ − β) / (1 − β cos θ),
//
// θ being the angle to the axis of the direction n̂ from where the charge was to P, and
// β its speed along the axis then, against the light speed of the medium.  (On a straight
// line there is no Thomas precession to add.)  Fluxes add, so for several charges
//
//     ψ(P) = Σ qᵢ (1 − cos θ′ᵢ),        each at its own retarded time,
//
// with qᵢ = ±1.  In a medium it is the flux of n²E that this is, the same lines.
// Its slope is the field itself, turned a quarter turn: with ρ the distance from the
// axis, |∇ψ| = ρ n²|E|, which is what lets a shader draw a line of even width (shaders.js).
//
// The lines are drawn where ψ is half a step off a whole number of steps: equal steps of
// ψ, so that the same flux passes between any two neighbours, and their crowding is the
// strength of the field.  Near a charge that is NOT the even fan in angle a single charge
// is drawn with: evenly spread in space, lines cut by a plane through the axis are
// sparser toward the axis.  A whole charge is 2 of ψ; the lines it sends come in pairs,
// one each side of the axis, so `count` lines to a charge is a step of 4/count.
//
// tests/flux.test.js checks all of this against the exact field.

import { retardedTime } from './retarded.js';

const s = new Float64Array(6);

/**
 * ψ at (px, py) at time t for `charges` ({ hist, sign }) on the axis [x, y, ux, uy] (a
 * point of it and its direction).  `from` is as in fieldLW.
 */
export function flux(charges, axis, cm, px, py, t, from = 0) {
  const ux = axis[2], uy = axis[3];
  let psi = 0;
  for (const c of charges) {
    retardedTime(c.hist, cm, px, py, t, s, from);
    const rx = px - s[0], ry = py - s[1], R = Math.hypot(rx, ry);
    const cos = (rx * ux + ry * uy) / R, beta = (s[2] * ux + s[3] * uy) / cm;
    psi += c.sign * (1 - (cos - beta) / (1 - beta * cos));
  }
  return psi;
}

/** The step of ψ from one line to the next, for `count` lines to a charge. */
export const fluxStep = (count) => 4 / count;

/**
 * Which line a value of ψ is nearest to, and how far from it: the lines are at
 * ψ = (m + ½)·step for whole m.  Returns m; the distance, in ψ, is left in `off.d`.
 */
export function nearestLine(psi, step, off = null) {
  const g = psi / step - 0.5, m = Math.round(g);
  if (off) off.d = (g - m) * step;
  return m;
}
