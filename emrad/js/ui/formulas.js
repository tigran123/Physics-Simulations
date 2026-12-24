// The formulae behind the picture, written in MathML, which browsers typeset themselves:
// no library.  Each exists twice, in SI and in Gaussian units, because the two differ by
// more than a factor: where SI has q/4πε₀ and divides B by c, Gaussian has q and does not.
//
// The two parts of the field carry the classes f-vel and f-rad, coloured in emrad.css.

const mi = (x) => `<mi>${x}</mi>`;
const mn = (x) => `<mn>${x}</mn>`;
const mo = (x) => `<mo>${x}</mo>`;
const row = (...x) => `<mrow>${x.join('')}</mrow>`;
const frac = (a, b) => `<mfrac>${row(a)}${row(b)}</mfrac>`;
const sup = (a, b) => `<msup>${row(a)}${row(b)}</msup>`;
const sub = (a, b) => `<msub>${row(a)}${row(b)}</msub>`;
const vec = (x) => `<mover>${mi(x)}<mo stretchy="false">→</mo></mover>`;
const hat = (x) => `<mover>${mi(x)}<mo stretchy="false">^</mo></mover>`;
const dot = (x) => `<mover>${x}<mo>˙</mo></mover>`;
const paren = (...x) => row(mo('('), ...x, mo(')'));
const square = (...x) => row(mo('['), ...x, mo(']'));
const math = (...x) => `<math display="block">${x.join('')}</math>`;
const cls = (name, x) => `<mrow class="${name}">${x}</mrow>`;

const E = vec('E'), B = vec('B'), beta = vec('β'), betaDot = dot(vec('β')), n = hat('n');
const eps0 = sub(mi('ε'), mn('0'));
const kappa3 = sup(mi('κ'), mn('3'));
const nMinusBeta = paren(n, mo('−'), beta);
const oneMinusBeta2 = paren(mn('1'), mo('−'), sup(mi('β'), mn('2')));
const times = mo('×');

/** q/4πε₀ in SI, q in Gaussian; `extra` joins the denominator (SI) or stands under q (Gaussian). */
function coulomb(system, top = mi('q'), extra = '') {
  if (system === 'si') return frac(top, row(mn('4'), mi('π'), eps0, extra));
  return extra ? frac(top, extra) : top;
}

function field(system) {
  const vel = row(coulomb(system), frac(row(oneMinusBeta2, nMinusBeta), row(kappa3, sup(mi('R'), mn('2')))));
  const rad = row(coulomb(system, mi('q'), mi('c')), frac(row(n, times, square(nMinusBeta, times, betaDot)), row(kappa3, mi('R'))));
  return [
    math(E, mo('='), cls('f-vel', sub(E, mi('v'))), mo('+'), cls('f-rad', sub(E, mi('a')))),
    math(cls('f-vel', row(sub(E, mi('v')), mo('='), vel))),
    math(cls('f-rad', row(sub(E, mi('a')), mo('='), rad))),
    math(mi('κ'), mo('='), mn('1'), mo('−'), n, mo('·'), beta, mo(','), `<mspace width="1em"/>`,
      B, mo('='), system === 'si' ? frac(row(n, times, E), mi('c')) : row(n, times, E)),
  ];
}

function power(system) {
  const bracket = square(sup(betaDot, mn('2')), mo('−'), sup(paren(beta, times, betaDot), mn('2')));
  const front = system === 'si'
    ? frac(sup(mi('q'), mn('2')), row(mn('6'), mi('π'), eps0, mi('c')))
    : frac(row(mn('2'), sup(mi('q'), mn('2'))), row(mn('3'), mi('c')));
  return math(mi('P'), mo('='), front, sup(mi('γ'), mn('6')), bracket);
}

function uniform(system) {
  const squeeze = sup(paren(mn('1'), mo('−'), sup(mi('β'), mn('2')), sup(mi('sin'), mn('2')), mi('θ')), frac(mn('3'), mn('2')));
  return math(E, mo('='), coulomb(system), frac(row(oneMinusBeta2, hat('R')), row(sup(mi('R'), mn('2')), squeeze)));
}

function larmor(system) {
  const a2 = sup(mi('a'), mn('2')), q2 = sup(mi('q'), mn('2')), c3 = sup(mi('c'), mn('3'));
  return math(mi('P'), mo('='), system === 'si'
    ? frac(row(q2, a2), row(mn('6'), mi('π'), eps0, c3))
    : frac(row(mn('2'), q2, a2), row(mn('3'), c3)));
}

function dipole(system) {
  const a2 = sup(mi('a'), mn('2')), q2 = sup(mi('q'), mn('2')), c3 = sup(mi('c'), mn('3'));
  const sin2 = row(sup(mi('sin'), mn('2')), mi('θ'));
  return math(frac(row(mi('d'), mi('P')), row(mi('d'), mi('Ω'))), mo('='), system === 'si'
    ? frac(row(q2, a2), row(mn('16'), sup(mi('π'), mn('2')), eps0, c3))
    : frac(row(q2, a2), row(mn('4'), mi('π'), c3)), sin2);
}

function circle(system) {
  const rest = frac(row(sup(mi('β'), mn('4')), sup(mi('γ'), mn('4'))), sup(mi('r'), mn('2')));
  return math(mi('P'), mo('='), system === 'si'
    ? frac(row(sup(mi('q'), mn('2')), mi('c')), row(mn('6'), mi('π'), eps0))
    : frac(row(mn('2'), sup(mi('q'), mn('2')), mi('c')), mn('3')), rest);
}

