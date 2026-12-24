// From the simulator's numbers to a laboratory's.
//
// Inside, c = 1, the charge is the elementary charge with e/(4πε₀) = 1, and one unit of
// length is whatever the reader says it is: an ångström, a micron, a metre.  Everything
// else follows from that one choice, because the picture is the same at every size:
// electrodynamics has no scale of its own.
//
// `scales(L, system)` gives, for a unit of length of L metres, what to multiply each of
// the simulator's quantities by, in SI or in Gaussian (CGS) units.

export const C = 299792458;                    // m/s
export const E_CHARGE = 1.602176634e-19;       // C
export const K_COULOMB = 8.9875517923e9;       // 1/(4πε₀), N·m²/C²
export const E_ESU = 4.80320471e-10;           // the same charge, statC

// Who the charge is.  All four carry the elementary charge; `anti` is the one of the same
// mass and the other sign, which is what the charge becomes when its sign is turned.
const M_E = 9.1093837015e-31, M_P = 1.67262192369e-27;      // kg
export const PARTICLES = {
  electron: { mass: M_E, sign: -1, anti: 'positron' },
  positron: { mass: M_E, sign: 1, anti: 'electron' },
  proton: { mass: M_P, sign: 1, anti: 'antiproton' },
  antiproton: { mass: M_P, sign: -1, anti: 'proton' },
};
export const PARTICLE_IDS = Object.keys(PARTICLES);
export const SYSTEMS = ['si', 'gauss'];

// One unit of length is 10^SCALE_MIN … 10^SCALE_MAX metres.
export const SCALE_MIN = -12, SCALE_MAX = 3;

/**
 * Multipliers and unit names for a unit of length of L metres.
 *
 *   length, time, speed, accel   as they say
 *   field      E; the simulator's E is in units of e/(4πε₀L²)
 *   magnetic   B; the simulator carries c·B, in the same units as E
 *   power      radiated power; the simulator's is in units of e²c/(4πε₀L²)
 *   frequency  of anything that repeats once per unit of time
 *   mass       a kilogram in the system's unit of mass, for the force: a mass in kg,
 *              times this, times an acceleration in the system's units, is a force in them
 */
export function scales(L, system) {
  if (system === 'gauss') {
    const l = 100 * L, c = 100 * C;            // cm, cm/s
    const field = E_ESU / (l * l);
    return {
      length: l, time: l / c, speed: c, accel: (c * c) / l,
      field, magnetic: field,                  // in Gaussian units E and B share a unit
      power: (E_ESU * E_ESU * c) / (l * l), frequency: c / l, mass: 1000,
      units: { length: 'cm', time: 's', speed: 'cm/s', accel: 'cm/s2', field: 'statV/cm', magnetic: 'G', power: 'erg/s', frequency: 'Hz', force: 'dyn' },
    };
  }
  const field = (K_COULOMB * E_CHARGE) / (L * L);
  return {
    length: L, time: L / C, speed: C, accel: (C * C) / L,
    field, magnetic: field / C,
    power: (K_COULOMB * E_CHARGE * E_CHARGE * C) / (L * L), frequency: C / L, mass: 1,
    units: { length: 'm', time: 's', speed: 'm/s', accel: 'm/s2', field: 'V/m', magnetic: 'T', power: 'W', frequency: 'Hz', force: 'N' },
  };
}

/** Kinetic energy (γ − 1) m c² of a particle at speed v (a fraction of c), in electronvolts. */
export function kineticEV(particle, v) {
  const gamma = 1 / Math.sqrt(1 - v * v);
  return ((gamma - 1) * PARTICLES[particle].mass * C * C) / E_CHARGE;
}

/** Momentum γ m v of a particle at speed v (a fraction of c), as p·c in electronvolts: the number that stands before "eV/c". */
export function momentumEV(particle, v) {
  const gamma = 1 / Math.sqrt(1 - v * v);
  return (gamma * v * PARTICLES[particle].mass * C * C) / E_CHARGE;
}

/**
 * The force a motion takes, for each unit of mass:  |dp/dt| / m = |γ a + γ³ (v·a) v|,
 * with the velocity v a fraction of c and the acceleration a in any units, which are
 * the answer's too.  Across the velocity it is γ a; along it, γ³ a.
 */
export function forcePerMass(vx, vy, ax, ay) {
  const g = 1 / Math.sqrt(1 - vx * vx - vy * vy), k = g * g * g * (vx * ax + vy * ay);
  return Math.hypot(g * ax + k * vx, g * ay + k * vy);
}
