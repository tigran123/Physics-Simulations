// The formulae are MathML written by hand as strings: check that every tag opened is
// closed, for every motion in both systems of units, and that the two systems differ
// where they should.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showFormulae } from '../js/ui/formulas.js';
import { ALL_IDS as PRESET_IDS } from '../js/physics/presets.js';
import { STRINGS } from '../js/strings.js';

const t = (key) => STRINGS.en[key] ?? key;

/** Throws unless the markup's tags nest properly. */
function wellFormed(html) {
  const open = [];
  for (const m of html.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/g)) {
    const [, closing, name, , selfClosing] = m;
    if (selfClosing) continue;
    if (!closing) open.push(name);
    else assert.equal(open.pop(), name, `</${name}> closes the wrong tag near "${html.slice(Math.max(0, m.index - 40), m.index + 10)}"`);
  }
  assert.deepEqual(open, [], 'tags left open');
}

test('every formula is well-formed MathML, for every motion, in SI and in Gaussian units', () => {
  for (const preset of PRESET_IDS) {
    for (const system of ['si', 'gauss']) {
      for (const medium of [false, true]) {
        const m = { innerHTML: '' };
        showFormulae(m, preset, system, t, medium);
        wellFormed(m.innerHTML);
        // (told by its W, the energy: ω is in the ring's formula too)
        assert.equal(m.innerHTML.includes('<mi>W</mi>'), medium, `${preset}, ${system}: Frank and Tamm's formula goes with a medium`);
      }
      const box = { innerHTML: '' };
      showFormulae(box, preset, system, t);
      wellFormed(box.innerHTML);
      assert.ok(box.innerHTML.includes('<math'), `${preset}, ${system}: no formula`);
      assert.ok(!box.innerHTML.includes('f.'), `${preset}, ${system}: a caption has no text`);
    }
  }
});

test('ε₀ appears in the SI formulae and nowhere in the Gaussian ones', () => {
  for (const preset of PRESET_IDS) {
    const si = { innerHTML: '' }, gauss = { innerHTML: '' };
    showFormulae(si, preset, 'si', t);
    showFormulae(gauss, preset, 'gauss', t);
    assert.ok(si.innerHTML.includes('<mi>ε</mi>'), preset);
    assert.ok(!gauss.innerHTML.includes('<mi>ε</mi>'), preset);
  }
});

test('with the pond shown, the water\'s three formulae follow the field\'s', () => {
  const dry = { innerHTML: '' }, wet = { innerHTML: '' };
  showFormulae(dry, 'harmonic', 'si', t);
  showFormulae(wet, 'harmonic', 'si', t, false, true);
  wellFormed(wet.innerHTML);
  assert.ok(wet.innerHTML.startsWith(dry.innerHTML), 'the field\'s formulae are as they were');
  const more = wet.innerHTML.slice(dry.innerHTML.length);
  assert.equal((more.match(/<math/g) || []).length, 3);
  assert.ok(more.includes('<mi>tanh</mi>') && more.includes('<mroot>') && more.includes('<msqrt>'));
  assert.ok(!more.includes('f.') && more.includes(STRINGS.en['unit.cm/s']));
});
