// A fast Fourier transform for the pond (water.js): lengths that are powers of two, in
// place, on a pair of arrays holding the real and the imaginary parts.
//
//     forward:   X_k = Σ_j x_j e^(−2πi jk/n)
//     inverse:   x_j = (1/n) Σ_k X_k e^(+2πi jk/n)
//
// so that a transform and its inverse give back what they were given.

export class FFT {
  constructor(n) {
    if (n < 2 || (n & (n - 1))) throw new Error(`a transform's length must be a power of two, not ${n}`);
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    // Where each element goes before the butterflies: its index with the bits reversed.
    this.rev = new Uint32Array(n);
    for (let i = 0, bits = Math.log2(n); i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  /** Transforms the n numbers re + i·im in place. */
  run(re, im, inverse = false) {
    const { n, cos, sin, rev } = this, sign = inverse ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, stride = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const c = cos[k * stride], s = sign * sin[k * stride];
          const a = start + k, b = a + half;
          const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}

/** The same for a grid of nx by ny numbers, stored row after row: element (i, j) at j·nx + i. */
export class FFT2 {
  constructor(nx, ny) {
    this.nx = nx; this.ny = ny;
    this.fx = new FFT(nx);
    this.fy = nx === ny ? this.fx : new FFT(ny);
    // A row or a column is copied out, transformed where it lies together in memory,
    // and copied back: a column in place would touch a new line of the cache at every element.
    this.ar = new Float64Array(Math.max(nx, ny));
    this.ai = new Float64Array(Math.max(nx, ny));
  }

  run(re, im, inverse = false) {
    const { nx, ny, fx, fy } = this;
    const rowR = this.ar.subarray(0, nx), rowI = this.ai.subarray(0, nx);
    for (let j = 0; j < ny; j++) {
      const o = j * nx;
      for (let i = 0; i < nx; i++) { rowR[i] = re[o + i]; rowI[i] = im[o + i]; }
      fx.run(rowR, rowI, inverse);
      for (let i = 0; i < nx; i++) { re[o + i] = rowR[i]; im[o + i] = rowI[i]; }
    }
    const colR = this.ar.subarray(0, ny), colI = this.ai.subarray(0, ny);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) { colR[j] = re[j * nx + i]; colI[j] = im[j * nx + i]; }
      fy.run(colR, colI, inverse);
      for (let j = 0; j < ny; j++) { re[j * nx + i] = colR[j]; im[j * nx + i] = colI[j]; }
    }
  }
}
