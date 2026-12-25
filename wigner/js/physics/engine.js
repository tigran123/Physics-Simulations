// One Wigner function under one mechanics: a scene, a state to begin from, and what
// carries it.  The page runs one of these in a worker for each pane, and the tests run
// them in Node.
//
// Three carriers, one face (W, t, calibrate, advance, observe, marginals, fineness):
//
//   quantum             Moyal's equation on the lattice (propagator.js): `Engine`.
//   classical           Liouville's theorem, point by point (characteristics.js).
//   classical, lattice  Liouville's equation on the lattice, by the same program as the
//                       quantum with the classical rates: an `Engine` too.  Good for as
//                       long as the state stays coarser than the lattice, and kept for
//                       comparing the two mechanics as one program runs them.
//
// `create(description)` gives the one a description asks for.
//
// Time goes in pictures: a scene says how far apart they are (scenes.js), and a picture
// is one or more steps of the propagator.  How many is found by trying: a picture taken
// in n steps is compared with the same taken in 2n, and n is doubled until they agree.
// The method's error falls fourfold when the step is halved, so the difference between n
// and 2n is three quarters of n's own error, and can be shown as such.
//
// A description is plain data, so that it can be handed to a worker:
//
//   { scene, params, mass, hbar, c, quantum, lattice, n, state }
//
// `mass` in electron masses; `hbar` 1 unless Planck's constant is being scaled; `c` the
// speed of light for the energy √(p²c² + m²c⁴), or null for p²/2m; `n` the lattice's
// side; `state` as states.js's wigner() takes it, or absent for the scene's own packet.

import { Grid } from './grid.js';
import { Propagator } from './propagator.js';
import { make } from './states.js';
import { observe, marginals, misfit, fineness } from './observables.js';
import { physical, defaults } from './scenes.js';
import { Characteristics, TOLERANCE, MOST_STEPS, STILL } from './characteristics.js';
import { Current } from './current.js';

export { TOLERANCE, MOST_STEPS };

export class Engine {
  constructor(config) {
    const { scene, params = defaults(scene), mass = 1, hbar = 1, c = null, quantum = true, n = 256, state = null } = config;
    this.config = { scene, params, mass, hbar, c, quantum, n, state };
    this.scene = physical(scene, params, mass, c);
    this.grid = new Grid({ x: this.scene.box.x, p: this.scene.box.p, nx: n });
    this.hbar = hbar;
    this.prop = new Propagator(this.grid, {
      U: this.scene.U, dU: this.scene.dU, diff: this.scene.diff,
      m: mass, hbar, c: c === null ? Infinity : c, quantum,
    });
    this.dt = this.scene.dt;
    this.steps = 1;                  // of the propagator, to a picture
    this.error = 0;                  // of one picture, as calibrate() last found it
    this.restart(state ?? { kind: 'packet', ...this.scene.packet });
  }

  /** From the beginning again with another state: the scene and its tables are kept. */
  restart(state) {
    const { hbar, mass } = this.config;
    this.state = state;
    this.config.state = state;
    this.W = make(this.grid, state, {
      hbar, wrap: this.scene.wrap, centre: this.scene.centre, m: mass,
      omega: this.scene.omega ?? 1 / mass,
    });
    this.k = 0;                      // pictures since the beginning; negative before it
  }

  get t() { return this.k * this.dt; }

  /** The state one picture on, taken in n steps, without touching the state. */
  #trial(n) {
    const W = this.W.slice();
    this.prop.setStep(this.dt / n);
    this.prop.step(W, n);
    return W;
  }

  /**
   * Settles how many steps a picture takes, from the state as it stands.  With `raise`
   * the number is never brought down: for looking again in the middle of a run, where a
   * state may have reached steeper ground than it began on.
   */
  calibrate({ tolerance = TOLERANCE, raise = false } = {}) {
    let n = raise ? this.steps : 1, coarse = this.#trial(n), fine = this.#trial(2 * n), d = misfit(coarse, fine);
    while (d > tolerance && 2 * n <= MOST_STEPS) {
      // More steps are worth taking only while they help.  A difference that does not
      // fall when the step is halved is not the step's doing (it is what the lattice or
      // the box's edge has spoilt, and observables.js's watches are there to say so).
      const finer = this.#trial(4 * n), next = misfit(fine, finer);
      if (next > STILL * d) break;
      n *= 2; coarse = fine; fine = finer; d = next;
    }
    this.steps = n;
    this.error = (4 / 3) * d;
    this.prop.setStep(this.dt / n);
    return n;
  }

  /** So many pictures on; back, if the number is negative. */
  advance(pictures = 1) {
    if (!pictures) return;
    this.prop.setStep(this.dt / this.steps);
    this.prop.step(this.W, this.steps * Math.abs(pictures), pictures < 0);
    this.k += pictures;
  }

  observe() { return observe(this.grid, this.W, { T: this.prop.kin.T, U: this.scene.U, hbar: this.hbar }); }
  marginals(rho, eta) { return marginals(this.grid, this.W, rho, eta); }
  /** What reckons the current that carries W (current.js), made when it is first wanted. */
  flowing() {
    const { mass, hbar, c, quantum } = this.config;
    return this.flow ??= new Current(this.grid, { U: this.scene.U, dU: this.scene.dU, diff: this.scene.diff, m: mass, hbar, c: c === null ? Infinity : c, quantum });
  }
  /** The current itself: { Jx, Jp }, on the lattice. */
  current() {
    return this.flowing().compute(this.W, this.Jx ??= new Float64Array(this.grid.size), this.Jp ??= new Float64Array(this.grid.size));
  }
  /** How much of the state is in waves too fine for the lattice (observables.js). */
  fineness() { return fineness(this.grid, this.W); }
}

/** The engine a description asks for. */
export function create(config) {
  return config.quantum === false && !config.lattice ? new Characteristics(config) : new Engine(config);
}
