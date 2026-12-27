/**
 * Shared frontend date parsing and formatting utilities.
 * Standardized clinic display format is DD/MM/YYYY (day first, then month, then year),
 * while form/API payload values remain ISO YYYY-MM-DD.
 */

const YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const ISO_MIDNIGHT_REGEX = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/;

/**
 * Parse a YYYY-MM-DD string, DD/MM/YYYY string, ISO string, or Date object
 * into a local Date without UTC midnight off-by-one day shifts.
 * @param {string|Date|null|undefined} value
 * @returns {Date|null}
 */
export const parseYmdOrDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const ymdMatch = YMD_REGEX.exec(trimmed) || ISO_MIDNIGHT_REGEX.exec(trimmed);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const localDate = new Date(year, month - 1, day);
    if (
      localDate.getFullYear() === year &&
      localDate.getMonth() === month - 1 &&
      localDate.getDate() === day
    ) {
      return localDate;
    }
    return null;
  }

  const dmyMatch = DMY_REGEX.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const localDate = new Date(year, month - 1, day);
    if (
      localDate.getFullYear() === year &&
      localDate.getMonth() === month - 1 &&
      localDate.getDate() === day
    ) {
      return localDate;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Format a Date or date string as YYYY-MM-DD in local time for APIs and form state.
 * @param {string|Date|null|undefined} value
 * @returns {string}
 */
export const formatDateToYMD = (value) => {
  const date = parseYmdOrDate(value);
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getLocalTodayYMD = () => formatDateToYMD(new Date());

export const addDaysLocalYMD = (days, baseDate = new Date()) => {
  const parsed = parseYmdOrDate(baseDate) || new Date();
  const shifted = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate() + Number(days || 0)
  );
  return formatDateToYMD(shifted);
};

export const formatLocalDateTimeInput = (value = new Date()) => {
  const parsed = parseYmdOrDate(value) || new Date();
  const ymd = formatDateToYMD(parsed);
  if (!ymd) return '';
  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  return `${ymd}T${hh}:${mm}`;
};

/**
 * Format a Date or date string as DD/MM/YYYY.
 * Non-date placeholder strings such as "No Visit" are preserved when unparseable.
 * @param {string|Date|null|undefined} value
 * @param {string} [fallback='-']
 * @returns {string}
 */
export const formatDateDDMMYYYY = (value, fallback = '-') => {
  if (value === null || value === undefined || value === '') return fallback;
  const date = parseYmdOrDate(value);
  if (!date) {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

/**
 * Format a Date or date string in Day-Month-Year text form (e.g. "24 Dec 2026").
 * @param {string|Date|null|undefined} value
 * @param {string} [fallback='-']
 * @param {{ weekday?: 'short'|'long', month?: 'short'|'long', includeWeekday?: boolean }} [opts]
 * @returns {string}
 */
export const formatDateDayMonthYear = (value, fallback = '-', opts = {}) => {
  if (value === null || value === undefined || value === '') return fallback;
  const date = parseYmdOrDate(value);
  if (!date) {
    return typeof value === 'string' && value.trim() ? value : fallback;
  }
  const formatOpts = {
    day: '2-digit',
    month: opts.month || 'short',
    year: 'numeric',
  };
  if (opts.weekday) formatOpts.weekday = opts.weekday;
  return date.toLocaleDateString('en-GB', formatOpts);
};

/**
 * Format a timestamp as "DD/MM/YYYY, HH:MM am/pm" or with custom separator.
 * @param {string|Date|null|undefined} value
 * @param {string} [fallback='-']
 * @param {string} [separator=', ']
 * @returns {string}
 */
export const formatDateTimeDDMMYYYY = (value, fallback = '-', separator = ', ') => {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  const datePart = formatDateDDMMYYYY(parsed, fallback);
  const timePart = parsed.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}${separator}${timePart}`;
};
