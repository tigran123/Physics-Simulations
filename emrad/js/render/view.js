// The window onto the plane: where the camera is, and how many pixels a unit of length is.
// World y points up, screen y down.

export class View {
  constructor() {
    this.w = 1; this.h = 1;        // CSS pixels
    this.dpr = 1;
    this.cx = 0; this.cy = 0;      // the world point the camera looks at
    this.offX = 0; this.offY = 0;  // where on the screen that point is, from the centre, in pixels
    this.scale = 60;               // CSS pixels per unit of length
  }

  /**
   * A screen of any shape shows about the same area of the plane: the geometric mean of
   * its sides is 15 units, so a 1280×800 window is 19 by 12 and a phone held upright
   * about 10 by 22.
   */
  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.scale = Math.sqrt(w * h) / 15;
  }

  sx(x) { return this.w / 2 + this.offX + (x - this.cx) * this.scale; }
  sy(y) { return this.h / 2 + this.offY - (y - this.cy) * this.scale; }
  wx(sx) { return this.cx + (sx - this.w / 2 - this.offX) / this.scale; }
  wy(sy) { return this.cy - (sy - this.h / 2 - this.offY) / this.scale; }

  /** The world coordinates of the screen's edges. */
  get left() { return this.wx(0); }
  get right() { return this.wx(this.w); }
  get top() { return this.wy(0); }
  get bottom() { return this.wy(this.h); }
  /** The screen's diagonal, in units of length. */
  get diag() { return Math.hypot(this.w, this.h) / this.scale; }
}
