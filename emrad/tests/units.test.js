// The unit conversions against numbers every textbook has, and the number formatting.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scales, kineticEV, momentumEV, forcePerMass, C, E_CHARGE, K_COULOMB, PARTICLES } from '../js/physics/units.js';
import { radiatedPower } from '../js/physics/field.js';
import { sig, sci, quantity } from '../../shared/format.js';

const close = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${what}: ${a} vs ${b}`);
const BOHR = 5.29177210903e-11;

test('at the Bohr radius the unit of field is the atomic one, in both systems', () => {
  close(scales(BOHR, 'si').field, 5.14220674763e11, 1e-8, 'V/m');
  close(scales(BOHR, 'gauss').field, 1.7152554e7, 1e-6, 'statV/cm');
});

test('one statvolt per centimetre is 29979.2458 V/m, and a gauss is 1e-4 tesla, at any scale', () => {
  for (const L of [1e-10, 1e-6, 1, 1e3]) {
    const si = scales(L, 'si'), g = scales(L, 'gauss');
    close(si.field / g.field, C * 1e-4, 1e-8, 'V/m per statV/cm');
    close(si.magnetic / g.magnetic, 1e-4, 1e-8, 'T per G');
    close(g.power / si.power, 1e7, 1e-8, 'erg/s per W');
    close(g.length / si.length, 100, 1e-12, 'cm per m');
    close(g.time, si.time, 1e-12, 'the second is the second');
  }
});

test('the classical hydrogen atom radiates 4.6e-8 watts', () => {
  // An electron on a circle of the Bohr radius, held by the proton's attraction.
  const m = PARTICLES.electron.mass;
  const a = (K_COULOMB * E_CHARGE ** 2) / (m * BOHR ** 2);              // m/s²
  const v = Math.sqrt(a * BOHR);                                        // m/s, about c/137
  const s = scales(BOHR, 'si');
  const P = radiatedPower(v / s.speed, 0, 0, a / s.accel) * s.power;
  // Larmor's formula, and the γ⁴ that Liénard's adds for a circle: one part in ten thousand here.
  const gamma4 = 1 / (1 - (v / C) ** 2) ** 2;
  close(P, gamma4 * (2 / 3) * K_COULOMB * E_CHARGE ** 2 * a ** 2 / C ** 3, 1e-9, 'Larmor');
  close(P, 4.6e-8, 0.02, 'watts');
  close(v / C, 1 / 137.036, 1e-4, 'the fine-structure constant');
});

test('kinetic energy: an electron at 0.9c carries 661 keV', () => {
  close(kineticEV('electron', 0.9), 661.3e3, 1e-3, 'eV');
  close(kineticEV('proton', 0.9) / kineticEV('electron', 0.9), 1836.15, 1e-4, 'proton to electron');
  close(kineticEV('electron', 0.01), 0.5 * 510998.95 * 1e-4, 1e-3, 'slow: mv²/2');
});

test('every particle has an antiparticle: the same mass, the other sign, and back again', () => {
  for (const [id, p] of Object.entries(PARTICLES)) {
    const anti = PARTICLES[p.anti];
    assert.ok(anti, `${id} has one`);
    assert.equal(anti.anti, id);
    assert.equal(anti.mass, p.mass);
    assert.equal(anti.sign, -p.sign);
    assert.ok(p.sign === 1 || p.sign === -1);
  }
  assert.equal(PARTICLES.electron.sign, -1);
  assert.equal(PARTICLES.proton.sign, 1);
});

test('momentum: E² = (pc)² + (mc²)², and a slow particle\'s is mv', () => {
  for (const id of ['electron', 'antiproton']) {
    const rest = (PARTICLES[id].mass * C * C) / E_CHARGE;
    for (const v of [0.1, 0.6, 0.99]) {
      const E = kineticEV(id, v) + rest, pc = momentumEV(id, v);
      close(E * E, pc * pc + rest * rest, 1e-12, `${id} at ${v}c`);
    }
    close(momentumEV(id, 1e-3), 1e-3 * rest, 1e-6, 'slow');
  }
  close(momentumEV('electron', 0.9), 1.0551e6, 1e-4, 'an electron at 0.9c, eV/c');
});

test('the force a motion takes: γa across the velocity, γ³a along it', () => {
  const g = 1 / Math.sqrt(1 - 0.8 * 0.8);
  close(forcePerMass(0.8, 0, 0, 2), g * 2, 1e-12, 'across');
  close(forcePerMass(0.8, 0, 2, 0), g ** 3 * 2, 1e-12, 'along');
  close(forcePerMass(0, 0.8, 0, -2), g ** 3 * 2, 1e-12, 'along, the other axis');
  close(forcePerMass(0, 0, 3, 4), 5, 1e-12, 'at rest it is the acceleration');
  // The LHC: a proton of 7 TeV is held on a bend of 2804 m by a field of 8.33 T.
  const gamma = 7e12 / ((PARTICLES.proton.mass * C * C) / E_CHARGE), v = Math.sqrt(1 - 1 / gamma ** 2);
  const F = PARTICLES.proton.mass * forcePerMass(v, 0, 0, (v * C) ** 2 / 2804);
  close(F, E_CHARGE * v * C * 8.33, 1e-3, 'newtons');
  // and the same motion takes 1836 times less of an electron
  close(PARTICLES.proton.mass / PARTICLES.electron.mass, 1836.15, 1e-5, 'proton to electron');
});

test('an electron outruns light in water above 264 keV, a proton above 485 MeV', () => {
  close(kineticEV('electron', 1 / 1.33), 264e3, 2e-3, 'electron');
  close(kineticEV('proton', 1 / 1.33), 485e6, 2e-3, 'proton');
  close(kineticEV('positron', 1 / 1.33), kineticEV('electron', 1 / 1.33), 1e-15, 'and its antiparticle the same');
});

test('numbers are written to three figures, with the language\'s decimal mark', () => {
  assert.equal(sig(0.8537, 'en'), '0.854');
  assert.equal(sig(0.8537, 'ru'), '0,854');
  assert.equal(sig(12.345, 'en'), '12.3');
  assert.equal(sig(1234.5, 'en'), '1230');           // three figures are three figures
  assert.equal(sci(1.4399e11, 'en'), '1.44×10¹¹');
  assert.equal(sci(1.4399e-11, 'ru'), '1,44×10⁻¹¹');
  assert.equal(sci(9.996e5, 'en'), '1.00×10⁶');
  assert.equal(sci(0.25, 'en'), '0.250');
  assert.equal(sci(0, 'en'), '0');
});

test('quantities take a metric prefix where the unit allows one', () => {
  assert.equal(quantity(5.1422e11, 'V/m', 'en'), '514 GV/m');
  assert.equal(quantity(4.6e-8, 'W', 'en'), '46.0 nW');
  assert.equal(quantity(4.6e-8, 'Вт', 'ru'), '46,0 нВт');
  assert.equal(quantity(999.96, 'Hz', 'en'), '1.00 kHz');
  assert.equal(quantity(1.7152554e7, 'statV/cm', 'en', { prefix: false }), '1.72×10⁷ statV/cm');
  assert.equal(quantity(3e-30, 'W', 'en'), '3.00×10⁻³⁰ W');
  assert.equal(quantity(0, 'T', 'en'), '0 T');
});
