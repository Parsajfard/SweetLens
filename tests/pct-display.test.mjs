import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtPct } from '../src/ui/display.js';

test('lot 5 434 266: 14.72 of 14.77 ha shows 99.7%, not 100%', () => {
  assert.equal(fmtPct(14.722542699918703, 14.765465564933043), '99.7%');
});

test('100% only for the same value (allowing float noise from the polygon maths)', () => {
  assert.equal(fmtPct(14.765465564933043, 14.765465564933043), '100%');
  assert.equal(fmtPct(14.76546556496055, 14.765465564933043), '100%'); // real fully-flooded lot
  assert.equal(fmtPct(99.96, 100), '99.9%'); // would round to 100.0
  assert.equal(fmtPct(99.999, 100), '99.9%');
  assert.equal(fmtPct(100.5, 100), '99.9%'); // over the whole (not noise) is never shown as 100%+
});

test('0% only for nothing; tiny shares show at least 0.1%', () => {
  assert.equal(fmtPct(0, 14.8), '0%');
  assert.equal(fmtPct(0.004, 14.8), '0.1%');
});

test('one decimal from unrounded values; missing inputs → null', () => {
  assert.equal(fmtPct(62.773, 90.659), '69.2%');
  assert.equal(fmtPct(6.53, 90.659), '7.2%');
  assert.equal(fmtPct(null, 10), null);
  assert.equal(fmtPct(5, 0), null);
});
