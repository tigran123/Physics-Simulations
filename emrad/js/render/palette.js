// The colours of everything the simulator draws on a canvas, for the site's two themes.
// (The page's own colours are in shared/site.css.)  `back` is the page's background as
// the shaders want it, red, green and blue from 0 to 1, and must agree with --bg there:
// it is the colour of no field at all.

export const PALETTE = {
  light: {
    back: [0xf6 / 255, 0xf7 / 255, 0xf9 / 255],
    light: 1,
    line: 'rgba(150, 92, 0, 0.92)',            // field lines on the bare page
    arrow: 'rgb(128, 76, 0)',
    lineOnMap: 'rgba(20, 24, 36, 0.8)',        // and over the coloured map, where amber is lost
    arrowOnMap: 'rgb(20, 24, 36)',
    front: 'rgba(0, 110, 185, 0.4)',
    cone: 'rgba(0, 100, 170, 0.9)',
    grid: 'rgba(0, 0, 0, 0.055)',
    gridMajor: 'rgba(0, 0, 0, 0.13)',
    plus: '#ee3b30',
    minus: '#2b84f0',
    pull: 'rgba(0, 0, 0, 0.4)',
    needle: '20, 24, 36',                      // the field arrows: red, green, blue; their opacity varies
    probe: '#06884f',
    probeEdge: 'rgba(255, 255, 255, 0.8)',
    ink: 'rgba(23, 27, 36, 0.88)',             // the scale bar, labels
    faint: 'rgba(0, 0, 0, 0.15)',              // the axes of the small plots
    plotGrid: 'rgba(0, 0, 0, 0.085)',          // and the grid behind the probe's trace
    note: 'rgba(23, 27, 36, 0.62)',
    curve: '#a66a00',
    curveFill: 'rgba(255, 190, 50, 0.3)',
    trace: { ex: '#a86a00', ey: '#06884f', b: '#7a3fd0' },
    // The pond: a crest, a trough (the field map's red and blue), how strongly slopes
    // are lit and shaded, the finger, and the line between the two panes.
    crest: [0.83, 0.10, 0.08], trough: [0.05, 0.27, 0.85], relief: 0.4,
    finger: '#171b24', fingerEdge: '#ffffff', divider: 'rgba(23, 27, 36, 0.45)',
  },
  dark: {
    back: [0x05 / 255, 0x07 / 255, 0x0c / 255],
    light: 0,
    line: 'rgba(255, 207, 92, 0.9)',
    arrow: 'rgb(255, 221, 140)',
    lineOnMap: 'rgba(255, 246, 222, 0.88)',
    arrowOnMap: 'rgb(255, 250, 235)',
    front: 'rgba(120, 205, 255, 0.34)',
    cone: 'rgba(150, 225, 255, 0.85)',
    grid: 'rgba(255, 255, 255, 0.045)',
    gridMajor: 'rgba(255, 255, 255, 0.10)',
    plus: '#ff5a4e',
    minus: '#4da3ff',
    pull: 'rgba(255, 255, 255, 0.35)',
    needle: '255, 255, 255',
    probe: '#7ee0a8',
    probeEdge: 'rgba(0, 0, 0, 0.6)',
    ink: 'rgba(231, 234, 240, 0.9)',
    faint: 'rgba(255, 255, 255, 0.13)',
    plotGrid: 'rgba(255, 255, 255, 0.085)',
    note: 'rgba(231, 234, 240, 0.6)',
    curve: '#ffcf5c',
    curveFill: 'rgba(255, 207, 92, 0.22)',
    trace: { ex: '#ffcf5c', ey: '#7ee0a8', b: '#c9a0ff' },
    crest: [0.92, 0.20, 0.13], trough: [0.10, 0.38, 0.98], relief: 0.22,
    finger: '#e7eaf0', fingerEdge: '#05070c', divider: 'rgba(231, 234, 240, 0.4)',
  },
};

/** A colour of the palette written as 'rgb(r, g, b)' or 'rgba(r, g, b, a)', as four numbers from 0 to 1: for a shader. */
export function rgba(css) {
  const n = css.match(/[\d.]+/g).map(Number);
  return [n[0] / 255, n[1] / 255, n[2] / 255, n.length > 3 ? n[3] : 1];
}
