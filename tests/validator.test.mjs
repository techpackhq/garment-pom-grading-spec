import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, gradeRow, validateCsvSpec, validateSpecRows } from '../src/index.mjs';

const sample = changes => ({
  code: 'A', garmentId: 'tee', fabricClass: 'knit', zone: 'major_body',
  baseMIn: 22.5, gradeIn: 1, tolIn: 0.5,
  gradedIn: gradeRow({ baseMIn: 22.5, gradeIn: 1 }), ...changes,
});
const codes = (changes, options) => validateSpecRows([sample(changes)], options).issues.map(i => i.code);
const has = (changes, code, options) => assert.ok(codes(changes, options).includes(code), code);

test('CSV preserves commas, embedded newlines, inch marks, spaces and empty fields', () => {
  assert.deepEqual(parseCsv('\uFEFFname,note,empty\r\n"Chest width, 1"" below armhole","a\r\nb",\r\nabc, flat ,\r\n\r\n'), [
    { name: 'Chest width, 1" below armhole', note: 'a\r\nb', empty: '' },
    { name: 'abc', note: ' flat ', empty: '' },
  ]);
  assert.deepEqual(parseCsv('key,value\n"A","""quoted"""\n'), [{ key: 'A', value: '"quoted"' }]);
  assert.deepEqual(parseCsv(''), []);
});

test('bad quotes, duplicate headers and inconsistent record lengths fail closed', () => {
  for (const text of ['x\n"a', 'x\na"b', 'x\n"a"b', 'x,x\n1,2', 'x,\n1,2', 'a,b\n1', 'a\n1,2']) {
    assert.throws(() => parseCsv(text), SyntaxError);
    assert.equal(validateCsvSpec(text).issues[0].code, 'INVALID_CSV');
  }
  assert.equal(validateCsvSpec('a,b\n').valid, false);
});

test('a flat chart can use fractional inch fields and an explicit fabric option', () => {
  const chart = 'pom_code,base_m_in,grade_in,tol_in,xs_in,s_in,m_in,l_in,xl_in,xxl_in\n' +
    'A,22 1/2,1,1/2,20.5,21.5,22.5,23.5,24.5,25.5';
  assert.equal(validateCsvSpec(chart, { fabricClass: 'woven' }).valid, true);
  assert.equal(validateCsvSpec(chart).valid, false);
  assert.equal(validateCsvSpec(chart.replace('1/2,1,1/2', '1/2,1,3/4'), { fabricClass: 'woven' }).valid, false);
});

test('positive grade catches flat duplicates, reversals and uneven steps', () => {
  for (const L of [22.5, 22.375]) {
    const gradedIn = { ...sample().gradedIn, L };
    has({ gradedIn }, 'NON_MONOTONIC_SIZE_JUMP');
    has({ gradedIn }, 'GRADE_STEP_MISMATCH');
  }
  assert.deepEqual(codes({ gradedIn: { ...sample().gradedIn, L: 23.625 } }),
    ['GRADE_STEP_MISMATCH', 'GRADE_STEP_MISMATCH']);
  has({ gradeIn: -0.125 }, 'NEGATIVE_GRADE_RULE');
});

test('fixed measurements can change only at an explicit, matching manual override', () => {
  const gradeIn = 0;
  const gradedIn = gradeRow({ baseMIn: 22.5, gradeIn });
  assert.deepEqual(codes({ gradeIn, gradedIn }), []);
  gradedIn.XL = 22.625;
  has({ gradeIn, gradedIn }, 'NON_MONOTONIC_SIZE_JUMP');
  has({ gradeIn, gradedIn, manualOverrides: { XL: 22.875 } }, 'INVALID_MANUAL_OVERRIDE');
  assert.deepEqual(codes({ gradeIn, gradedIn, manualOverrides: { XL: 22.625 } }), []);
  gradedIn.XXL = 22.625;
  has({ gradeIn, gradedIn, manualOverrides: { XL: 22.625 } }, 'NON_MONOTONIC_SIZE_JUMP');
});

