// From the simulator's numbers to a laboratory's.
//
// Inside, everything is in Hartree atomic units: Planck's constant ħ, the electron's mass
// and its charge are each 1.  Then a length is counted in Bohr radii a₀, a momentum in
// ħ/a₀, an energy in hartrees Eₕ, a time in ħ/Eₕ, and the speed of light is 137.036, the
// reciprocal of the fine-structure constant.  These are the units of an electron in an
// atom, which is the size of thing these pages are about.
//
// `scales(system)` gives what to multiply each of the simulator's quantities by, and the
// name of the unit that results: 'atomic' leaves them as they are; 'si' gives metres,
// seconds and joule-seconds, with energy in electronvolts and momentum in eV/c, as they
// are spoken of at this scale.

export const A0 = 5.29177210903e-11;             // the Bohr radius, m
export const HARTREE_EV = 27.211386245988;       // Eₕ, eV
export const AU_TIME = 2.4188843265857e-17;      // ħ/Eₕ, s
export const HBAR = 1.054571817e-34;             // J·s
export const C_AU = 137.035999084;               // c in atomic units, 1/α
export const C_SI = 299792458;                   // m/s

// Who the particle is.  Masses in electron masses.
export const PARTICLES = {
  electron: { mass: 1 },
  muon: { mass: 206.768283 },
  proton: { mass: 1836.15267343 },
};
export const PARTICLE_IDS = Object.keys(PARTICLES);
export const SYSTEMS = ['atomic', 'si'];

/**
 * Multipliers and unit names.  A unit whose name ends in a letter that takes a metric
 * prefix is marked so (`prefix`): 52.9 pm, 3.73 keV/c; the atomic ones are symbols and
 * are not.
 */
export function scales(system) {
  if (system === 'si') {
    return {
      length: A0, time: AU_TIME, energy: HARTREE_EV, momentum: HARTREE_EV * C_AU, speed: C_SI / C_AU, action: HBAR,
      units: { length: 'm', time: 's', energy: 'eV', momentum: 'eV/c', speed: 'm/s', action: 'J·s' },
      prefix: true,
    };
  }
  return {
    length: 1, time: 1, energy: 1, momentum: 1, speed: 1, action: 1,
    units: { length: 'a0', time: 'ħ/Eh', energy: 'Eh', momentum: 'ħ/a0', speed: 'αc', action: 'ħ' },
    prefix: false,
  };
}
