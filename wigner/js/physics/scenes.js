// The scenes: a potential, a box of phase space to watch it in, and a state to begin from.
//
// Every scene is written for an electron, in atomic units (units.js), and is of an
// atom's size: a few Bohr radii across, a few ħ/a₀ high.  For a heavier particle the
// same picture serves, by a law of scaling the Schrödinger equation has: let the
// potential be weaker by the particle's mass, and everything happens in the same places
// with the same momenta, slower by the mass.  So a scene's u(x) here is the potential
// times the mass, and its dt the time between pictures divided by it; `physical()` turns
// a scene into what the propagator is to be given.  (A proton held in a harmonic well to
// within one Bohr radius has ħω = 15 meV, a vibration of a molecule; an electron so
// held, 27 eV, an atom.  The scaling is physics, not a convenience.)
//
// What a scene's `make(params)` returns:
//
//   u(x), du(x)   the potential and its slope
//   diff(x, s)    u(x + s) − u(x − s) in closed form, where there is one
//   box           { x: [from, to], p: [from, to] }
//   dt            the time between two pictures, about 1/128 of what the scene takes
//                 to do its characteristic thing once (`period`)
//   packet        where the state begins and how wide: { x0, p0, sx }, with sp for a
//                 state that is not a minimum packet
//   centre        the place a cat's second packet is mirrored through
//   omega         for a well with a bottom, the frequency of small swings about it
//   top           where there is one, the energy that parts two kinds of orbit: the top
//                 of a wall or a hill, the energy at which a well lets go
//
// and of the scene itself: `wrap`, true where the potential repeats and the box is one
// turn of it, so that the box being a ring in x (grid.js) is the truth; `open`, where
// nothing holds the particle and it will come to the box's ends, which is the end of the
// scene; `defaults`, the switches it wants set otherwise than usual.
//
// A well's box is fitted to it (`fit`): the scene's own packet, out to five of its widths,
// is taken for the state; the greatest energy any point of that has is found; and the box
// is made to hold every orbit of that energy, in x and in p.  A box cut closer leaks: the
// faint outskirts of a packet ride orbits a good deal larger than its middle does, and
// what goes out through the top of the box comes in at the bottom (grid.js).  Where the
// particle is not held (a free one, a hill) the box is simply given, and the scene is
// over when the state reaches its ends.
//
// The boxes come out of a size a lattice of 256 by 256 serves at ħ = 1 with room to
// spare: an area of a few hundred ħ (Grid.hbarMin).

/** 1/cosh² and tanh of z from one exponential: neither can overflow. */
const sech2 = (z) => { const e = Math.exp(-2 * Math.abs(z)), d = 1 + e; return (4 * e) / (d * d); };
const sech2tanh = (z) => { const e = Math.exp(-2 * Math.abs(z)), d = 1 + e; return (Math.sign(z) * 4 * e * (1 - e)) / (d * d * d); };

/** How many of its widths out a packet is taken to reach, in fitting a box to it. */
const REACH = 5;

/** The greatest p²/2 + u(x) on the ellipse REACH widths out from a minimum packet's middle. */
function topEnergy(u, { x0, p0, sx }) {
  const sp = 1 / (2 * sx);
  let E = -Infinity;
  for (let a = 0; a < 96; a++) {
    const phi = (2 * Math.PI * a) / 96, x = x0 + REACH * sx * Math.cos(phi), p = p0 + REACH * sp * Math.sin(phi);
    E = Math.max(E, 0.5 * p * p + u(x));
  }
  return E;
}

/**
 * The box that holds every orbit of energy up to the packet's greatest, looked for
 * between `from` and `to`: from the leftmost place such an orbit reaches to the
 * rightmost, and as high as the fastest of them goes, with a twentieth to spare.  With a
 * `ceiling`, orbits of more energy than that are given up: a well that lets go of the
 * particle above some energy has no box for those.
 */
function fit(u, packet, from, to, ceiling = Infinity) {
  const E = Math.min(topEnergy(u, packet), ceiling), N = 2000;
  let lo = Infinity, hi = -Infinity, floor = Infinity;
  for (let i = 0; i <= N; i++) {
    const x = from + ((to - from) * i) / N, v = u(x);
    if (v <= E) { lo = Math.min(lo, x); hi = Math.max(hi, x); floor = Math.min(floor, v); }
  }
  const pad = 0.05 * (hi - lo), P = 1.05 * Math.sqrt(2 * (E - floor));
  return { x: [Math.max(from, lo - pad), Math.min(to, hi + pad)], p: [-P, P] };
}

