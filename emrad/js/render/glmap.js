// The coloured map of the field under the lines: a WebGL2 program run for every pixel.
// What the programs compute is in shaders.js.  A browser without WebGL2 gets no map and
// everything else.
//
// There are two programs.  The exact one is cheap and is drawn at the screen's own
// resolution.  The history integral, used while the charge is or lately was faster than
// light in the medium, costs many times more for each pixel and gives a field that is
// smooth over a few pixels anyway, so it is drawn on a coarser grid and stretched; how
// coarse is settled by how long the frames take.

import { VERTEX, EXACT, INTEGRAL } from './shaders.js';
import { fieldLW, fieldIntegral, EVX, EVY, ERX, ERY, BV, BR } from '../physics/field.js';
import { PALETTE } from './palette.js';

export const MAP_MODES = ['off', 'rad', 'e', 'b', 's'];
const ROW = 1024;
const COMMON = ['uHist', 'uN', 'uH', 'uCm', 'uSign', 'uCentre', 'uUnit', 'uMode', 'uGain', 'uRaw', 'uBack', 'uLight'];

export class FieldMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.data = null;
    this.ok = false;
    this.coarse = 2;             // screen pixels to one of the integral's, each way
    this.slow = 0; this.calm = 0; this.patience = 600;
    this.usedIntegral = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; });
    canvas.addEventListener('webglcontextrestored', () => this.init());
    this.init();
  }

  init() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    this.gl = gl;
    this.ok = false;
    if (!gl) return;
    const compile = (type, source) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const build = (fragment, extra) => {
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      const u = {};
      for (const name of [...COMMON, ...extra]) u[name] = gl.getUniformLocation(prog, name);
      return { prog, u };
    };
    try {
      this.exact = build(EXACT, ['uFirst']);
      this.integral = build(INTEGRAL, ['uSigma', 'uTaper']);
    } catch (err) {
      console.warn('The field map is off: its shader did not compile.', err);
      return;
    }
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.rows = 0;
    this.ok = true;
  }

  /** The buffer's size for the view: one pixel per CSS pixel, or per `coarse` of them. */
  fit(view, coarse) {
    const w = Math.max(1, Math.round(view.w / coarse)), h = Math.max(1, Math.round(view.h / coarse));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  /** The history into the texture, positions relative to the camera's point. */
  upload(sim) {
    const { hist, view } = sim, gl = this.gl;
    const rows = Math.ceil(hist.cap / ROW);
    if (rows !== 4) throw new Error('the shader expects a history of 4096 samples');
    if (rows !== this.rows) {
      this.rows = rows;
      this.data = new Float32Array(ROW * rows * 2 * 4);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ROW, rows * 2, 0, gl.RGBA, gl.FLOAT, null);
    }
    const d = this.data, b = hist.buf, second = ROW * rows * 4;
    for (let j = 0; j < hist.n; j++) {
      const o = hist.slotOf(j) * 6, k = j * 4;
      d[k] = b[o] - view.cx; d[k + 1] = b[o + 1] - view.cy; d[k + 2] = b[o + 2]; d[k + 3] = b[o + 3];
      d[second + k] = b[o + 4]; d[second + k + 1] = b[o + 5];
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, rows * 2, gl.RGBA, gl.FLOAT, d);
  }

  /** Readies the program that fits the state of things; returns where the buffer's pixels are. */
  uniforms(sim, width, height, raw) {
    const { hist, view } = sim, gl = this.gl;
    const { prog, u } = sim.exact ? this.exact : this.integral;
    const s = width / view.w;                         // buffer pixels per CSS pixel
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(u.uHist, 0);
    gl.uniform1i(u.uN, hist.n);
    gl.uniform1f(u.uH, hist.h);
    gl.uniform1f(u.uCm, sim.cm);
    gl.uniform1f(u.uSign, sim.sign);
    // gl_FragCoord counts up from the bottom; the screen, down from the top.
    const centre = [(view.w / 2 + view.offX) * s, (view.h / 2 - view.offY) * (height / view.h)];
    const unit = 1 / (view.scale * s);
    gl.uniform2f(u.uCentre, centre[0], centre[1]);
    gl.uniform1f(u.uUnit, unit);
    gl.uniform1i(u.uMode, Math.max(1, MAP_MODES.indexOf(sim.show.map)));
    gl.uniform1f(u.uGain, Math.pow(10, sim.show.gain));
    gl.uniform1i(u.uRaw, raw ? 1 : 0);
    const colours = PALETTE[sim.theme];
    gl.uniform3f(u.uBack, colours.back[0], colours.back[1], colours.back[2]);
    gl.uniform1f(u.uLight, colours.light);
    if (sim.exact) gl.uniform1i(u.uFirst, sim.from);
    else { gl.uniform1f(u.uSigma, sim.sigma); gl.uniform1i(u.uTaper, sim.taper); }
    return { centre, unit };
  }

  draw(sim) {
    const on = this.ok && sim.show.map !== 'off' && sim.hist.n >= 2;
    this.canvas.style.visibility = on ? 'visible' : 'hidden';
    this.usedIntegral = on && !sim.exact;
    if (!on) return;
    const gl = this.gl;
    this.fit(sim.view, sim.exact ? 1 : this.coarse);
    this.upload(sim);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.uniforms(sim, this.canvas.width, this.canvas.height, false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Told how long the last frame took, in milliseconds: makes the integral's grid coarser
   * when frames are slow.  A screen that shows sixty frames a second cannot tell whether
   * there is time to spare, only whether there is too little; so after a long calm the
   * finer grid is simply tried again, and each time it proves too much, the calm asked
   * for before the next try is doubled.
   */
  tune(ms) {
    if (!this.usedIntegral) { this.slow = this.calm = 0; return; }
    // A frame three times too long counts for more than one a little too long.
    if (ms > 26) { this.slow += ms > 80 ? 5 : ms > 45 ? 2 : 1; this.calm = 0; } else { this.calm++; if (ms < 20) this.slow = 0; }
    if (this.slow > 20 && this.coarse < 8) {
      this.coarse++;
      this.slow = 0;
      this.patience = Math.min(this.patience * 2, 100000);
    } else if (this.calm > this.patience && this.coarse > 2) {
      this.coarse--;
      this.calm = 0;
    }
  }

  /**
   * Renders the field's numbers into a small floating-point picture and compares each
   * with what physics/field.js gives for the same point.  Returns the greatest
   * difference, as a fraction of the field's size there.
   */
  selftest(sim, width = 64, height = 40) {
    if (!this.ok) return { skipped: 'no WebGL 2' };
    const gl = this.gl;
    if (!gl.getExtension('EXT_color_buffer_float')) return { skipped: 'no floating-point framebuffer' };
    const { hist, view } = sim;
    this.upload(sim);
    const target = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, width, height);
    const { centre, unit } = this.uniforms(sim, width, height, true);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Float32Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(target);

    const out = new Float64Array(9), e = new Float64Array(3), t = hist.tLast;
    const o = hist.slotOf(hist.n - 1) * 6;
    const qx = hist.buf[o], qy = hist.buf[o + 1];
    let worst = 0, worstAt = null, points = 0, largest = 0;
    const ref = [];
    for (let iy = 0; iy < height; iy++) {
      for (let ix = 0; ix < width; ix++) {
        // the pixel's centre, placed as the shader places it
        const x = view.cx + (ix + 0.5 - centre[0]) * unit;
        const y = view.cy + (iy + 0.5 - centre[1]) * unit;
        if (Math.hypot(x - qx, y - qy) < 0.3) continue;       // too near the charge to compare
        let ex, ey, bz, br;
        if (sim.exact) {
          fieldLW(hist, sim.cm, x, y, t, out, sim.from);
          ex = out[EVX] + out[ERX]; ey = out[EVY] + out[ERY]; bz = out[BV] + out[BR]; br = out[BR];
        } else {
          fieldIntegral(hist, sim.cm, x, y, t, sim.sigma, e, sim.taper);
          ex = e[0]; ey = e[1]; bz = br = e[2];
        }
        ref.push([(iy * width + ix) * 4, x, y, sim.sign * ex, sim.sign * ey, sim.sign * bz, sim.sign * br]);
        largest = Math.max(largest, Math.hypot(ex, ey));
      }
    }
    // The misfit is reckoned against the field at the point, or, where the field all but
    // vanishes (outside a Cherenkov cone it is nothing at all), against a thousandth of
    // the largest field in the picture.
    for (const [k, x, y, ex, ey, bz, br] of ref) {
      const scale = Math.max(Math.hypot(ex, ey) + Math.abs(bz), 1e-3 * largest);
      const err = Math.max(Math.hypot(px[k] - ex, px[k + 1] - ey), Math.abs(px[k + 2] - bz), Math.abs(px[k + 3] - br)) / scale;
      points++;
      if (!(err <= worst)) { worst = err; worstAt = [x, y]; }
    }
    return { worst, worstAt, points, exact: sim.exact };
  }
}
