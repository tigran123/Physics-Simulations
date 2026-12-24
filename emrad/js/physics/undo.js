// Going back a step.
//
// A motion is worked out forward, a sample at a time, and each sample pushed into a
// history that is full overwrites the oldest.  To go back, then, three things must have
// been kept: the sample each push overwrote; what the field lines hold for that slot
// (lines.js); and what the motions themselves carry from step to step, which is kept
// not for every sample but every `every` samples.  With those, the histories, the lines
// and the motions can be put back exactly as they were at any of those kept moments, to
// the last figure; and stepping forward from there gives again exactly what there was.
//
// A step back is `every` samples back from wherever the clock stands, which need not be
// one of the kept moments.  So it goes back to the last kept moment not after the one
// wanted, and forward again from there to the one wanted: the same way as before, the
// motions being what they were.  One step forward and one step back are then where one
// began, from any moment.
//
// It goes back as far as `depth` samples, and never past a moment at which a motion
// emptied its history and began itself again (the atom, when its electron has fallen in):
// there the past of before is gone.
//
// tests/undo.test.js holds it to "exactly".

const EACH = 11;      // numbers kept for one charge for one sample: the sample's six, and the lines' five

export class Undo {
  constructor(depth = 2048, every = 8) {
    this.depth = depth;
    this.every = every;
    this.clear(1);
  }

  /** Nothing to go back to: a scene of `charges` charges begins here. */
  clear(charges = this.charges) {
    this.charges = charges;
    if (!this.log || this.log.length !== this.depth * charges * EACH) this.log = new Float64Array(this.depth * charges * EACH);
    this.count = 0;                // samples taken since
    this.floor = 0;                // the earliest of them that can be gone back to
    this.snaps = [];               // the motions' own state at whole steps: { count, state }
    this.epochs = null;
  }

  /** Call before the scene takes a sample: keeps what that will overwrite. */
  before(charges, scene) {
    const { snaps } = this;
    if (this.count % this.every === 0 && !(snaps.length && snaps[snaps.length - 1].count === this.count)) {
      snaps.push({ count: this.count, state: scene.save() });
      if (snaps.length > this.depth / this.every + 1) snaps.shift();
    }
    const base = (this.count % this.depth) * this.charges * EACH;
    this.epochs = charges.map(({ hist }) => hist.epoch);
    charges.forEach(({ hist, lines }, i) => {
      const at = base + i * EACH, o = hist.head * 6;
      for (let k = 0; k < 6; k++) this.log[at + k] = hist.buf[o + k];
      lines.take(hist.head, this.log, at + 6);
    });
  }

  /** Call after it, and after the lines have been carried on. */
  after(charges) {
    this.count++;
    // A history emptied and filled again by that sample: no way back past here.
    if (charges.some(({ hist }, i) => hist.epoch !== this.epochs[i])) { this.floor = this.count; this.snaps = []; }
    else this.floor = Math.max(this.floor, this.count - this.depth);
    // a kept moment that the samples kept no longer reach back to is of no use
    while (this.snaps.length && this.snaps[0].count < this.floor) this.snaps.shift();
  }

  /** The count of samples one step back would return to, or −1 if nothing is kept to go back to. */
  get target() {
    if (!this.snaps.length) return -1;
    const to = Math.max(this.count - this.every, this.snaps[0].count);
    return to < this.count ? to : -1;
  }

  /**
   * One step back: `every` samples, or as many as are kept if that is fewer.  The
   * histories, the lines and the scene's motions are as they were then.  `forward(n, undone)`
   * is asked to take n samples forward again, the clock having first been put back by
   * `undone` samples, when the moment wanted is not one of those kept; it must step as
   * the scene was stepped, with before() and after() about each sample.  Returns how
   * many samples back the clock now is, 0 if there was nothing to go back to.
   */
  back(charges, scene, forward) {
    const to = this.target;
    if (to < 0) return 0;
    const was = this.count;
    let k = this.snaps.length - 1;
    while (this.snaps[k].count > to) k--;
    const from = this.snaps[k].count;
    while (this.count > from) {
      this.count--;
      const base = (this.count % this.depth) * this.charges * EACH;
      charges.forEach(({ hist, lines }, i) => {
        const at = base + i * EACH;
        hist.unpush(this.log, at);
        lines.retake(hist.head, this.log, at + 6);
      });
    }
    this.snaps.length = k + 1;
    scene.load(this.snaps[k].state);
    if (to > from) forward(to - from, was - from);
    return was - to;
  }
}
