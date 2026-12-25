// Numbers written for a reader: three significant figures, the language's own decimal
// mark, and a metric prefix or a power of ten where the size calls for one.

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const PREFIX = {
  en: { up: ['', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'], down: ['', 'm', 'µ', 'n', 'p', 'f', 'a', 'z', 'y'] },
  ru: { up: ['', 'к', 'М', 'Г', 'Т', 'П', 'Э', 'З', 'И'], down: ['', 'м', 'мк', 'н', 'п', 'ф', 'а', 'з', 'и'] },
};

/** x to `digits` significant figures, as the language writes decimals: 0.85 or 0,85. */
export function sig(x, lang, digits = 3) {
  if (x === 0) return '0';
  // Rounded first, so that 0.9996 is written 1.00 and not 1.000.
  const r = Number(x.toPrecision(digits));
  const e = Math.floor(Math.log10(Math.abs(r)));
  const places = Math.max(0, digits - 1 - e);
  return r.toLocaleString(lang, { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: false });
}

/** 1.44×10¹¹, or plainly when the number is of a size to be read as it stands. */
export function sci(x, lang, digits = 3) {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 0.01 && a < 10000) return sig(x, lang, digits);
  let e = Math.floor(Math.log10(a));
  let m = Number((x / 10 ** e).toPrecision(digits));
  if (Math.abs(m) >= 10) { m /= 10; e += 1; }                                  // 9.996 rounds up to 10.0
  const power = String(e).split('').map((ch) => SUP[ch]).join('');
  return `${sig(m, lang, digits)}×10${power}`;
}

/**
 * The metric prefix that suits numbers as large as x: { factor, prefix }, so that x/factor
 * is between 1 and 1000 and the unit is written prefix + its name.  For an axis, where
 * every number shares one unit.
 */
export function prefixFor(x, lang) {
  const table = PREFIX[lang] || PREFIX.en;
  if (!Number.isFinite(x) || x === 0) return { factor: 1, prefix: '' };
  const g = Math.max(-8, Math.min(8, Math.floor(Math.log10(Math.abs(x)) / 3)));
  return { factor: 1000 ** g, prefix: g >= 0 ? table.up[g] : table.down[-g] };
}

/**
 * A quantity with its unit: "5.14 GV/m" when the unit takes metric prefixes, otherwise
 * "1.72×10⁷ statV/cm".  `unit` is the unit's name already in the reader's language.
 */
export function quantity(x, unit, lang, { prefix = true, digits = 3 } = {}) {
  if (!Number.isFinite(x)) return `∞ ${unit}`;
  if (x === 0) return `0 ${unit}`;
  if (prefix) {
    const g = Math.floor(Math.log10(Math.abs(x)) / 3);
    const table = PREFIX[lang] || PREFIX.en;
    if (g >= -8 && g <= 8) {
      let k = g, m = Number((x / 1000 ** g).toPrecision(digits));
      if (Math.abs(m) >= 1000 && k < 8) { m /= 1000; k += 1; }
      return `${sig(m, lang, digits)} ${k >= 0 ? table.up[k] : table.down[-k]}${unit}`;
    }
  }
  return `${sci(x, lang, digits)} ${unit}`;
}
