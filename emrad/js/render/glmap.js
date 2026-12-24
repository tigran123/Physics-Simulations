// The coloured map of the field under the lines: a WebGL2 program run for every pixel.
// What the programs compute is in shaders.js.  A browser without WebGL2 gets no map and
// everything else.
//
// There are two programs.  The exact one is cheap and is drawn at the screen's own
// resolution; it also draws the field lines of charges on one axis (physics/flux.js),
// and then at the resolution of the screen's own pixels, for a line shows a coarser one.
// Cheap for one charge on any machine; for several, on a machine with no graphics card,
// it is not, and then it too is drawn coarser, by the same rule as the integral.  The history integral, used while the charge is or lately was faster than
// light in the medium, costs many times more for each pixel and gives a field that is
// smooth over a few pixels anyway, so it is drawn on a coarser grid and stretched; how
// coarse is settled by how long the frames take.

import { VERTEX, EXACT, INTEGRAL } from './shaders.js';
import { fieldSum, fieldIntegralSum } from '../physics/field.js';
import { flux, fluxStep } from '../physics/flux.js';
import { MAX_CHARGES } from '../physics/presets.js';
import { PALETTE, rgba } from './palette.js';

export const MAP_MODES = ['off', 'rad', 'e', 'b', 's'];
const ROW = 1024, BLOCK = 8;          // texels across, and rows to a charge: four of places and speeds, four of accelerations
const BEYOND = 0.2;                   // how much of the screen's size the grid that field lines are followed through reaches beyond each edge
const COMMON = ['uHist', 'uN', 'uH', 'uCm', 'uCount', 'uSigns', 'uCentre', 'uUnit', 'uMode', 'uGain', 'uRaw', 'uBack', 'uLight'];

