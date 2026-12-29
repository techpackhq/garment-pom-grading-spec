import { createRequire } from 'node:module';
import { inchToCm } from './units.mjs';

const { fitShifts: defaultShifts } = createRequire(import.meta.url)('../spec/garment-pom-spec.json');

export const SIZES = Object.freeze(['XS', 'S', 'M', 'L', 'XL', 'XXL']);
export const BASE_SIZE_INDEX = 2;

export function gradeRow({ baseMIn, gradeIn, manualOverrides = {} }) {
  if (!Number.isFinite(baseMIn) || !Number.isFinite(gradeIn)) {
    throw new TypeError('Base and grade must be finite numbers in inches.');
  }
  for (const [size, value] of Object.entries(manualOverrides)) {
    if (!SIZES.includes(size) || !Number.isFinite(value)) {
      throw new TypeError('Invalid manual override for ' + size + '.');
    }
  }
  return Object.fromEntries(SIZES.map((size, i) => {
    const target = baseMIn + (i - BASE_SIZE_INDEX) * gradeIn;
    const value = Object.hasOwn(manualOverrides, size) ? manualOverrides[size] : target;
    return [size, Number(value.toFixed(10))];
  }));
}

export function gradeGarment(garment, { fit = 'regular', fitShifts = defaultShifts, unit = 'in' } = {}) {
  if (!Object.hasOwn(fitShifts, fit)) throw new RangeError('Unknown fit block.');
  if (unit !== 'in' && unit !== 'cm') throw new RangeError('Unknown unit.');
  const shifts = fitShifts[fit];
  return garment.poms.map(pom => {
    const shift = Object.hasOwn(shifts, pom.key) ? shifts[pom.key] : 0;
    const baseMIn = pom.baseMIn + shift;
    const gradedIn = gradeRow({ ...pom, baseMIn });
    const gradedCm = Object.fromEntries(SIZES.map(s => [s, inchToCm(gradedIn[s])]));
    return {
      ...pom, garmentId: garment.id, fabricClass: garment.fabricClass,
      baseMIn, baseMCm: inchToCm(baseMIn),
      gradeCm: inchToCm(pom.gradeIn), tolCm: inchToCm(pom.tolIn),
      gradedIn, gradedCm, unit, values: unit === 'cm' ? gradedCm : gradedIn,
    };
  });
}

export function checkSampleMeasurement({ targetIn, tolIn, actualIn }) {
  if (![targetIn, tolIn, actualIn].every(Number.isFinite) || tolIn < 0) {
    throw new RangeError('Use finite measurements and a nonnegative tolerance.');
  }
  const minIn = targetIn - tolIn;
  const maxIn = targetIn + tolIn;
  const deltaIn = Number((actualIn - targetIn).toFixed(12));
  const pass = Math.abs(deltaIn) <= tolIn + 1e-12;
  return {
    pass, deltaIn, deltaCm: inchToCm(deltaIn, 6),
    minIn: Number(minIn.toFixed(12)), maxIn: Number(maxIn.toFixed(12)),
    status: pass ? 'PASS' : 'FAIL',
  };
}
