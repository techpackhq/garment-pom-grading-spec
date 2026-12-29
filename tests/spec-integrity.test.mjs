import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseCsv, validateCsvSpec, validateSpecBundle, gradeGarment } from '../src/index.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const spec = JSON.parse(read('spec/garment-pom-spec.json'));
const benchmarksCsvText = read('spec/garment-pom-benchmarks.csv');
const toleranceCsvText = read('spec/tolerance-matrix.csv');
const files = { benchmarksCsvText, toleranceCsvText };
const pass = 'spec/sample-audit-pass.csv';
const fail = 'spec/sample-audit-fail.csv';
const expectedFailures = [
  'NON_MONOTONIC_SIZE_JUMP', 'GRADE_STEP_MISMATCH', 'EXCESSIVE_TOLERANCE',
  'IMPERIAL_FRACTION_DRIFT', 'METRIC_CONVERSION_MISMATCH',
];

function cli(status, ...args) {
  const result = spawnSync(process.execPath, ['src/cli.mjs', ...args], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stdout + result.stderr);
  return result.stdout + result.stderr;
}

test('package entry points work without installed packages', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, '@techpackhq/garment-pom-grading-spec');
  assert.equal(pkg.version, spec.schemaVersion);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.exports['.'], './src/index.mjs');
  assert.equal(pkg.bin['pom-spec'], './src/cli.mjs');
  assert.equal(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length, 0);
  assert.match(read('LICENSE'), /Copyright \(c\) 2026 TechPack HQ/);
});

test('all 32 approved base, increment and tolerance triples are preserved in eighths', () => {
  const triples = {
    tee: [[180,8,4],[220,8,4],[72,3,3],[62,3,2],[172,8,3],[60,2,2],[30,1,1],[180,8,4]],
    hoodie: [[188,8,4],[224,8,4],[188,4,4],[164,8,4],[184,8,3],[112,2,2],[30,2,1],[22,0,1]],
    crewneck: [[184,8,4],[220,8,4],[186,4,4],[158,8,4],[176,8,3],[62,2,2],[29,2,1],[20,0,1]],
    'woven-trouser': [[128,8,3],[168,8,4],[90,3,2],[122,4,2],[102,4,3],[74,3,2],[66,2,2],[248,0,4]],
  };
  assert.equal(spec.updatedAt, '2026-12-28');
  assert.deepEqual(spec.garments.map(g => g.id), Object.keys(triples));
  for (const garment of spec.garments) {
    assert.deepEqual(garment.poms.map(p => [p.baseMIn * 8, p.gradeIn * 8, p.tolIn * 8]), triples[garment.id]);
    for (const row of garment.poms) {
      const inches = [-2,-1,0,1,2,3].map(i => row.baseMIn + i * row.gradeIn);
      assert.deepEqual(Object.values(row.gradedIn), inches);
      assert.deepEqual(Object.values(row.gradedCm), inches.map(n => Math.round(n * 25.4) / 10));
    }
  }
});

test('the complete JSON and both ordered CSV projections agree exactly', () => {
  const result = validateSpecBundle(spec, files);
  assert.deepEqual(result, { valid: true, summary: { rowCount: 32, errorCount: 0, warningCount: 0 }, issues: [] });
  assert.equal(parseCsv(benchmarksCsvText).length, 32);
  assert.equal(parseCsv(benchmarksCsvText)[0].pom_name, 'Chest width, 1" below armhole');
  assert.equal(parseCsv(toleranceCsvText).length, 18);
  assert.equal(validateCsvSpec(benchmarksCsvText).valid, true);
  for (const garment of spec.garments) {
    for (const fit of Object.keys(spec.fitShifts)) {
      const rows = gradeGarment(garment, { fit });
      assert.equal(rows.length, 8);
      for (const row of rows) assert.ok(Object.values(row.gradedIn).every(n => n > 0 && Number.isInteger(n * 8)));
    }
  }
});

test('tampered metadata, targets, bands and missing rows are rejected without the CSVs', () => {
  for (const change of [
    b => { b.garments[2].poms[1].gradedCm.XXL += 0.1; },
    b => { b.garments[0].poms[0].gradedIn.S += 0.001; },
    b => { b.garments[0].poms[0].gradeCm += 0.01; },
    b => { b.garments[1].poms.pop(); },
    b => { b.garments[1].poms[1].view = 'left'; },
    b => { b.garments[1].poms[0].measureMethod = ''; },
    b => { delete b.fitShifts.slim.hip; },
    b => { delete b.toleranceBands.knit.rib_trim; },
    b => { b.toleranceBands.woven.waist_hip.defaultTolCm = 0; },
    b => { b.stitchStandards.length = 0; },
    b => { b.units.cmPerInch = 2.5; },
  ]) {
    const copy = structuredClone(spec);
    change(copy);
    assert.equal(validateSpecBundle(copy).valid, false, change.toString());
  }
  for (const value of [null, {}, [], { garments: [null, { poms: [null] }] }]) {
    assert.equal(validateSpecBundle(value).valid, false);
  }
});

