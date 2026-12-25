// The service a pane's worker runs, driven here by hand.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Service, AUDIT, ARROWS } from '../js/physics/service.js';
import { create } from '../js/physics/engine.js';
import { unpaired, turnOf } from '../js/physics/cardtables.js';

function rig() {
  const out = [], service = new Service((message, transfer) => out.push({ message, transfer }));
  const drain = () => { let n = 0; while (service.tick()) n++; return n; };
  return { out, service, drain };
}
const worst = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };

test('a beginning sends the first picture, and its arrays are handed over', () => {
  const { out, service } = rig();
  service.handle({ epoch: 1, make: { scene: 'harmonic', n: 64 } });
  assert.equal(out.length, 1);
  const { message: m, transfer } = out[0];
  assert.equal(m.k, 0); assert.equal(m.t, 0); assert.equal(m.epoch, 1);
  assert.ok(m.W instanceof Float32Array && m.W.length === 64 * 64 && m.rho.length === 64 && m.eta.length === 64);
  assert.deepEqual(transfer, [m.W.buffer, m.rho.buffer, m.eta.buffer]);
  assert.ok(Math.abs(m.obs.norm - 1) < 1e-6 && Math.abs(m.obs.x - 3) < 1e-6);
  assert.equal(service.busy, false);
});

test('it goes to the picture asked for one at a time, forward and back, and is the engine itself', () => {
  const { out, service, drain } = rig();
  for (const quantum of [true, false]) {
    out.length = 0;
    const config = { scene: 'quartic', n: 64, quantum };
    service.handle({ epoch: quantum ? 1 : 2, make: config });
    service.handle({ epoch: quantum ? 1 : 2, target: 5 });
    assert.equal(drain(), 4);                                // tick() says whether more are to come: four times true, then false
    assert.deepEqual(out.map((o) => o.message.k), [0, 1, 2, 3, 4, 5]);
    const mine = create(config); mine.calibrate(); for (let k = 0; k < 5; k++) mine.advance(1);
    assert.ok(worst(out[5].message.W, Float32Array.from(mine.W)) === 0, 'the same numbers as an engine run here');
    assert.equal(out[5].message.steps, mine.steps);
    service.handle({ epoch: quantum ? 1 : 2, target: 3 });
    drain();
    assert.deepEqual(out.slice(6).map((o) => o.message.k), [4, 3]);
    assert.ok(worst(out[7].message.W, out[3].message.W) < 1e-6, 'back at picture 3');
  }
});

test('a message of an earlier beginning is not heard', () => {
  const { out, service, drain } = rig();
  service.handle({ epoch: 3, make: { scene: 'harmonic', n: 64 } });
  service.handle({ epoch: 2, target: 9 });
  assert.equal(service.busy, false);
  service.handle({ epoch: 2, make: { scene: 'free', n: 64 } });
  assert.equal(out.length, 1);
  service.handle({ epoch: 3, target: 2 }); drain();
  assert.equal(out.length, 3);
});

test('another state: from the beginning again, the scene kept', () => {
  const { out, service, drain } = rig();
  service.handle({ epoch: 1, make: { scene: 'harmonic', n: 64 } });
  service.handle({ epoch: 1, target: 4 }); drain();
  service.handle({ epoch: 2, state: { kind: 'cat', x0: 2, p0: 1, sx: 0.7 } });
  const m = out[out.length - 1].message;
  assert.equal(m.k, 0); assert.equal(m.epoch, 2); assert.ok(m.obs.negative > 0.2, 'a cat');
  assert.equal(service.busy, false, 'and it waits to be asked');
  for (const quantum of [true, false]) {
    const a = create({ scene: 'harmonic', n: 64, quantum }), b = create({ scene: 'harmonic', n: 64, quantum, state: { kind: 'cat', x0: 2, p0: 1, sx: 0.7 } });
    a.advance(7); a.restart({ kind: 'cat', x0: 2, p0: 1, sx: 0.7 });
    assert.equal(a.k, 0); assert.equal(worst(a.W, b.W), 0);
    a.advance(9); b.advance(9); assert.ok(worst(a.W, b.W) < 1e-12);
    assert.deepEqual(a.config.state, b.config.state);
  }
});

test('now and then it looks whether the lattice still follows', () => {
  const { out, service, drain } = rig();
  // A cat too wide for a lattice of 32: its fringes are finer than the lattice's momenta from the start.
  service.handle({ epoch: 1, make: { scene: 'harmonic', n: 32, state: { kind: 'cat', x0: 5, p0: 0, sx: 0.5 } } });
  assert.ok(out[0].message.fine.p > 0.01, `${out[0].message.fine.p}`);
  service.handle({ epoch: 2, make: { scene: 'harmonic', n: 64 } });
  service.handle({ epoch: 2, target: AUDIT }); drain();
  const last = out[out.length - 1].message;
  assert.equal(last.k, AUDIT); assert.ok(last.fine.p < 1e-10 && last.fine.x < 1e-10);
  assert.ok(last.ms >= 0 && last.steps >= 1);
});

