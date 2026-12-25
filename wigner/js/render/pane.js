// A pane: one mechanics' picture of the plane, with the density in x above it and the
// density in p at its side.  This is its geometry only: where its parts are on the
// screen, and how a point of the plane becomes a point of the screen.  Unlike a map, the
// plane has no shape of its own (a Bohr radius is not so many ħ/a₀), so the box is
// stretched to the room there is, each way by itself.

export class Pane {
  constructor(id) {
    this.id = id;
    this.narrow = false;
    this.rect = { x: 0, y: 0, w: 1, h: 1 };     // all of it, in CSS pixels of the window
    this.plot = { x: 0, y: 0, w: 1, h: 1 };     // the plane
    this.above = { x: 0, y: 0, w: 1, h: 1 };    // the density in x, and the well
    this.beside = { x: 0, y: 0, w: 1, h: 1 };   // the density in p
    this.box = { x: [-1, 1], p: [-1, 1] };
  }

  /**
   * Lays the pane out in the rectangle given.  `bare`: the plane alone, no densities and
   * no numbers on the axes.  `named`: room for the pane's name above.
   */
  place(x, y, w, h, { bare = false, named = true } = {}) {
    this.rect = { x, y, w, h };
    const small = Math.min(w, h) < 420;
    // A pane too narrow for everything (two of them on a phone) gives up the density in p,
    // and the name of the p axis goes inside the plane.
    this.narrow = !bare && w < 280;
    const strip = bare ? 0 : small ? 40 : Math.round(Math.min(84, 0.13 * Math.min(w, h)));
    const side = this.narrow ? 0 : strip, gap = bare ? 0 : 6;
    const left = bare ? 0 : this.narrow ? 28 : small ? 38 : 50, bottom = bare ? 0 : small ? 30 : 38;
    const top = bare ? 0 : (named ? 22 : 6), right = bare ? 0 : this.narrow ? 4 : 8;
    let pw = w - left - right - side - (side ? gap : 0), ph = h - top - bottom - strip - gap;
    // Neither a ribbon nor a chimney: no more than twice as wide as high, nor one and a half as high as wide.
    const px = left + Math.max(0, (pw - 2 * ph) / 2), py = top + strip + gap + Math.max(0, (ph - 1.5 * pw) / 2);
    pw = Math.max(40, Math.min(pw, 2 * ph)); ph = Math.max(40, Math.min(ph, 1.5 * pw));
    this.plot = { x: Math.round(x + px), y: Math.round(y + py), w: Math.round(pw), h: Math.round(ph) };
    this.above = { x: this.plot.x, y: this.plot.y - gap - strip, w: this.plot.w, h: strip };
    this.beside = { x: this.plot.x + this.plot.w + gap, y: this.plot.y, w: side, h: this.plot.h };
  }

  /** From the plane to the window, and back. */
  sx(x) { const { x: [a, b] } = this.box; return this.plot.x + ((x - a) / (b - a)) * this.plot.w; }
  sy(p) { const { p: [a, b] } = this.box; return this.plot.y + this.plot.h - ((p - a) / (b - a)) * this.plot.h; }
  wx(sx) { const { x: [a, b] } = this.box; return a + ((sx - this.plot.x) / this.plot.w) * (b - a); }
  wp(sy) { const { p: [a, b] } = this.box; return a + ((this.plot.y + this.plot.h - sy) / this.plot.h) * (b - a); }

  /** Whether a point of the window is on the plane of this pane. */
  holds(sx, sy) {
    const r = this.plot;
    return sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h;
  }
}

/**
 * Round numbers to mark an axis from a to b with, about `count` of them: steps of 1, 2
 * or 5 times a power of ten.
 */
export function ticks(a, b, count = 6) {
  const span = b - a;
  if (!(span > 0)) return [];
  const raw = span / count, pow = 10 ** Math.floor(Math.log10(raw)), lead = raw / pow;
  const step = (lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10) * pow;
  const out = [];
  for (let k = Math.ceil(a / step - 1e-9); k * step <= b + 1e-9 * span; k++) out.push(Math.abs(k * step) < 1e-12 * span ? 0 : k * step);
  return out;
}
