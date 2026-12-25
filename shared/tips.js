// Explanations: a card that appears under a short text while the pointer rests on it, or
// when a finger taps it, and says more than the text had room for.  An element asks for
// one with data-tip="key", the key of its explanation in the strings table; the element's
// own text is the card's heading.  One switch turns them all off: they are help for the
// first hour and a nuisance after it.
//
// It is not the browser's own tooltip, the title attribute.  That one holds a paragraph
// badly, cannot be given the page's look, goes away by itself on some systems, and does
// not exist under a finger.

const DWELL = 450;            // ms the pointer rests on a text before its card appears
const LINGER = 300;           // ms after a card has gone in which the next one comes at once
const GAP = 6;                // px between a text and its card
const MARGIN = 8;             // px kept clear at the edges of the window

export class Tips {
  /** card: the element that is shown, holding a <strong> for the heading and a <span> for the text. */
  constructor(card, on = true) {
    this.card = card;
    this.head = card.querySelector('strong');
    this.body = card.querySelector('span');
    this.t = (key) => key;
    this.on = on;
    this.shown = null;        // the element whose card is up
    this.waiting = null;      // or is about to be
    this.timer = 0;
    this.gone = -Infinity;    // when the last card went
    this.finger = false;      // whether the last press was a finger's or a pen's
    document.body.classList.toggle('tips', on);

    const asks = (e) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);

    // A mouse: the card comes when the pointer has rested, and goes when it leaves.
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = asks(e);
      if (el && (el === this.shown || el === this.waiting)) return;      // still on the same text
      this.hide();
      if (!el) return;
      if (!this.on) { nameInFull(el); return; }
      el.removeAttribute('title');
      if (performance.now() - this.gone < LINGER) { this.show(el); return; }
      this.waiting = el;
      this.timer = setTimeout(() => this.show(el), DWELL);
    });
    document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) this.hide(); });

    // A finger: a tap on the text brings its card, and a tap anywhere takes it away.
    // (On the click and not on the press, which may be the beginning of a scroll.)
    document.addEventListener('pointerdown', (e) => {
      this.finger = e.pointerType !== 'mouse';
      if (!this.finger) this.hide();
    });
    document.addEventListener('click', (e) => {
      if (!this.finger) return;
      const el = asks(e);
      if (el && this.on && el !== this.shown) this.show(el); else this.hide();
    });

    // And it goes when what it was under may have moved, or the reader has turned away.
    document.addEventListener('scroll', () => this.hide(), true);
    window.addEventListener('resize', () => this.hide());
    window.addEventListener('blur', () => this.hide());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hide(); });
  }

  setLanguage(t) { this.t = t; this.hide(); }

  /** Switches every explanation on or off. */
  set(on) {
    this.on = on;
    document.body.classList.toggle('tips', on);
    this.hide();
  }

  show(el) {
    clearTimeout(this.timer);
    this.waiting = null;
    if (this.shown) this.shown.removeAttribute('aria-describedby');
    const { card } = this;
    this.shown = el;
    this.head.textContent = el.textContent;
    this.body.textContent = this.t(el.dataset.tip);
    el.setAttribute('aria-describedby', card.id);
    // Measured where nothing cramps it, then put under the text, or over it where there
    // is no room under; and never off the window.
    card.style.left = card.style.top = '0px';
    card.hidden = false;
    const r = el.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    let top = r.bottom + GAP;
    if (top + h > window.innerHeight - MARGIN && r.top - GAP - h >= MARGIN) top = r.top - GAP - h;
    card.style.left = `${Math.round(Math.max(MARGIN, Math.min(r.left, window.innerWidth - w - MARGIN)))}px`;
    card.style.top = `${Math.round(top)}px`;
  }

  hide() {
    clearTimeout(this.timer);
    this.waiting = null;
    if (!this.shown) return;
    this.shown.removeAttribute('aria-describedby');
    this.shown = null;
    this.card.hidden = true;
    this.gone = performance.now();
  }
}

/**
 * With the explanations off, a text that did not fit and was cut short still has to be
 * readable somehow: it, and only it, gets the browser's own tooltip with its words.
 */
function nameInFull(el) {
  if (el.scrollWidth > el.clientWidth) el.title = el.textContent; else el.removeAttribute('title');
}