test('a sixteenth is allowed only for small tolerances', () => {
  for (const tolIn of [0, -0.125, 0.05]) has({ tolIn }, 'INVALID_TOLERANCE');
  for (const tolIn of [0.125, 0.0625]) assert.deepEqual(codes({ tolIn }), []);
  for (const changes of [{ tolIn: 0.1875 }, { gradeIn: 0.0625 }, { baseMIn: 22.33 },
    { gradedIn: { ...sample().gradedIn, S: 21.49 } }]) has(changes, 'IMPERIAL_FRACTION_DRIFT');
});

test('fabric-specific ceilings, missing zones and optional limits', () => {
  assert.deepEqual(codes({ tolIn: 0.75, zone: '' }), []);
  has({ tolIn: 0.875, zone: null }, 'EXCESSIVE_TOLERANCE');
  has({ tolIn: 0.625, zone: undefined }, 'EXCESSIVE_TOLERANCE', { fabricClass: 'woven' });
  has({ zone: 'opening_minor', tolIn: 0.375 }, 'EXCESSIVE_TOLERANCE', { fabricClass: 'woven' });
  assert.deepEqual(codes({ zone: 'opening_minor', tolIn: 0.375 }), []);
  has({ zone: 'unknown' }, 'INVALID_ZONE');
  has({ fabricClass: 'other' }, 'INVALID_FABRIC_CLASS');
  has({}, 'EXCESSIVE_TOLERANCE', { toleranceBands: { knit: { major_body: { maxTolIn: 0.375 } } } });
});

test('grid, metric and step limits are inclusive and independent', () => {
  assert.deepEqual(codes({ gradeIn: 1.005, baseMCm: 57.3 }), []);
  has({ gradeIn: 1.006 }, 'IMPERIAL_FRACTION_DRIFT');
  assert.deepEqual(codes({ gradeIn: 1.01 }, { maxImperialGridError: 0.01 }), []);
  has({ gradeIn: 1.011 }, 'GRADE_STEP_MISMATCH', { maxImperialGridError: 0.02 });
  for (const changes of [{ baseMCm: 57.301 }, { gradeCm: 2.7 }, { tolCm: 1.1 }]) {
    has(changes, 'METRIC_CONVERSION_MISMATCH');
    assert.deepEqual(codes(changes, { maxMetricDriftCm: 0.2 }), []);
  }
  assert.throws(() => codes({}, { maxMetricDriftCm: NaN }), RangeError);
});

test('missing, nonnumeric and inconsistent fields cannot silently validate', () => {
  for (const changes of [{ code: '' }, { baseMIn: null }, { gradeIn: '' }, { tolIn: ' ' },
    { gradeCm: '' }, { gradedIn: { ...sample().gradedIn, XXL: undefined } }]) {
    has(changes, 'MISSING_REQUIRED_FIELD');
  }
  for (const changes of [{ baseMIn: '22cm' }, { tolIn: NaN }, { gradeIn: true }, { baseMCm: 'abc' }]) {
    has(changes, 'INVALID_MEASUREMENT');
  }
  has({ baseMIn: 23 }, 'BASE_SIZE_MISMATCH');
  assert.equal(validateSpecRows([null]).valid, false);
  assert.equal(validateSpecRows([]).valid, false);
});

test('codes are unique per garment and diagnostics identify the offending record', () => {
  assert.equal(validateSpecRows([sample(), sample({ garmentId: 'hoodie' })]).valid, true);
  const result = validateSpecRows([sample(), sample({ code: ' a ' })]);
  assert.deepEqual(result.summary, { rowCount: 2, errorCount: 1, warningCount: 0 });
  assert.equal(result.issues[0].code, 'DUPLICATE_POM_CODE');
  assert.equal(result.issues[0].row, 2);
  assert.equal(result.issues[0].pomCode, 'A');
});
