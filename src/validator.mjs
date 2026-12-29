import { createRequire } from 'node:module';
import { CM_PER_INCH, IMPERIAL_GRID, formatImperial, imperialGridDeviation, inchToCm, parseMeasurement } from './units.mjs';
import { SIZES, BASE_SIZE_INDEX, gradeRow } from './grading.mjs';
import { parseCsv } from './csv.mjs';

const { toleranceBands: defaultBands } = createRequire(import.meta.url)('../spec/garment-pom-spec.json');
const fabrics = ['knit', 'woven'];
const zones = ['major_body', 'length', 'sleeve', 'shoulder', 'opening_minor', 'rib_trim', 'waist_hip', 'rise_crotch', 'inseam'];
const eps = 1e-10;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function report(rowCount, issues) {
  const warningCount = issues.filter(issue => issue.severity === 'warning').length;
  const errorCount = issues.length - warningCount;
  return { valid: errorCount === 0, summary: { rowCount, errorCount, warningCount }, issues };
}

function error(code, message, details = {}) {
  return { severity: 'error', code, message, ...details };
}

function numberIn(value, unit) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const measurement = parseMeasurement(value, unit);
  if (!measurement || measurement.unit !== unit) return null;
  return unit === 'cm' ? measurement.valueIn * CM_PER_INCH : measurement.valueIn;
}

export function validateSpecRows(rows, {
  fabricClass, toleranceBands = defaultBands, maxImperialGridError = 0.005, maxMetricDriftCm = 0.15,
} = {}) {
  if (!Array.isArray(rows) || !rows.length) {
    return report(0, [error('MISSING_REQUIRED_FIELD', 'Supply at least one POM row.')]);
  }
  if (![maxImperialGridError, maxMetricDriftCm].every(n => Number.isFinite(n) && n >= 0)) {
    throw new RangeError('Validation limits must be finite and nonnegative.');
  }

  const issues = [];
  const seen = new Set();
  rows.forEach((item, index) => {
    const row = object(item) ? item : {};
    const garmentId = row.garmentId ?? row.garment_id ?? '';
    const pomCode = String(row.code ?? row.pomCode ?? row.pom_code ?? '').trim().toUpperCase();
    const fabric = fabricClass ?? row.fabricClass ?? row.fabric_class;
    const zone = typeof row.zone === 'string' ? row.zone.trim() : row.zone;
    function flag(code, field, message) {
      issues.push(error(code, message, { row: index + 1, garmentId, pomCode, field }));
    }
    if (!pomCode) flag('MISSING_REQUIRED_FIELD', 'code', 'A POM code is required.');
    else {
      const id = JSON.stringify([garmentId, pomCode]);
      if (seen.has(id)) flag('DUPLICATE_POM_CODE', 'code', 'Repeated POM code within this garment.');
      seen.add(id);
    }
    if (!fabrics.includes(fabric)) {
      flag(fabric ? 'INVALID_FABRIC_CLASS' : 'MISSING_REQUIRED_FIELD', 'fabricClass', 'Specify knit or woven.');
    }
    const bands = toleranceBands?.[fabric];
    const band = zone && bands && Object.hasOwn(bands, zone) ? bands[zone] : undefined;
    if (zone && !band && fabrics.includes(fabric)) {
      flag('INVALID_ZONE', 'zone', 'Unknown tolerance zone.');
    }

    function read(field, raw, unit = 'in') {
      if (raw == null || (typeof raw === 'string' && !raw.trim())) {
        flag('MISSING_REQUIRED_FIELD', field, 'A measurement is required.');
        return null;
      }
      const number = numberIn(raw, unit);
      if (number === null) {
        flag('INVALID_MEASUREMENT', field, 'Expected a finite measurement in ' + unit + '.');
      } else if (unit === 'in') {
        const grid = field === 'tolIn' && number <= 0.125 ? 0.0625 : IMPERIAL_GRID;
        if (imperialGridDeviation(number, grid) > maxImperialGridError + eps) {
          flag('IMPERIAL_FRACTION_DRIFT', field, number + ' in falls off the ' + grid + ' in grid.');
        }
      }
      return number;
    }
    const base = read('baseMIn', row.baseMIn ?? row.base_m_in);
    const grade = read('gradeIn', row.gradeIn ?? row.grade_in);
    const tol = read('tolIn', row.tolIn ?? row.tol_in);
    if (base !== null && base <= 0) flag('INVALID_MEASUREMENT', 'baseMIn', 'Base M must be positive.');
    if (grade < 0) flag('NEGATIVE_GRADE_RULE', 'gradeIn', 'Grade cannot be negative.');
    const min = Math.max(0.0625, band?.minTolIn ?? 0);
    const max = band?.maxTolIn ?? (fabric === 'woven' ? 0.5 : 0.75);
    if (tol !== null && tol < min) {
      flag('INVALID_TOLERANCE', 'tolIn', 'Tolerance must be at least ' + min + ' in.');
    }
    if (tol > max) {
      flag('EXCESSIVE_TOLERANCE', 'tolIn', 'Tolerance exceeds the ' + max + ' in ceiling.');
    }
    for (const [key, column, value] of [
      ['baseMCm', 'base_m_cm', base], ['gradeCm', 'grade_cm', grade], ['tolCm', 'tol_cm', tol],
    ]) {
      if (!Object.hasOwn(row, key) && !Object.hasOwn(row, column)) continue;
      const metric = read(key, row[key] ?? row[column], 'cm');
      if (metric !== null && value !== null && Math.abs(metric - value * CM_PER_INCH) > maxMetricDriftCm + eps) {
        flag('METRIC_CONVERSION_MISMATCH', key, 'Expected ' + inchToCm(value) + ' cm from the inch value.');
      }
    }

    const overrides = object(row.manualOverrides) ? row.manualOverrides : {};
    const manual = new Set();
    for (const [size, value] of Object.entries(overrides)) {
      if (!SIZES.includes(size) || !Number.isFinite(value)) {
        flag('INVALID_MANUAL_OVERRIDE', size, 'Specify an XS-XXL size and a finite inch value.');
      }
    }
    const values = SIZES.map(size => {
      const value = read(size, row.gradedIn?.[size] ?? row[size.toLowerCase() + '_in'] ?? row[size]);
      if (value !== null && value <= 0) flag('INVALID_MEASUREMENT', size, 'Size targets must be positive.');
      if (Object.hasOwn(overrides, size)) {
        if (value === overrides[size] && Number.isFinite(value)) manual.add(size);
        else flag('INVALID_MANUAL_OVERRIDE', size, 'Target differs from its manual override.');
      }
      return value;
    });
    const medium = values[BASE_SIZE_INDEX];
    if (base !== null && medium !== null && !manual.has('M') && Math.abs(medium - base) > eps) {
      flag('BASE_SIZE_MISMATCH', 'M', 'Size M differs from the declared base.');
    }
    // An override belongs to one size. It must not move the rest of a fixed run.
    if (grade === 0 && base !== null) {
      values.forEach((value, i) => {
        if (value !== null && !manual.has(SIZES[i]) && Math.abs(value - base) > eps) {
          flag('NON_MONOTONIC_SIZE_JUMP', SIZES[i], 'A fixed target must match base M or have a manual override.');
        }
      });
    }
    for (let i = 1; i < SIZES.length; i++) {
      if (values[i] === null || values[i - 1] === null || grade === null) continue;
      const step = values[i] - values[i - 1];
      const manualStep = manual.has(SIZES[i]) || manual.has(SIZES[i - 1]);
      const pair = SIZES[i - 1] + ' to ' + SIZES[i];
      if (grade > 0 && step <= 0) {
        flag('NON_MONOTONIC_SIZE_JUMP', SIZES[i], pair + ' must increase.');
      }
      if (!manualStep && Math.abs(step - grade) > 0.01 + eps) {
        flag('GRADE_STEP_MISMATCH', SIZES[i], pair + ' changes by ' + Number(step.toFixed(6)) + ' in. Expected ' + grade + ' in.');
      }
    }
  });
  return report(rows.length, issues);
}