function cone() {
  return math(mi('cos'), mi('θ'), mo('='), frac(mn('1'), row(mi('n'), mi('β'))));
}

function frankTamm(system) {
  const bracket = paren(mn('1'), mo('−'), frac(mn('1'), row(sup(mi('n'), mn('2')), sup(mi('β'), mn('2')))));
  const left = frac(row(sup(mi('d'), mn('2')), mi('W')), row(mi('d'), mi('x'), mi('d'), mi('ω')));
  const q2 = sup(mi('q'), mn('2')), c2 = sup(mi('c'), mn('2'));
  return math(left, mo('='), system === 'si' ? frac(q2, row(mn('4'), mi('π'), eps0, c2)) : frac(q2, c2), mi('ω'), bracket);
}

function fall() {
  return math(mi('t'), mo('='), frac(sup(mi('a'), mn('3')), row(mn('4'), sup(sub(mi('r'), mi('e')), mn('2')), mi('c'))));
}

function hyperbola() {
  return math(sup(mi('x'), mn('2')), mo('−'), sup(mi('c'), mn('2')), sup(mi('t'), mn('2')), mo('='), frac(sup(mi('c'), mn('4')), sup(mi('g'), mn('2'))));
}

/** A dipole of moment p: the power it radiates, at low speed. */
function hertz(system) {
  const pdd2 = sup(`<mover>${mi('p')}<mo>¨</mo></mover>`, mn('2')), c3 = sup(mi('c'), mn('3'));
  return math(mi('P'), mo('='), system === 'si'
    ? frac(pdd2, row(mn('6'), mi('π'), eps0, c3))
    : frac(row(mn('2'), pdd2), row(mn('3'), c3)));
}

/** A row of sources d apart, each a phase φ behind the one before: where their waves leave in step. */
function rowBeams() {
  return math(mi('cos'), mi('θ'), mo('='), paren(frac(mi('φ'), row(mn('2'), mi('π'))), mo('+'), mi('m')), frac(mi('λ'), mi('d')));
}

/** N like charges evenly round a circle turned at ω: the frequencies of what they send. */
function ringTones() {
  return math(sub(mi('ω'), mi('m')), mo('='), mi('m'), mi('N'), mi('ω'), mo(','), `<mspace width="1em"/>`, mi('m'), mo('='), mn('1'), mo(','), mn('2'), mo(','), mi('…'));
}

/** What is on the water: the law of its waves, the slowest of them, and the shallows. */
function water(t) {
  const caption = (key) => `<p class="f-caption">${t(key)}</p>`;
  const law = math(sup(mi('ω'), mn('2')), mo('='), paren(mi('g'), mi('k'), mo('+'), frac(row(mi('σ'), sup(mi('k'), mn('3'))), mi('ρ'))), mi('tanh'), mo('&#8289;'), row(mi('k'), mi('h')));
  const slowest = math(sub(mi('c'), mi('min')), mo('='), `<mroot>${frac(row(mn('4'), mi('g'), mi('σ')), mi('ρ'))}${mn('4')}</mroot>`, mo('≈'), mn('23'), `<mtext>&#160;${t('unit.cm/s')}</mtext>`);
  const shallow = math(mi('c'), mo('='), `<msqrt>${row(mi('g'), mi('h'))}</msqrt>`);
  return [caption('f.water'), law, caption('f.slowest'), slowest, caption('f.shallow'), shallow];
}

const OWN = {
  free: [['f.larmor', larmor]],
  uniform: [['f.uniform', uniform]],
  cherenkov: [],
  kink: [['f.larmor', larmor]],
  harmonic: [['f.dipole', dipole]],
  circular: [['f.circle', circle]],
  bump: [['f.larmor', larmor]],
  random: [['f.larmor', larmor]],
  atom: [['f.circle', circle], ['f.atom', fall]],
  hyperbolic: [['f.hyperbolic', hyperbola]],
  dipole: [['f.larmor', larmor]],
  hertz: [['f.dipole', dipole], ['f.hertz', hertz]],
  pair: [['f.larmor', larmor]],
  sources: [['f.dipole', dipole], ['f.row', rowBeams]],
  ring: [['f.circle', circle], ['f.ring', ringTones]],
};

/**
 * Fills `box` with the formulae for the motion in force, in the chosen system of units;
 * `medium` adds what a refractive index changes, and `pond` what holds on the water.
 */
export function showFormulae(box, preset, system, t, medium = false, pond = false) {
  const caption = (key) => `<p class="f-caption">${t(key)}</p>`;
  const [sum, vel, rad, rest] = field(system);
  const parts = [
    caption('f.field'), sum,
    vel, `<p class="f-note f-vel">${t('f.vel')}</p>`,
    rad, `<p class="f-note f-rad">${t('f.rad')}</p>`,
    rest, `<p class="f-note">${t('f.ret')}</p>`,
    caption('f.power'), power(system),
  ];
  for (const [key, make] of OWN[preset] || []) parts.push(caption(key), make(system));
  if (medium) {
    parts.splice(9, 0, `<p class="f-note">${t('f.medium')}</p>`);          // after the field, before the power
    parts.push(caption('f.cone'), cone(), caption('f.franktamm'), frankTamm(system));
  }
  if (pond) parts.push(...water(t));
  box.innerHTML = parts.join('');
}