test('CSV comparison detects a changed cell, header, note, missing record or malformed file', () => {
  for (const changes of [
    { benchmarksCsvText: benchmarksCsvText.replace('22.5', '22.5001') },
    { benchmarksCsvText: benchmarksCsvText.replace('pom_name', 'name') },
    { toleranceCsvText: toleranceCsvText.replace('Smooth', 'Stretch') },
    { toleranceCsvText: toleranceCsvText.trim().split('\n').slice(0, -1).join('\n') },
    { toleranceCsvText: '"unclosed' },
  ]) assert.equal(validateSpecBundle(spec, { ...files, ...changes }).valid, false);
});

test('both factory sample files have eight rows with the expected outcomes', () => {
  const clean = validateCsvSpec(read(pass));
  const flawed = validateCsvSpec(read(fail));
  assert.deepEqual(clean.summary, { rowCount: 8, errorCount: 0, warningCount: 0 });
  assert.equal(flawed.summary.rowCount, 8);
  assert.equal(flawed.valid, false);
  assert.deepEqual(new Set(flawed.issues.map(issue => issue.code)), new Set(expectedFailures));
});

test('CLI validates CSV, JSON and bundle paths and provides machine-readable errors', () => {
  assert.match(cli(0, 'validate', pass, '--fabric', 'knit'), /PASS.*8 rows.*0 errors/);
  const bad = JSON.parse(cli(1, 'validate', fail, '--json'));
  assert.equal(bad.valid, false);
  for (const code of expectedFailures) assert.ok(bad.issues.some(issue => issue.code === code));
  assert.match(cli(0, 'validate', 'spec/garment-pom-spec.json'), /PASS.*32 rows/);
  assert.match(cli(0, 'validate-bundle'), /PASS.*32 rows/);
  assert.match(cli(0, 'validate-bundle', './spec/garment-pom-spec.json'), /PASS.*0 errors/);
  assert.equal(JSON.parse(cli(2, 'validate', 'missing.csv', '--json')).issues[0].code, 'INPUT_ERROR');
});

test('CLI supports fractions, fit blocks and both unit systems', () => {
  assert.match(cli(0, '--help'), /validate-bundle/);
  assert.match(cli(0, 'grade', '--garment', 'tee'), /20 1\/2\t21 1\/2\t22 1\/2/);
  assert.match(cli(0, 'grade', '--garment', 'hoodie', '--fit', 'oversized', '--unit', 'cm'), /59\.7\t62\.2\t64\.8/);
  assert.match(cli(0, 'grade', '--garment', 'woven-trouser', '--fit', 'slim'), /Woven Utility Trouser/);
  assert.equal(cli(0, 'convert', '22 1/2 in', '--to', 'cm').trim(), '57.2 cm');
  assert.equal(cli(0, 'convert', '57.2 cm', '--to', 'in').trim(), '22 1/2 in');
  assert.equal(cli(0, 'convert', '-1/4').trim(), '-0.6 cm');
  for (const args of [['grade'], ['convert','1/0'], ['validate'], ['grade','--garment','tee','--fit','other'], ['bad']]) {
    assert.match(cli(2, ...args), /pom-spec/);
  }
});

test('the offline sheet embeds the exact reference and the same numerical routines', () => {
  const html = read('docs/index.html');
  assert.equal(read('docs/.nojekyll'), '');
  const data = html.match(/<script type="application\/json" id="reference-data">([\s\S]+?)<\/script>/);
  assert.deepEqual(JSON.parse(data[1]), spec);
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
  for (const source of [read('src/units.mjs'), read('src/grading.mjs').split('export const SIZES')[1]]) {
    assert.ok(script.replaceAll('\r', '').includes(source.replaceAll('\r', '').replaceAll('export ', '').trim()));
  }
  assert.match(html, /@media print/);
  assert.match(script, /window\.print\(\)/);
  assert.match(html, /physical fit sample before bulk production/);
  assert.doesNotMatch(html, /<script[^>]*\bsrc=|<link\b|@import|fetch\(|XMLHttpRequest|sendBeacon|nofollow/i);
  for (const id of ['preset','base','grade','tol','actual','fabric','zone','size','strip','status','bands','seams']) {
    assert.equal(html.split('id="' + id + '"').length, 2);
  }
});

test('reference links use only the approved destinations', () => {
  const urls = [
    'https://techpackhq.com/',
    'https://techpackhq.com/tech-pack-template',
    'https://techpackhq.com/clothing-tech-pack',
    'https://techpackhq.com/tech-pack-example',
    'https://github.com/techpackhq/garment-pom-grading-spec',
  ];
  for (const path of ['docs/index.html', 'README.md']) {
    const text = read(path);
    const links = new Set(text.match(/https?:\/\/[^\s"')<>]+/g));
    const expected = path.endsWith('.md') ? [...urls, 'https://techpackhq.github.io/garment-pom-grading-spec/'] : urls;
    assert.deepEqual(links, new Set(expected));
    assert.match(text, /contact@techpackhq\.com/);
  }
});