export const SCENES = {
  // Nothing acts.  The packet drifts and shears: fast parts get ahead of slow ones.
  free: {
    params: {},
    open: true,
    make: () => ({
      u: () => 0, du: () => 0, diff: () => 0,
      box: { x: [-12, 12], p: [-6, 6] }, dt: 0.05, period: 6.4,
      packet: { x0: -6, p0: 2, sx: 1 }, centre: 0,
    }),
  },

  // ½ω²x².  Every point of the plane goes round at one rate, so any state turns rigidly:
  // here, and for a free particle, quantum and classical mechanics move W alike.  The
  // packet is the well's own (a coherent state) at ω = 1; at another ω it is too wide or
  // too narrow for the well, and breathes as it goes round.
  harmonic: {
    params: { omega: { min: 0.5, max: 2, step: 0.05, def: 1 } },
    make: ({ omega }) => {
      const u = (x) => 0.5 * omega * omega * x * x, packet = { x0: 3, p0: 0, sx: Math.SQRT1_2 };
      return {
        u, du: (x) => omega * omega * x, diff: (x, s) => 2 * omega * omega * x * s,
        box: fit(u, packet, -16, 16), dt: (2 * Math.PI) / omega / 128, period: (2 * Math.PI) / omega,
        packet, centre: 0, omega,
      };
    },
  },

  // ½kx² + ¼βx⁴.  With β the wider swings are the quicker, and a state is wound into a
  // whorl; the quantum state is wound too, then breaks into copies of itself.
  quartic: {
    params: { k: { min: 0, max: 1, step: 0.05, def: 1 }, beta: { min: 0, max: 0.5, step: 0.01, def: 0.1 } },
    make: ({ k, beta }) => {
      const u = (x) => 0.5 * k * x * x + 0.25 * beta * x * x * x * x, packet = { x0: 2.5, p0: 0, sx: Math.SQRT1_2 };
      // The rate of the packet's own swing, near enough: of small ones about the place it starts from.
      const rate = Math.sqrt(k + 3 * beta * packet.x0 * packet.x0) || 1;
      return {
        u, du: (x) => k * x + beta * x * x * x, diff: (x, s) => 2 * x * s * (k + beta * (x * x + s * s)),
        box: k + beta > 0 ? fit(u, packet, -16, 16) : { x: [-12, 12], p: [-6, 6] },
        dt: (2 * Math.PI) / rate / 128, period: (2 * Math.PI) / rate,
        packet, centre: 0, omega: Math.sqrt(Math.max(k, 0.05)),
      };
    },
  },

  // h((x/a)² − 1)²: two wells at ±a and a wall of height h between.  The packet is the
  // left well's own lowest state, near enough.
  double: {
    params: { a: { min: 1.5, max: 3, step: 0.05, def: 2 }, h: { min: 0.5, max: 6, step: 0.1, def: 2 } },
    make: ({ a, h }) => {
      const omega = Math.sqrt(8 * h) / a;                    // of small swings in either well
      const u = (x) => { const q = (x * x) / (a * a) - 1; return h * q * q; };
      const packet = { x0: -a, p0: 0, sx: Math.sqrt(1 / (2 * omega)) };
      return {
        u, du: (x) => ((4 * h * x) / (a * a)) * ((x * x) / (a * a) - 1),
        diff: (x, s) => ((8 * h * x * s) / (a * a)) * ((x * x + s * s) / (a * a) - 1),
        box: fit(u, packet, -16, 16), dt: (2 * Math.PI) / omega / 128, period: (2 * Math.PI) / omega,
        packet, centre: 0, omega, top: h,
      };
    },
  },

  // −V cos x, one turn of it: a pendulum, x its angle, and the box really is a ring.
  // Swings that stay below the top are held, and wider ones are the slower: a whorl wound
  // the other way from the quartic well's.  What goes over the top goes round and round,
  // and on the line that x is here, further away for ever (observables.js, on fineness).
  // The well must be deep to hold more than a few levels: the curve through the top
  // encloses an area of 16√V, a level to every 2πħ of it.
  pendulum: {
    params: { V: { min: 15, max: 40, step: 0.5, def: 25 } },
    wrap: true,
    make: ({ V }) => {
      // The packet is the well's own lowest state moved a radian out: all but a millionth
      // of it stays below the top.
      const u = (x) => -V * Math.cos(x), packet = { x0: 1, p0: 0, sx: Math.sqrt(1 / (2 * Math.sqrt(V))) };
      return {
        u, du: (x) => V * Math.sin(x), diff: (x, s) => 2 * V * Math.sin(x) * Math.sin(s),
        box: { x: [-Math.PI, Math.PI], p: fit(u, packet, -Math.PI, Math.PI).p },
        dt: (2 * Math.PI) / Math.sqrt(V) / 128, period: (2 * Math.PI) / Math.sqrt(V),
        packet, centre: 0, omega: Math.sqrt(V), top: V,
      };
    },
  },

  // h/cosh²(x/w): a smooth hill.  Classically a particle passes if its energy is above h
  // and turns back if not; quantum mechanics lets through a part of either.
  barrier: {
    params: { h: { min: 0.5, max: 6, step: 0.1, def: 2.5 }, w: { min: 0.3, max: 2, step: 0.05, def: 0.7 } },
    open: true,
    make: ({ h, w }) => ({
      u: (x) => h * sech2(x / w), du: (x) => ((-2 * h) / w) * sech2tanh(x / w),
      // No higher than the packet's own momenta, which a hill can turn round but not add to:
      // the two parts it is split into are far apart in the end, and the fringes between
      // them fine, and a box no taller than it need be leaves the lattice most to draw them with.
      box: { x: [-16, 16], p: [-4.2, 4.2] }, dt: 0.05, period: 6.4,
      packet: { x0: -8, p0: 2.2, sx: 1.6 }, centre: 0, top: h,
    }),
  },

  // D(1 − e^(−ax))²: steep on the left, levelling off at D on the right; the bond of a
  // molecule.  Its levels are spaced so that a packet comes back to itself exactly.
  morse: {
    params: { D: { min: 4, max: 12, step: 0.5, def: 8 }, a: { min: 0.15, max: 0.4, step: 0.01, def: 0.25 } },
    make: ({ D, a }) => {
      const omega = a * Math.sqrt(2 * D);
      const u = (x) => { const q = 1 - Math.exp(-a * x); return D * q * q; };
      const packet = { x0: 2.5, p0: 0, sx: Math.sqrt(1 / (2 * omega)) };
      return {
        u, du: (x) => { const e = Math.exp(-a * x); return 2 * D * a * e * (1 - e); },
        diff: (x, s) => D * (4 * Math.exp(-a * x) * Math.sinh(a * s) - 2 * Math.exp(-2 * a * x) * Math.sinh(2 * a * s)),
        box: fit(u, packet, -12, 40, 0.97 * D), dt: (2 * Math.PI) / omega / 128, period: (2 * Math.PI) / omega,
        packet, centre: 0, omega, top: D,
      };
    },
  },

  // Nothing acts, and the energy is √(p²c² + m²c⁴): no part of the packet can go faster
  // than light, however great its momentum.
  relativistic: {
    params: {},
    open: true,
    defaults: { relativistic: true, c: 1.5 },
    make: () => ({
      u: () => 0, du: () => 0, diff: () => 0,
      box: { x: [-16, 16], p: [-6.5, 6.5] }, dt: 0.05, period: 6.4,
      packet: { x0: 0, p0: 0, sx: 0.4 }, centre: 0,
    }),
  },
};

