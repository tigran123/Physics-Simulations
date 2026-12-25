// The formulae behind the pictures, written in MathML, which browsers typeset
// themselves: no library.  The classical part of the equation of motion carries the class
// f-cl and what quantum mechanics adds to it f-qu, coloured in wigner.css.

const mi = (x) => `<mi>${x}</mi>`;
const mn = (x) => `<mn>${x}</mn>`;
const mo = (x) => `<mo>${x}</mo>`;
const row = (...x) => `<mrow>${x.join('')}</mrow>`;
const frac = (a, b) => `<mfrac>${row(a)}${row(b)}</mfrac>`;
const sup = (a, b) => `<msup>${row(a)}${row(b)}</msup>`;
const sub = (a, b) => `<msub>${row(a)}${row(b)}</msub>`;
const root = (x) => `<msqrt>${row(x)}</msqrt>`;
const paren = (...x) => row(mo('('), ...x, mo(')'));
const math = (...x) => `<math display="block">${x.join('')}</math>`;
const cls = (name, x) => `<mrow class="${name}">${x}</mrow>`;
const space = '<mspace width="1em"/>';

const W = mi('W'), x = mi('x'), p = mi('p'), t = mi('t'), hbar = mi('ħ'), m = mi('m'), U = mi('U'), T = mi('T'), psi = mi('ψ');
const d = (top, bottom, order = 1) => (order === 1 ? frac(row(mo('∂'), top), row(mo('∂'), bottom)) : frac(row(sup(mo('∂'), mn(order)), top), row(mo('∂'), sup(bottom, mn(order)))));
const prime = (f, n = 1) => sup(f, mo('′'.repeat(n)));
const half = frac(mn('1'), mn('2'));

/** The scene's potential, for an electron, and its third derivative where that is simple. */
const SCENE = {
  free: { u: mn('0'), third: mn('0') },
  harmonic: { u: row(half, sup(mi('ω'), mn('2')), sup(x, mn('2'))), third: mn('0') },
  quartic: { u: row(half, mi('k'), sup(x, mn('2')), mo('+'), frac(mn('1'), mn('4')), mi('β'), sup(x, mn('4'))), third: row(mn('6'), mi('β'), x) },
  double: { u: row(mi('h'), sup(paren(frac(sup(x, mn('2')), sup(mi('a'), mn('2'))), mo('−'), mn('1')), mn('2'))), third: frac(row(mn('24'), mi('h'), x), sup(mi('a'), mn('4'))) },
  pendulum: { u: row(mo('−'), mi('V'), mi('cos'), mo('&#x2061;'), x), third: row(mo('−'), mi('V'), mi('sin'), mo('&#x2061;'), x) },
  barrier: { u: frac(mi('h'), row(sup(mi('cosh'), mn('2')), mo('&#x2061;'), paren(x, mo('/'), mi('w')))) },
  morse: { u: row(mi('D'), sup(paren(mn('1'), mo('−'), sup(mi('e'), row(mo('−'), mi('a'), x))), mn('2'))) },
  relativistic: { u: mn('0'), third: mn('0') },
};

/**
 * Fills `box` with the formulae for the scene and the settings in force.  `say` is the
 * translator; `sim` gives the scene, whether the energy is the relativistic one, and who
 * the particle is.
 */
export function showFormulae(box, sim, say) {
  const out = [];
  const caption = (key) => out.push(`<p class="f-caption">${say(key)}</p>`);
  const note = (key) => out.push(`<p class="f-note">${say(key)}</p>`);

  caption('f.wigner');
  out.push(math(W, paren(x, mo(','), p), mo('='), frac(mn('1'), row(mi('π'), hbar)), mo('∫'),
    sup(psi, mo('*')), paren(x, mo('+'), mi('y')), psi, paren(x, mo('−'), mi('y')),
    sup(mi('e'), row(mn('2'), mi('i'), p, mi('y'), mo('/'), hbar)), mi('d'), mi('y')));
  note('f.wigner.note');

  caption('f.motion');
  const speed = sim.rel ? prime(T) : frac(p, m);
  out.push(math(d(W, t), mo('='),
    cls('f-cl', row(mo('−'), speed, d(W, x), mo('+'), prime(U), d(W, p))),
    cls('f-qu', row(mo('−'), frac(sup(hbar, mn('2')), mn('24')), prime(U, 3), d(W, p, 3),
      sim.rel ? row(mo('+'), frac(sup(hbar, mn('2')), mn('24')), prime(T, 3), d(W, x, 3)) : '', mo('+'), mo('…')))));
  note('f.motion.note');
  if (sim.rel) {
    out.push(math(T, paren(p), mo('='), root(row(sup(p, mn('2')), sup(mi('c'), mn('2')), mo('+'), sup(m, mn('2')), sup(mi('c'), mn('4')))), mo('−'), m, sup(mi('c'), mn('2'))));
    note('f.rel.note');
  }

  caption('f.scene');
  const s = SCENE[sim.scene], scaled = sim.particle === 'electron' ? '' : frac(sub(m, mi('e')), m);
  out.push(math(U, paren(x), mo('='), scaled, s.u, s.third ? row(mo(','), space, prime(U, 3), mo('='), scaled, s.third) : ''));
  note(s.third === undefined ? 'f.scene.other' : s.third === mn('0') ? 'f.scene.none' : 'f.scene.some');

  caption('f.liouville');
  out.push(math(frac(row(mi('d'), W), row(mi('d'), t)), mo('='), mn('0'), mo(','), space, mo('∮'), p, mi('d'), x, mo('='), mi('const')));
  note('f.liouville.note');

  caption('f.bounds');
  out.push(math(mi('Δ'), x, mo('·'), mi('Δ'), p, mo('≥'), frac(hbar, mn('2')), mo(','), space, mo('|'), W, mo('|'), mo('≤'), frac(mn('1'), row(mi('π'), hbar)), mo(','), space,
    mn('2'), mi('π'), hbar, mo('∬'), sup(W, mn('2')), mi('d'), x, mi('d'), p, mo('≤'), mn('1')));
  note('f.bounds.note');

  box.innerHTML = out.join('');
}