export function validateCsvSpec(csvText, options) {
  let records;
  try {
    records = parseCsv(csvText);
  } catch (cause) {
    return report(0, [error('INVALID_CSV', cause.message)]);
  }
  return validateSpecRows(records, options);
}

const benchmarkHeaders = 'garment_id,fabric_class,pom_code,pom_name,zone,view,base_m_in,grade_in,tol_in,xs_in,s_in,m_in,l_in,xl_in,xxl_in,base_m_cm,grade_cm,tol_cm';
const matrixHeaders = 'fabric_class,zone,zone_label,default_tol_in,default_tol_fraction,max_tol_in,default_tol_cm,max_tol_cm,qc_note';

function compareCsv(text, headers, expected, file, issues) {
  if (text === undefined) return;
  let records;
  try {
    records = parseCsv(text);
  } catch (cause) {
    issues.push(error('INVALID_CSV', file + ' ' + cause.message));
    return;
  }
  if (!records.length || Object.keys(records[0]).join(',') !== headers || records.length !== expected.length) {
    issues.push(error('CSV_STRUCTURE_MISMATCH', file + ' has incorrect columns or row count.'));
    return;
  }
  const keys = headers.split(',');
  records.forEach((record, i) => {
    keys.forEach((key, j) => {
      if (record[key] !== String(expected[i][j])) {
        issues.push(error('CSV_VALUE_MISMATCH', file + ' differs from the specification.', { row: i + 1, field: key }));
      }
    });
  });
}

