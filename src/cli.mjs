#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  SIZES, formatImperial, formatMetric, gradeGarment, parseMeasurement,
  validateCsvSpec, validateSpecBundle, validateSpecRows,
} from './index.mjs';

const specUrl = new URL('../spec/garment-pom-spec.json', import.meta.url);
const read = path => readFileSync(path, 'utf8');
const help = `TechPack HQ | Garment POM reference
  pom-spec grade --garment <tee|hoodie|crewneck|woven-trouser> [--fit regular|oversized|slim] [--unit in|cm]
  pom-spec validate <file.csv|file.json> [--fabric knit|woven] [--json]
  pom-spec convert <measurement> [--to cm|in]
  pom-spec validate-bundle [./spec/garment-pom-spec.json]
  pom-spec --help

Quote mixed fractions, for example "22 1/2 in". A bare number means inches.
Specs and tolerances are factory RFQ baselines. Verify on a physical fit sample before bulk production.`;

function printReport(result, json) {
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    const { rowCount, errorCount, warningCount } = result.summary;
    console.log(`${result.valid ? 'PASS' : 'FAIL'} | ${rowCount} rows | ${errorCount} errors | ${warningCount} warnings`);
    for (const { code, row, garmentId, pomCode, field, message } of result.issues) {
      console.log([code, row && 'row ' + row, garmentId, pomCode, field, message].filter(Boolean).join(' | '));
    }
  }
  if (!result.valid) process.exitCode = 1;
}

function validateFile(path, fabricClass) {
  const text = read(path);
  const extension = extname(path).toLowerCase();
  if (extension === '.csv') return validateCsvSpec(text, { fabricClass });
  if (extension !== '.json') throw new Error('Use a .csv or .json file.');
  const data = JSON.parse(text);
  if (data?.garments) {
    if (fabricClass) throw new Error('Bundle validation uses the fabric class of each style.');
    return validateSpecBundle(data);
  }
  return validateSpecRows(data?.rows ?? data?.poms ?? data, {
    fabricClass: fabricClass ?? data?.fabricClass,
  });
}

function main([command, ...args]) {
  if (!command || command === '--help' || command === '-h' || args.includes('--help')) {
    console.log(help);
    return;
  }
  const commands = {
    grade: ['garment', 'fit', 'unit'],
    validate: ['fabric', 'json'],
    'validate-bundle': [],
    convert: ['to'],
  };
  if (!Object.hasOwn(commands, command)) throw new Error('Unknown command. See --help.');
  const options = Object.fromEntries(commands[command].map(key =>
    [key, { type: key === 'json' ? 'boolean' : 'string' }]));
  // A negative measurement is a positional value, even when followed by --to.
  const negative = command === 'convert' && /^-[\d.]/.test(args[0]) ? args.shift() : undefined;
  const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
  if (negative) positionals.unshift(negative);
  if (positionals.length > 1 || (command === 'grade' && positionals.length) ||
      (['convert', 'validate'].includes(command) && positionals.length !== 1)) {
    throw new Error('Incorrect number of arguments. See --help.');
  }
  const [input] = positionals;

  if (command === 'convert') {
    const parsed = parseMeasurement(input);
    if (!parsed) throw new Error('Invalid measurement.');
    const to = values.to ?? (parsed.unit === 'cm' ? 'in' : 'cm');
    if (!['cm', 'in'].includes(to)) throw new Error('Use --to cm or --to in.');
    console.log((to === 'cm' ? formatMetric : formatImperial)(parsed.valueIn) + ' ' + to);
  } else if (command === 'grade') {
    const spec = JSON.parse(read(specUrl));
    const garment = spec.garments.find(g => g.id === values.garment);
    if (!garment) throw new Error('Specify a listed --garment. See --help.');
    const { fit = 'regular', unit = 'in' } = values;
    const rows = gradeGarment(garment, { fit, fitShifts: spec.fitShifts, unit });
    const format = unit === 'cm' ? formatMetric : formatImperial;
    console.log([garment.name, fit, unit].join(' | '));
    console.log(['POM', ...SIZES, 'Grade', '+/-', 'Measurement'].join('\t'));
    for (const p of rows) {
      console.log([p.code, ...SIZES.map(s => format(p.gradedIn[s])), format(p.gradeIn), format(p.tolIn), p.name].join('\t'));
    }
    console.log(spec.notice);
  } else if (command === 'validate') {
    if (values.fabric !== undefined && !['knit', 'woven'].includes(values.fabric)) {
      throw new Error('Use --fabric knit or --fabric woven.');
    }
    printReport(validateFile(input, values.fabric), values.json);
  } else {
    const sibling = name => input ? join(dirname(input), name) : new URL(name, specUrl);
    const result = validateSpecBundle(JSON.parse(read(input ?? specUrl)), {
      benchmarksCsvText: read(sibling('garment-pom-benchmarks.csv')),
      toleranceCsvText: read(sibling('tolerance-matrix.csv')),
    });
    printReport(result);
  }
}

try {
  main(process.argv.slice(2));
} catch (cause) {
  const message = cause.path ? 'Cannot read input file (' + cause.code + ').' : cause.message;
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ valid: false, summary: { rowCount: 0, errorCount: 1, warningCount: 0 },
      issues: [{ severity: 'error', code: 'INPUT_ERROR', message }] }));
  } else console.error('pom-spec: ' + message);
  process.exitCode = 2;
}