export const SCENE_IDS = Object.keys(SCENES);

/** A scene's sliders at their starting values. */
export function defaults(id) {
  const out = {};
  for (const [name, d] of Object.entries(SCENES[id].params)) out[name] = d.def;
  return out;
}

/** A value brought within its slider's range. */
export function clampParam(id, name, value) {
  const d = SCENES[id].params[name];
  return Math.min(d.max, Math.max(d.min, value));
}

/**
 * The scene for a particle of mass m: the same picture, the potential weaker by m and
 * the pictures m times further apart in time.  `c`: the speed of light, where the energy
 * is the relativistic one.  Returns the scene's own description with
 * { U, dU, diff, dt, period, omega, top } in place of { u, du, diff, dt, period, omega, top }.
 */
export function physical(id, params = defaults(id), m = 1, c = null) {
  const scene = SCENES[id], s = scene.make(params), one = m === 1;
  // With the relativistic energy (c given) a well's box is made taller.  The same kinetic
  // energy K is then more momentum, √(2mK)·√(1 + K/2mc²), than p²/2m has it, and a box
  // fitted to hold the one would let the other out at the top.
  let box = s.box;
  if (c !== null && !scene.open) {
    const P = box.p[1], grow = Math.sqrt(1 + (P / (2 * m * c)) ** 2);
    box = { x: box.x, p: [box.p[0] * grow, P * grow] };
  }
  return {
    id, wrap: Boolean(scene.wrap), open: Boolean(scene.open), box, packet: s.packet, centre: s.centre ?? 0,
    U: one ? s.u : (x) => s.u(x) / m, dU: one ? s.du : (x) => s.du(x) / m,
    diff: !s.diff ? null : one ? s.diff : (x, d) => s.diff(x, d) / m,
    dt: s.dt * m, period: s.period * m,
    omega: s.omega === undefined ? undefined : s.omega / m,
    top: s.top === undefined ? undefined : s.top / m,
  };
}