export function validateSpecBundle(bundle, { benchmarksCsvText, toleranceCsvText } = {}) {
  if (!object(bundle)) return report(0, [error('INVALID_BUNDLE', 'Expected a specification object.')]);
  const issues = [];
  const rows = [];
  const benchmarks = [];
  const matrix = [];
  function verify(ok, field) {
    if (!ok) issues.push(error('INVALID_BUNDLE', 'Missing or inconsistent specification data.', { field }));
  }
  const { sizes, units, toleranceBands, fitShifts, stitchStandards, garments } = bundle;
  verify(bundle.schemaVersion === '1.0.0' && /^\d{4}-\d{2}-\d{2}$/.test(bundle.updatedAt), 'version/date');
  verify(JSON.stringify(sizes) === JSON.stringify(SIZES) && bundle.baseSize === 'M', 'sizes');
  verify(units?.imperialGridInches === IMPERIAL_GRID && units.cmPerInch === CM_PER_INCH && units.metricDecimals === 1, 'units');

  for (const fabric of fabrics) {
    const bands = toleranceBands?.[fabric];
    verify(object(bands) && Object.keys(bands).length === zones.length, fabric);
    for (const zone of zones) {
      const b = bands?.[zone];
      const field = fabric + '.' + zone;
      if (!object(b)) {
        verify(false, field);
        continue;
      }
      const { zoneLabel, minTolIn, defaultTolIn, maxTolIn, defaultTolCm, maxTolCm, qcNote } = b;
      verify(nonempty(zoneLabel) && nonempty(qcNote) &&
        [minTolIn, defaultTolIn, maxTolIn].every(Number.isFinite) &&
        minTolIn >= 0.0625 && minTolIn <= defaultTolIn && defaultTolIn <= maxTolIn &&
        defaultTolCm === inchToCm(defaultTolIn) && maxTolCm === inchToCm(maxTolIn), field);
      matrix.push([fabric, zone, zoneLabel, defaultTolIn, formatImperial(defaultTolIn), maxTolIn, defaultTolCm, maxTolCm, qcNote]);
    }
  }
  for (const fit of ['regular', 'oversized', 'slim']) {
    for (const key of ['chest', 'length', 'sleeve', 'shoulder', 'hem', 'waist', 'hip', 'thigh', 'knee']) {
      const shift = fitShifts?.[fit]?.[key];
      verify(Number.isFinite(shift) && imperialGridDeviation(shift) === 0 && (fit !== 'regular' || shift === 0), fit + '.' + key);
    }
  }
  verify(Array.isArray(stitchStandards) && stitchStandards.length === 4 &&
    ['ISO 406', 'ISO 514', 'ISO 301', 'ISO 401'].every(code => stitchStandards.some(s =>
      s?.code === code && [s.name, s.spi, s.application].every(nonempty))), 'stitchStandards');

  const ids = ['tee', 'hoodie', 'crewneck', 'woven-trouser'];
  verify(Array.isArray(garments) && garments.length === ids.length &&
    ids.every(id => garments.some(g => g?.id === id)), 'garments');
  for (const g of Array.isArray(garments) ? garments : []) {
    if (!object(g) || !Array.isArray(g.poms)) {
      verify(false, 'garment.poms');
      continue;
    }
    verify([g.name, g.styleCode, g.defaultFabric, g.defaultSeamSpec, g.washCondition].every(nonempty) &&
      g.fabricClass === (g.id === 'woven-trouser' ? 'woven' : 'knit'), g.id);
    verify(g.poms.length === 8 && g.poms.map(p => p?.code).join('') === 'ABCDEFGH', g.id + '.poms');
    for (const pom of g.poms) {
      const p = object(pom) ? pom : {};
      const field = g.id + '.' + p.code;
      rows.push({ ...p, garmentId: g.id, fabricClass: g.fabricClass });
      verify([p.name, p.key, p.measureMethod].every(nonempty) && zones.includes(p.zone) &&
        ['front', 'back'].includes(p.view), field);
      const { baseMIn, gradeIn, tolIn, gradedIn, gradedCm } = p;
      if (![baseMIn, gradeIn, tolIn].every(Number.isFinite)) {
        verify(false, field + '.inches');
        continue;
      }
      verify(p.baseMCm === inchToCm(baseMIn) && p.gradeCm === inchToCm(gradeIn) && p.tolCm === inchToCm(tolIn), field + '.metric');
      const calculated = gradeRow({ baseMIn, gradeIn });
      for (const size of SIZES) {
        verify(gradedIn?.[size] === calculated[size] && gradedCm?.[size] === inchToCm(calculated[size]), field + '.' + size);
      }
      benchmarks.push([g.id, g.fabricClass, p.code, p.name, p.zone, p.view, baseMIn, gradeIn, tolIn,
        ...SIZES.map(s => gradedIn?.[s]), p.baseMCm, p.gradeCm, p.tolCm]);
    }
  }
  issues.push(...validateSpecRows(rows, { toleranceBands }).issues);
  compareCsv(benchmarksCsvText, benchmarkHeaders, benchmarks, 'Benchmarks CSV', issues);
  compareCsv(toleranceCsvText, matrixHeaders, matrix, 'Tolerance CSV', issues);
  return report(rows.length, issues);
}
