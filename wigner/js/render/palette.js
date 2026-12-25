// The colours of everything this simulator draws on a canvas, for the site's two themes.
// (The page's own colours are in shared/site.css.)  `back` is the page's background as
// the shader wants it, red, green and blue from 0 to 1, and must agree with --bg there:
// it is the colour of W where W is nothing.

export const PALETTE = {
  light: {
    back: [0xf6 / 255, 0xf7 / 255, 0xf9 / 255],
    plus: [0.83, 0.10, 0.08],                  // W above nothing
    minus: [0.05, 0.27, 0.85],                 // and below it: what no classical state has
    frame: 'rgba(23, 27, 36, 0.5)',
    grid: 'rgba(0, 0, 0, 0.07)',
    zero: 'rgba(0, 0, 0, 0.2)',                // the two axes through the origin
    ink: 'rgba(23, 27, 36, 0.88)',
    note: 'rgba(23, 27, 36, 0.62)',
    warn: '#b3261e',
    density: '#a66a00',
    densityFill: 'rgba(255, 190, 50, 0.32)',
    well: 'rgba(23, 27, 36, 0.7)',             // the potential, drawn over the density in x
    energy: 'rgba(6, 136, 79, 0.9)',           // the state's mean energy, on the potential
    handle: '#171b24', handleEdge: '#ffffff',
    divider: 'rgba(23, 27, 36, 0.25)',
    curve: 'rgba(23, 27, 36, 0.92)',           // the curve carried by the classical flow
    ghost: 'rgba(23, 27, 36, 0.4)',            // the same, over the quantum picture
    level: 'rgba(6, 136, 79, 0.55)',           // a curve of equal energy
    arrow: 'rgba(23, 27, 36, 0.78)',           // the current of W; and where it stands still
    still: '#171b24', stillEdge: '#ffffff',
    quantumLine: '#b34700', classicalLine: '#0b62ad',            // the two mechanics, in the plots against time
  },
  dark: {
    back: [0x05 / 255, 0x07 / 255, 0x0c / 255],
    plus: [0.95, 0.24, 0.16],
    minus: [0.16, 0.44, 1.0],
    frame: 'rgba(231, 234, 240, 0.45)',
    grid: 'rgba(255, 255, 255, 0.06)',
    zero: 'rgba(255, 255, 255, 0.2)',
    ink: 'rgba(231, 234, 240, 0.9)',
    note: 'rgba(231, 234, 240, 0.6)',
    warn: '#ff8a7a',
    density: '#ffcf5c',
    densityFill: 'rgba(255, 207, 92, 0.22)',
    well: 'rgba(231, 234, 240, 0.7)',
    energy: 'rgba(126, 224, 168, 0.9)',
    handle: '#e7eaf0', handleEdge: '#05070c',
    divider: 'rgba(231, 234, 240, 0.22)',
    curve: 'rgba(240, 243, 250, 0.95)',
    ghost: 'rgba(240, 243, 250, 0.42)',
    level: 'rgba(126, 224, 168, 0.5)',
    arrow: 'rgba(240, 243, 250, 0.8)',
    still: '#f0f3fa', stillEdge: '#05070c',
    quantumLine: '#ffb070', classicalLine: '#7fc4ff',
  },
};

/**
 * How strongly W shows as a share of its greatest: the share to this power.  Less than
 * one, so that fringes a tenth as high as the packet are a third as strong to the eye.
 */
export const GAMMA = 0.6;

/** A colour for a 2D canvas from one of the palette's triples. */
export const css = ([r, g, b]) => `rgb(${Math.round(255 * r)}, ${Math.round(255 * g)}, ${Math.round(255 * b)})`;
