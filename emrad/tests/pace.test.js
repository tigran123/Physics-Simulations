// The rule that makes a picture coarser when frames are slow: it must do so only where that helps.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../js/render/pace.js';

/** Runs a pace for `frames` frames; `cost(level)` is how long a frame takes at a level.  Returns the levels it was at. */
function run(pace, frames, cost) {
  const seen = [];
  for (let i = 0; i < frames; i++) { pace.frame(cost(pace.level, i)); seen.push(pace.level); }
  return seen;
}
const most = (seen) => Math.max(...seen);

test('a picture that is quick to draw is never made coarser', () => {
  const pace = new Pace(5);
  assert.equal(most(run(pace, 5000, () => 16.7)), 0);
  // nor by a frame dropped now and then, nor by the one long frame a tab that slept wakes up with
  assert.equal(most(run(pace, 5000, (level, i) => (i % 7 === 0 ? 33.3 : 16.7))), 0);
  assert.equal(most(run(pace, 2000, (level, i) => (i === 500 ? 9000 : 16.7))), 0);
});

test('a picture too slow to draw is made coarser until the frames keep up, and no further', () => {
  // On a machine with no card: 230 ms a frame at the finest, and the time goes as the number of pixels.
  const grain = [1, 1.5, 2, 3, 4], pace = new Pace(5);
  const seen = run(pace, 100, (level) => 3 + 230 / grain[level] ** 2);
  assert.equal(seen[seen.length - 1], 4, 'to the coarsest here: 17 ms a frame, where the level before it gave 29');
  // ...at which it stays, but for a look now and then at whether the level before it will do after all
  const later = run(pace, 6000, (level) => 3 + 230 / grain[level] ** 2);
  assert.ok(later.every((l) => l >= 3) && later.filter((l) => l === 3).length < 300, 'mostly at the coarsest');
  // A card five times quicker: one level is enough, and it is not left coarser than that.
  const quick = new Pace(5), levels = run(quick, 3000, (level) => 3 + 46 / grain[level] ** 2);
  assert.equal(most(levels), 1);
  assert.equal(levels[levels.length - 1], 1);
});

test('frames that are long for another reason: the picture goes back to what it was, and is left alone', () => {
  // A screen that shows thirty frames a second, whatever is drawn.
  const pace = new Pace(5), seen = run(pace, 20000, () => 33.3);
  assert.equal(most(seen), 1, 'one level is tried, never two');
  const coarse = seen.filter((l) => l > 0).length;
  // (tried at once, then after 20 s, 40 s, 80 s, 160 s, 320 s: ten frames each, in eleven minutes)
  assert.ok(coarse <= 60, `coarser for ${coarse} frames of 20000`);
  assert.equal(seen[seen.length - 1], 0);
  // A window the browser has throttled to one frame a second, for a minute; then the reader is back.
  const idle = new Pace(5);
  assert.ok(most(run(idle, 60, () => 1000)) <= 1);
  const back = run(idle, 400, () => 16.7);
  assert.equal(back[back.length - 1], 0, 'as fine as it was, within seven seconds of quick frames');
  assert.ok(back.slice(150).every((l) => l === 0), 'and within three');
});

test('after a slow spell the picture is made finer again, a level at a time, as long as the frames stay quick', () => {
  const grain = [1, 1.5, 2, 3, 4], pace = new Pace(5);
  run(pace, 100, (level) => 3 + 230 / grain[level] ** 2);
  assert.equal(pace.level, 4);
  // the load is gone (another page was closed): quick at every level now
  const seen = run(pace, 600, () => 16.7);
  assert.equal(seen[seen.length - 1], 0);
  assert.ok(seen.indexOf(0) < 400, `fine again after ${seen.indexOf(0)} frames`);
  // After a long slow spell it has learnt to try seldom, but never less than every half minute.
  const long = new Pace(5);
  run(long, 30000, (level) => 3 + 230 / grain[level] ** 2);
  const then = run(long, 4000, () => 16.7);
  assert.equal(then[then.length - 1], 0);
  // And where a finer picture is tried and proves too slow, it is tried more and more seldom.
  const stuck = new Pace(5);
  run(stuck, 200, (level) => (level === 0 ? 60 : 16.7));
  assert.equal(stuck.level, 1);
  const tries = run(stuck, 20000, (level) => (level === 0 ? 60 : 16.7)).filter((l, i, all) => l === 0 && all[i - 1] === 1).length;
  assert.ok(tries >= 8 && tries <= 20, `${tries} tries at the finer picture in 20000 frames`);
});
