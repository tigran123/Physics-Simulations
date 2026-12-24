// Paths the tests share.  Not a test file itself: a test file that another imports would
// have its tests run again in the importer.

/** A path with acceleration along and across the velocity; greatest speed 0.81. */
export function lissajous(t, s) {
  s[0] = 0.55 * Math.sin(t);            s[1] = 0.30 * Math.sin(2 * t + 0.3);
  s[2] = 0.55 * Math.cos(t);            s[3] = 0.60 * Math.cos(2 * t + 0.3);
  s[4] = -0.55 * Math.sin(t);           s[5] = -1.20 * Math.sin(2 * t + 0.3);
  return s;
}

/** Uniform motion through the origin at t = 0. */
export const uniform = (vx, vy) => (t, s) => {
  s[0] = vx * t; s[1] = vy * t; s[2] = vx; s[3] = vy; s[4] = 0; s[5] = 0;
  return s;
};

// Whether stored velocities and accelerations belong to the stored path, by Simpson's
// rule over two steps:  x₂ − x₀ = (h/3)(v₀ + 4v₁ + v₂), and the same for v from a.
// Returns the greatest misfit of each.
export function misfit(hist) {
  const b = hist.buf, h = hist.h;
  let worstV = 0, worstA = 0;
  for (let j = 1; j < hist.n - 1; j++) {
    const o0 = hist.slotOf(j - 1) * 6, o1 = hist.slotOf(j) * 6, o2 = hist.slotOf(j + 1) * 6;
    for (let c = 0; c < 2; c++) {
      worstV = Math.max(worstV, Math.abs(b[o2 + c] - b[o0 + c] - (h / 3) * (b[o0 + 2 + c] + 4 * b[o1 + 2 + c] + b[o2 + 2 + c])));
      worstA = Math.max(worstA, Math.abs(b[o2 + 2 + c] - b[o0 + 2 + c] - (h / 3) * (b[o0 + 4 + c] + 4 * b[o1 + 4 + c] + b[o2 + 4 + c])));
    }
  }
  return [worstV / (2 * h), worstA / (2 * h)];
}
