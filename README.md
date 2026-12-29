# Garment POM & Grading Specification

TechPack HQ's open apparel engineering kit defines eight points of measure (POM A-H) for each of four garments. It grades finished measurements from a size M base through XS-XXL, sets separate knit and woven tolerance bands, and checks factory charts for grading, fraction and unit errors. The reference sheet works offline. The Node.js library and command line require no third-party packages.

**These specs and tolerances are factory RFQ baselines. Verify them on a physical fit sample before bulk production.**

[Interactive reference sheet](https://techpackhq.github.io/garment-pom-grading-spec/) |
[Source repository](https://github.com/techpackhq/garment-pom-grading-spec) |
[AI Tech Pack Generator & Editable Spec Workbench](https://techpackhq.com/)

- [Free blank Excel and 6-page PDF tech pack template](https://techpackhq.com/tech-pack-template)
- [Factory format, GSM and ISO 4915 / ASTM D6193 guide](https://techpackhq.com/clothing-tech-pack)
- [Complete 6-sheet garment tech pack examples](https://techpackhq.com/tech-pack-example)

## Start with a sample

Open [the offline sheet](docs/index.html) in a browser. Select a garment, fit block and unit. Choose a POM letter to see the tape placement and measurement method, then select **Check this POM** to load the calculator. Choose the sample size and enter the measured value. Print the selected charts with **Print Reference Sheet**.

For a regular boxy T-shirt, POM A is 22 1/2 in at M with a 1 in grade and a tolerance of +/- 1/2 in. Size L targets 23 1/2 in. A flat chest width from 23 through 24 in passes this dimensional check. A 24 1/8 in sample is 1/8 in over the upper limit. A passing measurement alone does not establish fit or production approval.

## Repository layout

| File or directory | Contents |
| --- | --- |
| [spec/garment-pom-spec.json](spec/garment-pom-spec.json) | Measurement methods, fabric and seam callouts, wash conditions, fit shifts, grade runs and tolerance bands |
| [spec/garment-pom-benchmarks.csv](spec/garment-pom-benchmarks.csv) | All 32 POMs with inch runs and metric base, grade and tolerance |
| [spec/tolerance-matrix.csv](spec/tolerance-matrix.csv) | 18 fabric and zone combinations with QC notes |
| [Passing chart](spec/sample-audit-pass.csv) and [failing chart](spec/sample-audit-fail.csv) | Eight-row factory charts for a T-shirt and a woven trouser |
| [src/](src/) | ESM entry point, measurement utilities, grading, CSV parser, validator and CLI |
| [tests/](tests/) | Unit, bundle integrity, CLI and offline sheet checks |
| [docs/](docs/) | Self-contained reference sheet and empty GitHub Pages marker |
| [package.json](package.json) and [LICENSE](LICENSE) | Package entry points and MIT terms |

## POM A-H reference summary

POM letters are local to each style. Use the garment ID and letter together. Measure finished garments flat and relaxed after one wash and dry cycle per the proposed care label and 24 hours of flat recovery. Record the cycle settings. HPS means high point shoulder, where the neck seam meets the shoulder seam. Widths are flat measurements, not circumferences.

| POM | Boxy T-shirt | Pullover hoodie | Crewneck sweatshirt | Woven utility trouser |
| --- | --- | --- | --- | --- |
| A | Chest, 1" below armhole | Chest, 1" below armhole | Chest, 1" below armhole | Waist, aligned and flat |
| B | Body length from HPS | Body length from HPS | Body length from HPS | Low hip, 8" below waist |
| C | Sleeve from shoulder | Sleeve from shoulder | Sleeve from shoulder | Front rise with waistband |
| D | Sleeve opening | Relaxed hem width | Relaxed hem width | Back rise with waistband |
| E | Shoulder, point to point | Shoulder, point to point | Shoulder, point to point | Thigh, 1" below crotch |
| F | Neck, seam to seam | Hood height from neck seam | Neck, seam to seam | Knee, 13" below crotch |
| G | Front neck drop from HPS | Relaxed cuff opening | Relaxed cuff opening | Leg opening |
| H | Flat hem width | Hem rib height | Collar and hem rib height | Inseam to hem |

### Grade rules

Use size offsets of -2, -1, 0, 1, 2 and 3 for XS, S, M, L, XL and XXL. Add the fit shift to the base once, then apply the grade.

```text
target in inches = base M + fit shift + (size offset x grade)
```

Regular uses the original block. Oversized and slim apply the inch adjustments in `fitShifts` by measurement key. Unlisted keys stay unchanged. A zero grade keeps the rib height or inseam fixed. These shifts describe starting blocks for sampling. Confirm balance, ease and mobility in a fitting.

The inch grid is 1/8 in. Convert each finished target directly at 2.54 cm per inch, then round to 0.1 cm for display. Adding rounded metric increments across sizes can introduce drift. The calculator keeps exact inch presets when switching units. Enter an explicit unit to override the current input unit.

## Knit vs. woven tolerance bands

All entries are symmetric +/- deviations in inches. The POM-specific value takes precedence over the zone default and must stay within the ceiling. These are proposed factory limits for this kit. Agree on achievable limits with the factory for the selected fabric, finish and construction.

| Zone | Knit default | Knit max | Woven default | Woven max |
| --- | ---: | ---: | ---: | ---: |
| Major body widths | 1/2 | 3/4 | 3/8 | 1/2 |
| Body length | 1/2 | 3/4 | 3/8 | 1/2 |
| Sleeve length | 1/2 | 5/8 | 3/8 | 1/2 |
| Shoulder width | 3/8 | 1/2 | 1/4 | 3/8 |
| Small openings | 1/4 | 3/8 | 1/8 | 1/4 |
| Rib and trim | 1/8 | 1/4 | 1/8 | 1/4 |
| Waist and hip | 1/2 | 3/4 | 3/8 | 1/2 |
| Rise and crotch | 3/8 | 1/2 | 1/4 | 3/8 |
| Inseam | 1/2 | 3/4 | 1/2 | 1/2 |

The stitch table uses ISO 4915 and ASTM D6193 terminology. For a double-needle chainstitch operation, specify two parallel rows of 401. The proposed SPI ranges are starting settings. Confirm stitch density, seam strength, stretch and appearance on the actual fabric.

## Command line

Run from the repository root with Node.js 20 or later. No install step is required.

```sh
node src/cli.mjs --help
node src/cli.mjs grade --garment tee
node src/cli.mjs grade --garment hoodie --fit oversized --unit cm
node src/cli.mjs grade --garment woven-trouser --fit slim
node src/cli.mjs convert "22 1/2 in" --to cm
node src/cli.mjs convert "57.2 cm" --to in
node src/cli.mjs validate spec/sample-audit-pass.csv --fabric knit
node src/cli.mjs validate spec/garment-pom-spec.json
node src/cli.mjs validate-bundle ./spec/garment-pom-spec.json
```

The four garment IDs are `tee`, `hoodie`, `crewneck` and `woven-trouser`. The default fit is `regular`. A bare measurement is in inches. The conversions above print `57.2 cm` and `22 1/2 in`.

The following command intentionally exits with code 1. Its JSON report identifies the chart row, garment, POM, field and error code.

```sh
node src/cli.mjs validate spec/sample-audit-fail.csv --json
```

Exit code 0 means success, 1 means validation found issues and 2 means a command or input file could not be processed. The installed executable is `pom-spec`.

### Chart contract

- Use the benchmark CSV as the column template. Required measurement columns are `pom_code`, `base_m_in`, `grade_in`, `tol_in`, `xs_in`, `s_in`, `m_in`, `l_in`, `xl_in` and `xxl_in`. Supply `fabric_class` or specify `--fabric` to set it for the entire chart. Include `garment_id` when combining styles.
- Optional `base_m_cm`, `grade_cm` and `tol_cm` columns must contain values within 0.15 cm of the exact conversions. Quote fields containing commas, line breaks or inch marks. Double embedded quotes.
- A missing zone uses a 3/4 in knit or 1/2 in woven ceiling. Unknown zones fail validation. The minimum tolerance is 1/16 in. Tolerances up to 1/8 in may use sixteenths. Other inch values must be within 0.005 in of the eighth-inch grid.
- A positive grade requires strictly increasing targets. Adjacent steps must match the grade within 0.01 in. Size M must equal the base. In JSON, a matching numeric `manualOverrides` entry exempts the two adjoining steps from the step rule and allows a fixed point to vary. Positive grades still require increasing targets.
- JSON input can be an array of POM rows, an object with `rows` or `poms` and a fabric class, or a complete spec bundle. Use `validate-bundle` to check both sibling CSV projections as well.

## Node.js ESM API

Run this example as an ES module from the repository root.

```js
import { readFileSync } from 'node:fs';
import {
  gradeGarment, gradeRow, checkSampleMeasurement, parseMeasurement,
  formatImperial, validateCsvSpec, validateSpecRows,
} from './src/index.mjs';

const spec = JSON.parse(readFileSync('spec/garment-pom-spec.json', 'utf8'));
const tee = spec.garments.find(g => g.id === 'tee');
const rows = gradeGarment(tee, { fit: 'regular', fitShifts: spec.fitShifts, unit: 'in' });
const chest = rows.find(p => p.code === 'A');
const actualIn = parseMeasurement('24 1/8"').valueIn;

console.log(formatImperial(chest.gradedIn.L)); // 23 1/2
console.log(checkSampleMeasurement({
  targetIn: chest.gradedIn.L, tolIn: chest.tolIn, actualIn,
}).status); // FAIL
console.log(gradeRow({
  baseMIn: 31, gradeIn: 0, manualOverrides: { XXL: 31.5 },
}).XXL); // 31.5
console.log(validateSpecRows(rows, { fabricClass: tee.fabricClass }).valid); // true
console.log(validateCsvSpec(readFileSync('spec/sample-audit-pass.csv', 'utf8')).summary);
```

`gradeGarment` returns one row per POM. Each row includes `gradedIn`, `gradedCm` and `values` in the selected unit. QC returns a signed deviation, inclusive limits and a PASS or FAIL status. A validation report includes `valid`, `summary` and `issues`. Use `validateSpecBundle(spec, { benchmarksCsvText, toleranceCsvText })` for a full projection check.

## Verification

```sh
npm test
npm run validate
```

The tests cover measurements, CSV quoting, validation thresholds, fit shifts, QC boundaries, CLI exit codes and the embedded reference data. The bundle check recomputes all size targets and compares both CSVs in column and row order. Keep the embedded data and measurement routines in the offline sheet synchronized with the JSON and ESM files.

## License and contact

[MIT License](LICENSE) &copy; 2026 TechPack HQ. Contact [contact@techpackhq.com](mailto:contact@techpackhq.com).

All specs and tolerances are factory RFQ baselines. Verify them on a physical fit sample before bulk production.
