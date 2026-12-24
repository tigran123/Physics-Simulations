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
