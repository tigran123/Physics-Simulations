// How coarse a picture must be drawn for the frames to keep up: a level, from 0 (as fine
// as may be) to some coarsest, that goes up when frames are slow and down again when
// there is time to spare.
//
// All a page knows is how long each frame took.  That is not how long the card took to
// draw this picture, and the difference matters.  Frames are long on a screen that shows
// thirty a second, in a window the browser has throttled because it is covered, on a
// page with other things to draw; and then drawing this picture coarser shortens nothing.
// The first rule here did not know that: it made the picture coarser for as long as
// frames were long, and on a fast card, in a tall window on a screen turned upright, it
// went to the coarsest it had and stayed there.
//
// So every change is a trial.  The picture is made one level coarser and the next few
// frames are timed.  If they are no shorter, by a fifth at least, it was not this picture
// that kept them long: the level goes back, and nothing of the kind is tried again for a
// while, a longer while each time it proves vain.  If they are shorter, the level is kept.
// The other way, after a run of quick frames the picture is made one level finer; if the
// frames then turn slow it goes back, and the run asked for before the next try doubles.
// (A screen that shows sixty frames a second cannot tell whether there is time to spare,
// only whether there is too little: a finer picture has simply to be tried.)

const SLOW = 26, QUICK = 20;      // milliseconds: a frame longer than SLOW is late for a screen of sixty a second, one under QUICK is not
const GROSS = 250;                // and one this long is no frame at all
const VAIN = 20000;               // milliseconds without another try, after a coarsening that shortened nothing; doubled each time
const RUN = 60;                   // quick frames in a row before a finer picture is tried; doubled each time that fails,
const LONGEST = 1800;             // up to this many: half a minute, on a screen of sixty a second

export class Pace {
  /** `levels`: how many there are, the finest being 0. */
  constructor(levels) {
    this.top = levels - 1;
    this.level = 0;
    this.rest();
    this.patience = RUN;
    this.barFor = VAIN;
    this.bar = 0;                 // milliseconds still to go without a coarser try
  }

  /** Forgets the frames it has been told of (the picture was not being drawn): the level stays. */
  rest() {
    this.slow = 0; this.calm = 0; this.gross = 0;
    this.mean = 0;                // of the latest frames' times, the newest counting most
    this.trial = null;
  }

  /** Told how long the last frame took, in milliseconds.  True if the level has changed. */
  frame(ms) {
    this.mean = this.mean ? this.mean + 0.2 * (ms - this.mean) : ms;
    if (this.bar > 0) this.bar -= ms;
    const t = this.trial;
    if (t) {
      t.sum += ms; t.n++;
      if (t.n < t.frames) return false;
      const now = t.sum / t.n;
      this.rest();
      if (t.coarser) {
        if (now > 0.8 * t.before) {             // no shorter: it was not this picture
          this.level--;
          this.bar = this.barFor;
          this.barFor = Math.min(2 * this.barFor, 3600e3);
          return true;
        }
        this.barFor = VAIN;
        return false;
      }
      if (now > 24) {                           // finer, and slow again: back, and wait longer
        this.level++;
        this.patience = Math.min(2 * this.patience, LONGEST);
        return true;
      }
      this.patience = RUN;
      return false;
    }
    this.gross = ms > GROSS ? this.gross + 1 : 0;
    // A frame three times too long counts for more than one a little too long.
    if (ms > SLOW) { this.slow += ms > 80 ? 5 : ms > 45 ? 2 : 1; this.calm = 0; } else { this.calm++; if (ms < QUICK) this.slow = 0; }
    // Two frames running that are no frames at all: no waiting to be sure.  (Two, because
    // one is what a tab that slept wakes up with.)
    if (this.gross >= 2) this.slow = 21;
    if (this.slow > 20 && this.level < this.top && this.bar <= 0) {
      this.trial = { coarser: true, before: this.mean, sum: 0, n: 0, frames: 10 };
      this.level++;
      this.slow = 0; this.gross = 0;
      return true;
    }
    if (this.calm > this.patience && this.level > 0) {
      this.trial = { coarser: false, sum: 0, n: 0, frames: 20 };
      this.level--;
      this.calm = 0;
      return true;
    }
    return false;
  }
}
