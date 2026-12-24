// The coloured map of the field under the lines: one WebGL2 program run for every pixel.
// What it computes is in shaders.js.  A browser without WebGL2 gets no map and everything
// else.

import { VERTEX, FRAGMENT } from './shaders.js';
import { fieldLW, EVX, EVY, ERX, ERY, BV, BR } from '../physics/field.js';

export const MAP_MODES = ['off', 'rad', 'e', 'b', 's'];
const ROW = 1024;

export class FieldMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.data = null;
    this.ok = false;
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
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      this.prog = prog;
    } catch (err) {
      console.warn('The field map is off: its shader did not compile.', err);
      return;
    }
    this.u = {};
    for (const name of ['uHist', 'uN', 'uH', 'uCm', 'uSign', 'uCentre', 'uUnit', 'uMode', 'uGain', 'uRaw']) {
      this.u[name] = gl.getUniformLocation(this.prog, name);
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

  /** One buffer pixel per CSS pixel: the field is smooth, and finer would only cost. */
  resize(view) {
    this.canvas.width = Math.round(view.w);
    this.canvas.height = Math.round(view.h);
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

  uniforms(sim, width, height, raw) {
    const { hist, view } = sim, gl = this.gl, u = this.u;
    const s = width / view.w;                         // buffer pixels per CSS pixel
    gl.useProgram(this.prog);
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
    return { centre, unit };
  }

  draw(sim) {
    const on = this.ok && sim.show.map !== 'off' && sim.hist.n >= 2 && sim.lines.valid;
    this.canvas.style.visibility = on ? 'visible' : 'hidden';
    if (!on) return;
    const gl = this.gl;
    this.upload(sim);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.uniforms(sim, this.canvas.width, this.canvas.height, false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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

    const out = new Float64Array(9), t = hist.tLast;
    const o = hist.slotOf(hist.n - 1) * 6;
    const qx = hist.buf[o], qy = hist.buf[o + 1];
    let worst = 0, worstAt = null, points = 0;
    for (let iy = 0; iy < height; iy++) {
      for (let ix = 0; ix < width; ix++) {
        // the pixel's centre, placed as the shader places it
        const x = view.cx + (ix + 0.5 - centre[0]) * unit;
        const y = view.cy + (iy + 0.5 - centre[1]) * unit;
        if (Math.hypot(x - qx, y - qy) < 0.3) continue;       // too near the charge to compare
        fieldLW(hist, sim.cm, x, y, t, out);
        const ex = sim.sign * (out[EVX] + out[ERX]), ey = sim.sign * (out[EVY] + out[ERY]);
        const bz = sim.sign * (out[BV] + out[BR]), br = sim.sign * out[BR];
        const k = (iy * width + ix) * 4;
        const scale = Math.hypot(ex, ey) + Math.abs(bz);
        const err = Math.max(Math.hypot(px[k] - ex, px[k + 1] - ey), Math.abs(px[k + 2] - bz), Math.abs(px[k + 3] - br)) / scale;
        points++;
        if (!(err <= worst)) { worst = err; worstAt = [x, y]; }
      }
    }
    return { worst, worstAt, points };
  }
}
