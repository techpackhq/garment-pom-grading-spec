import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CM_PER_INCH, IMPERIAL_GRID, parseMeasurement, formatImperial, formatMetric,
  inchToCm, cmToInch, imperialGridDeviation,
} from '../src/index.mjs';

test('decimal, mixed and signed fractions retain the original input', () => {
  for (const [raw, valueIn] of [
    [22, 22], ['22 1/2"', 22.5], ['23 3/8 in', 23.375], ['3/8', 0.375],
    ['-1/4', -0.25], ['-2 1/8"', -2.125], [' +.5 IN ', 0.5], ['0', 0],
    ['5/4', 1.25], [' 22.33 ', 22.33],
  ]) assert.deepEqual(parseMeasurement(raw), { raw, valueIn, unit: 'in' });
});

test('explicit units override the default without snapping to the imperial grid', () => {
  assert.deepEqual(parseMeasurement('57.2 cm'), { valueIn: 57.2 / 2.54, raw: '57.2 cm', unit: 'cm' });
  assert.equal(parseMeasurement(2.54, 'cm').valueIn, 1);
  assert.equal(parseMeasurement('1"','cm').valueIn, 1);
  assert.equal(parseMeasurement('2.54CM').valueIn, 1);
});

test('malformed or missing measurements are rejected without partial parsing', () => {
  for (const raw of [null, {}, false, undefined, NaN, Infinity, '', ' ', 'in', '"', '.',
    '1/0', '2 4/4', '5/8/2', '1 cm in', '--2', '3mm', '1e3', '23,5', '3..4', '12in extra']) {
    assert.equal(parseMeasurement(raw), null, String(raw));
  }
  assert.equal(parseMeasurement('15', 'ft'), null);
});

test('eighths reduce, carry and round symmetrically with no negative zero', () => {
  for (const [value, expected] of [
    [0,'0'], [28,'28'], [22.5,'22 1/2'], [0.375,'3/8'], [0.75,'3/4'],
    [1.99,'2'], [-0.02,'0'], [-0.0625,'-1/8'], [-22.875,'-22 7/8'],
  ]) assert.equal(formatImperial(value), expected);
  for (let i = -400; i <= 400; i++) assert.equal(parseMeasurement(formatImperial(i / 8)).valueIn, i / 8);
});

test('metric conversion uses the specified precision and direct rounding', () => {
  assert.equal(CM_PER_INCH, 2.54);
  assert.equal(formatMetric(22.5), '57.2');
  assert.equal(formatMetric(0), '0.0');
  assert.equal(formatMetric(-1), '-2.5');
  assert.equal(inchToCm(0.375, 4), 0.9525);
  assert.equal(cmToInch(25.4), 10);
  assert.throws(() => inchToCm(2, -1), RangeError);
  for (let i = -80; i < 480; i++) {
    const inches = i / 8;
    assert.equal(formatMetric(inches), (Math.round(inches * 25.4) / 10).toFixed(1));
    assert.equal(formatMetric(inches), inchToCm(inches).toFixed(1));
  }
});

test('deviation is measured from the nearest multiple of the supplied grid', () => {
  assert.equal(IMPERIAL_GRID, 0.125);
  assert.equal(imperialGridDeviation(-7.375), 0);
  assert.ok(Math.abs(imperialGridDeviation(22.33) - 0.045) < 1e-12);
  assert.equal(imperialGridDeviation(0.0625), 0.0625);
  assert.equal(imperialGridDeviation(0.0625, 0.0625), 0);
  assert.throws(() => imperialGridDeviation(1, 0), RangeError);
});