export class FieldMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.data = null;
    this.ok = false;
    this.coarse = 2;             // screen pixels to one of the integral's, each way
    this.rough = 0;              // how many steps coarser than it might be the exact map of several charges is
    this.slow = 0; this.calm = 0; this.gross = 0; this.patience = 600;
    this.usedIntegral = false; this.usedMany = false;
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
      this.exact = build(EXACT, ['uFirst', 'uAxis', 'uStep', 'uLine', 'uWidth']);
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
    this.data = new Float32Array(ROW * BLOCK * MAX_CHARGES * 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ROW, BLOCK * MAX_CHARGES, 0, gl.RGBA, gl.FLOAT, null);
    this.signs = new Float32Array(MAX_CHARGES);
    this.sent = '';                                        // what the texture holds: see upload()
    // A picture of numbers can be drawn only where the card can draw into floating point.
    this.floats = !!gl.getExtension('EXT_color_buffer_float');
    this.field = null;                                     // the grid of grid(): its texture, framebuffer and numbers
    this.ok = true;
  }

  /** The buffer's size for the view: one pixel per CSS pixel, or per `coarse` of them. */
  fit(view, coarse) {
    const w = Math.max(1, Math.round(view.w / coarse)), h = Math.max(1, Math.round(view.h / coarse));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  /**
   * The charges' histories into the texture, positions relative to the camera's point.
   * Asked for by everything that draws with them; done once for one state of things.
   */
  upload(sim) {
    const { charges, view } = sim, gl = this.gl, d = this.data;
    if (Math.ceil(sim.hist.cap / ROW) * 2 !== BLOCK) throw new Error('the shader expects histories of 4096 samples');
    const now = `${view.cx},${view.cy},${charges.map((c) => `${c.hist.epoch}:${c.hist.first}:${c.hist.n}`)}`;
    if (now === this.sent) return;
    this.sent = now;
    charges.forEach(({ hist }, c) => {
      const b = hist.buf, first = c * ROW * BLOCK * 4, second = first + ROW * (BLOCK / 2) * 4;
      for (let j = 0; j < hist.n; j++) {
        const o = hist.slotOf(j) * 6, k = j * 4;
        d[first + k] = b[o] - view.cx; d[first + k + 1] = b[o + 1] - view.cy; d[first + k + 2] = b[o + 2]; d[first + k + 3] = b[o + 3];
        d[second + k] = b[o + 4]; d[second + k + 1] = b[o + 5];
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, BLOCK * charges.length, gl.RGBA, gl.FLOAT, d, 0);
  }

  /**
   * Screen pixels to one of the buffer's, each way, for the exact map: one, or less
   * where this map draws lines and the screen has finer pixels than CSS counts; and for
   * several charges, as many steps up from there as slow frames have asked for.
   */
  grain(sim) {
    const fine = this.lines(sim) ? 1 / Math.min(sim.view.dpr, 2) : 1;
    if (sim.charges.length === 1) return fine;
    const ladder = [fine, 1, 1.5, 2, 3, 4].filter((g, i) => i === 0 || g > fine);
    this.rough = Math.min(this.rough, ladder.length - 1);
    return ladder[this.rough];
  }

  /** Whether the lines are this map's to draw: charges on one axis, lines wanted, the exact field in use. */
  lines(sim) { return this.ok && sim.lineMode === 'flux' && sim.show.lines && sim.exact; }

  /**
   * Readies the program that fits the state of things; returns where the buffer's pixels
   * are.  `raw`: 0 for the picture, 1 or 2 for the numbers themselves (see the shader).
   */
  uniforms(sim, width, height, raw = 0, where = null) {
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
    gl.uniform1i(u.uCount, sim.charges.length);
    sim.charges.forEach((c, i) => { this.signs[i] = c.sign; });
    gl.uniform1fv(u.uSigns, this.signs);
    // gl_FragCoord counts up from the bottom; the screen, down from the top.
    // `where`, if given, puts the buffer's pixels somewhere else than over the screen.
    const centre = where ? where.centre : [(view.w / 2 + view.offX) * s, (view.h / 2 - view.offY) * (height / view.h)];
    const unit = where ? where.unit : 1 / (view.scale * s);
    gl.uniform2f(u.uCentre, centre[0], centre[1]);
    gl.uniform1f(u.uUnit, unit);
    const mode = MAP_MODES.indexOf(sim.show.map);          // 0, "off": the bare page, under lines
    gl.uniform1i(u.uMode, mode);
    gl.uniform1f(u.uGain, Math.pow(10, sim.show.gain));
    gl.uniform1i(u.uRaw, raw);
    const colours = PALETTE[sim.theme];
    gl.uniform3f(u.uBack, colours.back[0], colours.back[1], colours.back[2]);
    gl.uniform1f(u.uLight, colours.light);
    if (sim.exact) {
      gl.uniform1i(u.uFirst, sim.from);
      const axis = sim.motion.axis || [0, 0, 1, 0];
      gl.uniform4f(u.uAxis, axis[0] - view.cx, axis[1] - view.cy, axis[2], axis[3]);
      gl.uniform1f(u.uStep, !raw && this.lines(sim) ? fluxStep(sim.linesEach) : 0);
      const line = rgba(mode ? colours.lineOnMap : colours.line);
      gl.uniform4f(u.uLine, line[0], line[1], line[2], line[3]);
      // Lines 1.3 CSS pixels wide, as the canvas draws them; on a coarsened map no thinner than its own pixels show.
      gl.uniform1f(u.uWidth, Math.max(0.65 * s, 0.55));
    } else { gl.uniform1f(u.uSigma, sim.sigma); gl.uniform1i(u.uTaper, sim.taper); }
    return { centre, unit };
  }

  /**
   * The summed field on a grid, read back from the card: over the screen and a little
   * beyond each edge, a point every `cell` CSS pixels.  It is what field lines are followed
   * through where there is no formula for them (physics/tracer.js): asking the exact field
   * for each step of each line costs a frame's time several times over, and looking into
   * this costs next to nothing.  Null where the card cannot draw numbers, or the exact
   * field is not in use.
   *
   * { data, nx, ny, x0, y0, dx }: the field at (x0 + i·dx, y0 + j·dx) is in
   * data[4(j·nx + i)] and the next.  The numbers are the card's own and are overwritten
   * by the next call.
   */
  grid(sim, cell = 5) {
    if (!this.ok || !this.floats || !sim.exact || sim.hist.n < 2) return null;
    const { view } = sim, gl = this.gl;
    const dx = cell / view.scale;
    const x0 = view.left - BEYOND * (view.right - view.left), y0 = view.bottom - BEYOND * (view.top - view.bottom);
    const nx = Math.ceil(((1 + 2 * BEYOND) * view.w) / cell) + 1, ny = Math.ceil(((1 + 2 * BEYOND) * view.h) / cell) + 1;
    let f = this.field;
    if (!f || f.nx !== nx || f.ny !== ny) {
      if (f) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.texture); }
      f = this.field = { nx, ny, texture: gl.createTexture(), fbo: gl.createFramebuffer(), data: new Float32Array(4 * nx * ny) };
      gl.activeTexture(gl.TEXTURE1);                      // not unit 0, where the histories stay bound
      gl.bindTexture(gl.TEXTURE_2D, f.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nx, ny, 0, gl.RGBA, gl.FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.texture, 0);
      gl.activeTexture(gl.TEXTURE0);
    }
    this.upload(sim);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
    gl.viewport(0, 0, nx, ny);
    // Pixel i, whose middle the shader takes for its place, is the point x0 + i·dx.
    this.uniforms(sim, nx, ny, 1, { centre: [0.5 - (x0 - view.cx) / dx, 0.5 - (y0 - view.cy) / dx], unit: dx });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, f.data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { data: f.data, nx, ny, x0, y0, dx };
  }

  draw(sim) {
    const lines = this.lines(sim);
    const on = this.ok && (sim.show.map !== 'off' || lines) && sim.hist.n >= 2;
    this.canvas.style.visibility = on ? 'visible' : 'hidden';
    this.usedIntegral = on && !sim.exact;
    this.usedMany = on && sim.exact && sim.charges.length > 1;
    if (!on) return;
    const gl = this.gl;
    this.fit(sim.view, sim.exact ? this.grain(sim) : this.coarse);
    this.upload(sim);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.uniforms(sim, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Told how long the last frame took, in milliseconds: makes the grid coarser when
   * frames are slow, the integral's or, for several charges, the exact map's.  A screen
   * that shows sixty frames a second cannot tell whether there is time to spare, only
   * whether there is too little; so after a long calm the finer grid is simply tried
   * again, and each time it proves too much, the calm asked for before the next try is
   * doubled.
   *
   * A quarter of a second is no frame at all (several charges on a machine with no
   * graphics card take that and more): two such running and the grid is made coarser at
   * once, without waiting to be sure.  Two, because one long frame is what a tab that
   * slept wakes up with.
   */
  tune(ms) {
    if (!this.usedIntegral && !this.usedMany) { this.slow = this.calm = this.gross = 0; return; }
    this.gross = ms > 250 ? this.gross + 1 : 0;
    // A frame three times too long counts for more than one a little too long.
    if (ms > 26) { this.slow += ms > 80 ? 5 : ms > 45 ? 2 : 1; this.calm = 0; } else { this.calm++; if (ms < 20) this.slow = 0; }
    if (this.gross >= 2) { this.slow = 21; this.gross = 0; }
    const coarsest = this.usedIntegral ? this.coarse >= 8 : this.rough >= 5, finest = this.usedIntegral ? this.coarse <= 2 : this.rough <= 0;
    if (this.slow > 20 && !coarsest) {
      if (this.usedIntegral) this.coarse++; else this.rough++;
      this.slow = 0;
      this.patience = Math.min(this.patience * 2, 100000);
    } else if (this.calm > this.patience && !finest) {
      if (this.usedIntegral) this.coarse--; else this.rough--;
      this.calm = 0;
    }
  }

  /**
   * Renders the field's numbers (of all the charges together) into a small
   * floating-point picture and compares each with what physics/field.js gives for the
   * same point.  Returns the greatest
   * difference, as a fraction of the field's size there.
   */
  selftest(sim, width = 64, height = 40) {
    if (!this.ok) return { skipped: 'no WebGL 2' };
    const gl = this.gl;
    if (!this.floats) return { skipped: 'no floating-point framebuffer' };
    const { hist, view } = sim;
    this.upload(sim);
    const target = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, width, height);
    const render = (raw) => {
      const where = this.uniforms(sim, width, height, raw);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Float32Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, px);
      return { px, ...where };
    };
    const { px, centre, unit } = render(1);
    // The flux function, where the charges are on one axis and have one.
    const axis = sim.exact && sim.motion.axis;
    const psi = axis ? render(2).px : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(target);

    const e = new Float64Array(4), t = hist.tLast;
    const at = sim.charges.map((c) => { const o = c.hist.slotOf(c.hist.n - 1) * 6; return [c.hist.buf[o], c.hist.buf[o + 1]]; });
    let worst = 0, worstAt = null, points = 0, largest = 0, worstFlux = 0;
    const ref = [];
    for (let iy = 0; iy < height; iy++) {
      for (let ix = 0; ix < width; ix++) {
        // the pixel's centre, placed as the shader places it
        const x = view.cx + (ix + 0.5 - centre[0]) * unit;
        const y = view.cy + (iy + 0.5 - centre[1]) * unit;
        if (at.some(([qx, qy]) => Math.hypot(x - qx, y - qy) < 0.3)) continue;       // too near a charge to compare
        if (sim.exact) fieldSum(sim.charges, sim.cm, x, y, t, e, sim.from);
        else { fieldIntegralSum(sim.charges, sim.cm, x, y, t, sim.sigma, e, sim.taper); e[3] = e[2]; }
        ref.push([(iy * width + ix) * 4, x, y, e[0], e[1], e[2], e[3]]);
        largest = Math.max(largest, Math.hypot(e[0], e[1]));
        // ψ runs from nothing to a few units, whatever the field's size: the misfit is told as it stands.
        if (psi) worstFlux = Math.max(worstFlux, Math.abs(psi[(iy * width + ix) * 4] - flux(sim.charges, axis, sim.cm, x, y, t, sim.from)));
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
    return { worst, worstAt, points, exact: sim.exact, ...(psi ? { flux: worstFlux } : {}) };
  }
}
