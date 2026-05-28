export const parseNumber = (val) => {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return val || 0;
  try {
    const raw = String(val).trim();
    if (!raw) return 0;

    const cleaned = raw.replace(/[^0-9,.\-]+/g, '');
    if (!cleaned || cleaned === '-' || cleaned === ',' || cleaned === '.') return 0;

    const hasDot = cleaned.includes('.');
    const hasComma = cleaned.includes(',');

    let normalized = cleaned;

    if (hasDot && hasComma) {
      const lastDot = cleaned.lastIndexOf('.');
      const lastComma = cleaned.lastIndexOf(',');
      const decimalSep = lastDot > lastComma ? '.' : ',';
      const thousandsSep = decimalSep === '.' ? ',' : '.';
      normalized = cleaned.split(thousandsSep).join('');
      if (decimalSep === ',') normalized = normalized.replace(',', '.');
    } else if (hasDot || hasComma) {
      const sep = hasDot ? '.' : ',';
      const parts = cleaned.split(sep);
      if (parts.length > 2) {
        // Repeated separator is treated as thousands delimiter.
        normalized = parts.join('');
      } else if (parts.length === 2) {
        const [left, right] = parts;
        const looksLikeThousands = right.length === 3 && left.length >= 1;
        normalized = looksLikeThousands ? `${left}${right}` : `${left}.${right}`;
      }
    }

    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
  } catch (e) {
    return 0;
  }
};

export const toRupiahNumber = (val) => Math.round(parseNumber(val));

export const getRemainingBill = (total, paid) =>
  Math.max(0, toRupiahNumber(total) - toRupiahNumber(paid));

export const isPaidOff = (total, paid) => getRemainingBill(total, paid) <= 0;

export default parseNumber;
