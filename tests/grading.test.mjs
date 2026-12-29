import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIZES, BASE_SIZE_INDEX, gradeRow, gradeGarment, checkSampleMeasurement, validateSpecRows } from '../src/index.mjs';

const { garments, fitShifts } = JSON.parse(readFileSync(new URL('../spec/garment-pom-spec.json', import.meta.url)));
const [tee, hoodie, crew, trouser] = garments;

test('size run centers on M and avoids cumulative decimal errors', () => {
  assert.deepEqual(SIZES, ['XS','S','M','L','XL','XXL']);
  assert.equal(BASE_SIZE_INDEX, 2);
  assert.deepEqual(gradeRow({ baseMIn: 22.5, gradeIn: 1 }),
    { XS: 20.5, S: 21.5, M: 22.5, L: 23.5, XL: 24.5, XXL: 25.5 });
  assert.equal(gradeRow({ baseMIn: 1.1, gradeIn: 0.1 }).L, 1.2);
});

test('manual overrides affect only named sizes and preserve zero values', () => {
  const manualOverrides = { XS: 0, XL: 3 };
  assert.deepEqual(gradeRow({ baseMIn: 2.5, gradeIn: 0, manualOverrides }),
    { XS: 0, S: 2.5, M: 2.5, L: 2.5, XL: 3, XXL: 2.5 });
  assert.throws(() => gradeRow({ baseMIn: 3, gradeIn: 1, manualOverrides: { XXS: 1 } }));
  assert.throws(() => gradeRow({ baseMIn: 3, gradeIn: NaN }));
});

test('fixed trim and inseams stay fixed across all three fit blocks', () => {
  for (const g of [hoodie, crew, trouser]) {
    for (const fit of Object.keys(fitShifts)) {
      const trim = gradeGarment(g, { fit })[7];
      assert.deepEqual(Object.values(trim.gradedIn), Array(6).fill(g.poms[7].baseMIn));
    }
  }
});

test('a fit shift changes the base once and keeps grading and tolerance intact', () => {
  const original = structuredClone(tee);
  const rows = gradeGarment(tee, { fit: 'oversized', fitShifts, unit: 'cm' });
  assert.equal(rows[0].baseMIn, 24.5);
  assert.equal(rows[0].gradeIn, 1);
  assert.equal(rows[0].tolIn, 0.5);
  assert.equal(rows[0].gradedIn.XL, 26.5);
  assert.equal(rows[0].values.XL, 67.3);
  assert.equal(rows[5].baseMIn, 7.5);
  assert.deepEqual(tee, original);
  assert.equal(gradeGarment(trouser, { fit: 'slim' })[0].values.M, 15.5);
  assert.throws(() => gradeGarment(tee, { fit: 'other' }), RangeError);
  assert.throws(() => gradeGarment(tee, { unit: 'ft' }), RangeError);
});

test('graded rows keep their garment and fabric when auditing a mixed chart', () => {
  for (const fit of Object.keys(fitShifts)) {
    const rows = garments.flatMap(g => gradeGarment(g, { fit }));
    assert.deepEqual(validateSpecRows(rows).summary, { rowCount: 32, errorCount: 0, warningCount: 0 });
  }
});

test('each metric target is converted from its own graded inch target', () => {
  for (const g of garments) {
    for (const r of gradeGarment(g)) {
      for (const size of SIZES) assert.equal(r.gradedCm[size], Math.round(r.gradedIn[size] * 25.4) / 10);
    }
  }
});

test('QC includes both limits and rejects even a small excursion beyond either limit', () => {
  const check = actualIn => checkSampleMeasurement({ targetIn: 22.5, tolIn: 0.5, actualIn });
  assert.deepEqual(check(22), { pass: true, status: 'PASS', deltaIn: -0.5, deltaCm: -1.27, minIn: 22, maxIn: 23 });
  assert.equal(check(23).pass, true);
  assert.equal(check(23.00001).status, 'FAIL');
  assert.equal(check(21.99999).pass, false);
  assert.equal(check(22.625).deltaCm, 0.3175);
  assert.throws(() => check(NaN), RangeError);
  assert.throws(() => checkSampleMeasurement({ targetIn: 4, tolIn: -1, actualIn: 4 }), RangeError);
});
