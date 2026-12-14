import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseLotNumber } from '../src/api/cadastre.js';

test('lot numbers are normalised to the NO_LOT format', () => {
  assert.equal(normaliseLotNumber('4019828'), '4 019 828');
  assert.equal(normaliseLotNumber(' 4 019 828 '), '4 019 828');
  assert.equal(normaliseLotNumber('4-019-828'), '4 019 828');
  assert.equal(normaliseLotNumber('pc3196'), 'PC-03196');
  assert.equal(normaliseLotNumber('PC-03196'), 'PC-03196');
  assert.equal(normaliseLotNumber('123'), null);
  assert.equal(normaliseLotNumber('abc'), null);
});
