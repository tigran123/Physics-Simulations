// A window onto the plane: where the camera is, and how many pixels a unit of length is.
// World y points up, screen y down.
//
// A view is a pane of the browser's window: all of it, or one of two when the pond is
// shown beside the field.  Its screen coordinates are its own, from its own top left
// corner; (x0, y0) is where that corner is in the window.

export class View {
  constructor() {
    this.x0 = 0; this.y0 = 0;      // the pane's corner in the window, CSS pixels
    this.w = 1; this.h = 1;        // its size
    this.dpr = 1;
    // What the panels leave of it uncovered, and where things that must be seen may go.
    this.free = { left: 0, right: 1, top: 0, bottom: 1 };
    this.barX = 18; this.head = 0;
    this.cx = 0; this.cy = 0;      // the world point the camera looks at
    this.offX = 0; this.offY = 0;  // where on the screen that point is, from the centre, in pixels
    this.scale = 60;               // CSS pixels per unit of length
  }

  /**
   * Puts the pane in its place.  `scale` is given by whoever lays the window out: a
   * screen of any shape shows about the same area of the plane, the geometric mean of
   * its sides being 15 units (a 1280×800 window is 19 by 12, a phone held upright about
   * 10 by 22), and two panes share that area between them.
   */
  place(x0, y0, w, h, dpr, scale) {
    this.x0 = x0; this.y0 = y0; this.w = w; this.h = h; this.dpr = dpr;
    this.scale = scale;
  }

  /** Whether a point of the window is in this pane. */
  holds(px, py) { return px >= this.x0 && px < this.x0 + this.w && py >= this.y0 && py < this.y0 + this.h; }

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
