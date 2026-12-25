// Atomic units, against the constants they are made of.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A0, HARTREE_EV, AU_TIME, HBAR, C_AU, C_SI, PARTICLES, PARTICLE_IDS, SYSTEMS, scales } from '../js/physics/units.js';
import { C_AU as C_PROP } from '../js/physics/propagator.js';

const rel = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);
const M_E = 9.1093837015e-31, E_CHARGE = 1.602176634e-19;

test('the atomic units hang together', () => {
  rel(HBAR * HBAR / (M_E * A0 * A0) / E_CHARGE, HARTREE_EV, 1e-8, 'Eₕ = ħ²/mₑa₀²');
  rel(HBAR / (HARTREE_EV * E_CHARGE), AU_TIME, 1e-8, 'the unit of time is ħ/Eₕ');
  rel(HBAR / (M_E * A0), C_SI / C_AU, 1e-8, 'the unit of speed is αc');
  rel(M_E * C_SI * C_SI / E_CHARGE / (C_AU * C_AU), HARTREE_EV, 1e-8, 'Eₕ = α²mₑc²');
  assert.equal(C_AU, C_PROP);
});

test('the scales: atomic leaves numbers alone, SI gives metres, seconds, eV and eV/c', () => {
  const a = scales('atomic'), s = scales('si');
  for (const q of ['length', 'time', 'energy', 'momentum', 'speed', 'action']) assert.equal(a[q], 1, q);
  assert.equal(s.length, A0); assert.equal(s.time, AU_TIME); assert.equal(s.energy, HARTREE_EV); assert.equal(s.action, HBAR);
  rel(s.momentum, (HBAR / A0) * C_SI / E_CHARGE, 1e-8, 'ħ/a₀ in eV/c');
  rel(s.speed * C_AU, C_SI, 1e-15, 'c in atomic units is 137.036');
  rel(s.length / s.time, s.speed, 1e-8, 'a length over a time is a speed');
  rel(s.momentum * s.momentum / (2 * 510998.95), s.energy / 2, 1e-8, 'p²/2m of one unit of momentum, for an electron of 511 keV');
  assert.deepEqual(SYSTEMS, ['atomic', 'si']); assert.equal(a.prefix, false); assert.equal(s.prefix, true);
  assert.deepEqual(Object.keys(a.units), Object.keys(s.units));
});

test('the particles', () => {
  assert.deepEqual(PARTICLE_IDS, ['electron', 'muon', 'proton']);
  assert.equal(PARTICLES.electron.mass, 1);
  rel(PARTICLES.proton.mass, 1.67262192369e-27 / M_E, 1e-9, 'the proton'); rel(PARTICLES.muon.mass, 1.883531627e-28 / M_E, 1e-8, 'the muon');
});
