/**
 * Shared backend date formatting helpers (DD/MM/YYYY standard for clinic output).
 */

const YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MIDNIGHT_REGEX = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/;

/**
 * Format a date string or Date object as DD/MM/YYYY without UTC midnight day shifts.
 * @param {string|Date|null|undefined} value
 * @param {string} [fallback='Not Specified']
 * @returns {string}
 */
export const formatDateDDMMYYYY = (value, fallback = 'Not Specified') => {
  if (value === null || value === undefined || value === '') return fallback;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    const match = YMD_REGEX.exec(trimmed) || ISO_MIDNIGHT_REGEX.exec(trimmed);
    if (match) {
      return `${match[3]}/${match[2]}/${match[1]}`;
    }
  }

  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }

  return parsed.toLocaleDateString('en-GB');
};

/**
 * Format a date string or Date object as "24 Dec 2026" (day first, then month, then year).
 * @param {string|Date|null|undefined} value
 * @param {string} [fallback='-']
 * @returns {string}
 */
export const formatDateDayMonthYear = (value, fallback = '-') => {
  if (value === null || value === undefined || value === '') return fallback;

  const parsed =
    typeof value === 'string' && YMD_REGEX.test(value.trim())
      ? new Date(`${value.trim()}T00:00:00+05:30`)
      : value instanceof Date
      ? value
      : new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }

  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Convert a Date or timestamp string to YYYY-MM-DD in IST (Asia/Kolkata, UTC+05:30).
 * Preserves bare YYYY-MM-DD and YYYY-MM-DDT00:00:00.000Z calendar strings without day shift.
 * @param {string|Date|number} [value=new Date()]
 * @returns {string}
 */
export const getIstDateYMD = (value = new Date()) => {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const match = YMD_REGEX.exec(trimmed) || ISO_MIDNIGHT_REGEX.exec(trimmed);
    if (match) {
      return `${match[1]}-${match[2]}-${match[3]}`;
    }
  }

  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';

  const istDate = new Date(parsed.getTime() + IST_OFFSET_MS);
  const year = istDate.getUTCFullYear();
  const month = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Return exact UTC Date bounds [00:00:00.000 IST, 23:59:59.999 IST] and ymd for an IST day.
 * @param {string|Date|number} [ymdOrDate=new Date()]
 * @returns {{ ymd: string, start: Date, end: Date }}
 */
export const getIstDayBounds = (ymdOrDate = new Date()) => {
  const ymd = getIstDateYMD(ymdOrDate) || getIstDateYMD(new Date());
  return {
    ymd,
    start: new Date(`${ymd}T00:00:00.000+05:30`),
    end: new Date(`${ymd}T23:59:59.999+05:30`),
  };
};

/**
 * Shift an IST calendar date (or today in IST) by N days and return YYYY-MM-DD.
 * @param {number} days
 * @param {string|Date|number} [base=new Date()]
 * @returns {string}
 */
export const addDaysToIstYMD = (days, base = new Date()) => {
  const ymd = getIstDateYMD(base) || getIstDateYMD(new Date());
  const [year, month, day] = ymd.split('-').map(Number);
  const shiftedUtc = new Date(Date.UTC(year, month - 1, day + Number(days || 0)));
  const sy = shiftedUtc.getUTCFullYear();
  const sm = String(shiftedUtc.getUTCMonth() + 1).padStart(2, '0');
  const sd = String(shiftedUtc.getUTCDate()).padStart(2, '0');
  return `${sy}-${sm}-${sd}`;
};