test('the current comes with the pictures while it is asked for, and the picture in hand is sent again when it is', () => {
  const { out, service, drain } = rig();
  service.handle({ epoch: 1, make: { scene: 'quartic', n: 64 } });
  service.handle({ epoch: 1, target: 20 }); drain();
  assert.equal(out[out.length - 1].message.flow, null);
  const before = out.length;
  service.handle({ epoch: 1, flow: true });
  assert.equal(out.length, before + 1, 'sent again');
  const m = out[out.length - 1].message;
  assert.equal(m.k, 20); assert.equal(m.flow.n, ARROWS); assert.equal(m.flow.J.length, 2 * ARROWS * ARROWS);
  assert.ok(m.flow.J.some((v) => v !== 0) && m.flow.still.length % 3 === 0);
  // Where W is greatest the current along x is W·p there.
  service.handle({ epoch: 1, target: 21 }); drain();
  assert.ok(out[out.length - 1].message.flow, 'and with the next');
  service.handle({ epoch: 1, flow: false });
  assert.equal(out[out.length - 1].message.flow, null);
  // The classical engine has one too.
  service.handle({ epoch: 2, make: { scene: 'quartic', n: 64, quantum: false } });
  service.handle({ epoch: 2, flow: true });
  assert.equal(out[out.length - 1].message.flow.J.length, 2 * ARROWS * ARROWS);
});

test('for a pane the graphics card carries, it makes what is worked out once and runs nothing', () => {
  const { out, service } = rig(), make = { scene: 'quartic', n: 32, state: { kind: 'cat', x0: 1.5, p0: 0, sx: 0.6 } };
  service.handle({ epoch: 1, gen: 1, card: true, make });
  // The beginning: the first state as pairs of rows, with its numbers, and handed over.
  assert.equal(out.length, 1);
  const { message: m, transfer } = out[0], f = m.first, mine = create({ ...make, quantum: true });
  assert.ok(f && m.epoch === 1 && m.k === undefined, 'what comes is a beginning for the card, not a picture');
  assert.deepEqual(unpaired(f.W, 32, 32), new Float32Array(mine.W));
  assert.deepEqual(transfer, [f.W.buffer, f.rho.buffer, f.eta.buffer]);
  assert.ok(Math.abs(f.obs.purity - mine.observe().purity) < 1e-12 && f.dt === mine.dt && f.n === 32);
  assert.equal(service.busy, false);
  assert.equal(service.tick(), false, 'there is no picture for it to make');
  // A table, of this engine and of no other.
  service.handle({ gen: 1, table: { kind: 'U', factor: mine.dt } });
  service.handle({ gen: 7, table: { kind: 'U', factor: mine.dt } });
  assert.equal(out.length, 2, 'a table asked of an engine that is no more is not made');
  const t = out[1].message.table;
  assert.deepEqual([out[1].message.gen, t.kind, t.factor, t.width, t.height], [1, 'U', mine.dt, 16, 17]);
  assert.deepEqual(out[1].transfer, [t.data.buffer]);
  mine.prop.setStep(mine.dt);
  const [c, sn] = turnOf(t.data[4 * (5 * 16 + 3)], t.data[4 * (5 * 16 + 3) + 1]);      // wave 5 of column 6
  assert.ok(Math.abs(c - mine.prop.tables.pot.cos[6 * 17 + 5]) < 2e-7 && Math.abs(sn - mine.prop.tables.pot.sin[6 * 17 + 5]) < 2e-7);
  // Another state for the same engine: another beginning, and the engine's tables still its own.
  service.handle({ epoch: 2, card: true, state: { kind: 'packet', x0: -1, p0: 0.5, sx: 0.7 } });
  assert.equal(out.length, 3);
  assert.ok(out[2].message.first && out[2].message.epoch === 2 && Math.abs(out[2].message.first.obs.x + 1) < 1e-6);
  service.handle({ gen: 1, table: { kind: 'T', factor: mine.dt / 2 } });
  assert.deepEqual([out[3].message.table.width, out[3].message.table.height], [17, 16]);
  // And a worker's own engine again, when it is asked for one.
  service.handle({ epoch: 3, make: { scene: 'harmonic', n: 32 } });
  assert.ok(out[4].message.W instanceof Float32Array && out[4].message.k === 0);
});
