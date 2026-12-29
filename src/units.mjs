export const CM_PER_INCH = 2.54;
export const IMPERIAL_GRID = 0.125;

export function parseMeasurement(raw, defaultUnit = 'in') {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const text = String(raw).trim();
  const suffix = /("|in|cm)$/i.exec(text);
  const unit = suffix ? (suffix[1].toLowerCase() === 'cm' ? 'cm' : 'in') : defaultUnit;
  if (unit !== 'in' && unit !== 'cm') return null;

  const number = suffix ? text.slice(0, suffix.index).trimEnd() : text;
  const fraction = /^([+-]?)(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(number);
  let value;
  if (fraction) {
    const [, sign, whole, numerator, denominator] = fraction;
    if (!Number(denominator) || (whole && +numerator >= +denominator)) return null;
    value = (sign === '-' ? -1 : 1) * (Number(whole ?? 0) + numerator / denominator);
  } else if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(number)) {
    value = Number(number);
  } else {
    return null;
  }
  const valueIn = unit === 'cm' ? cmToInch(value) : value;
  return Number.isFinite(valueIn) ? { valueIn, unit, raw } : null;
}

export function formatImperial(valueIn) {
  const eighths = Math.round(Math.abs(valueIn) / IMPERIAL_GRID);
  const whole = Math.floor(eighths / 8);
  const fraction = ['', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'][eighths % 8];
  const sign = valueIn < 0 && eighths ? '-' : '';
  return sign + ([whole, fraction].filter(Boolean).join(' ') || '0');
}

export function formatMetric(valueIn) {
  return (Math.round(valueIn * 25.4) / 10).toFixed(1);
}

export function inchToCm(inches, decimals = 1) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 12) {
    throw new RangeError('Metric precision must be an integer from 0 to 12.');
  }
  const scale = 10 ** decimals;
  return Math.round(inches * Number((CM_PER_INCH * scale).toFixed(2))) / scale;
}

export function cmToInch(cm) {
  return cm / CM_PER_INCH;
}

export function imperialGridDeviation(valueIn, grid = IMPERIAL_GRID) {
  if (!(grid > 0 && Number.isFinite(grid))) throw new RangeError('Invalid grid spacing.');
  return Math.abs(valueIn - Math.round(valueIn / grid) * grid);
}
