const STORAGE_PREFIX = 'oviaan_new_year_celebration';

export const ALLOWED_NEW_YEAR_ROLES = new Set(['admin', 'orgadmin', 'receptionist']);

export const NEW_YEAR_QUOTES = [
  'Every smile you help restore makes {year} brighter. Wishing you and your clinic a healthy, thriving year ahead!',
  'New year, fresh energy — may {year} bring smooth schedules, grateful patients, and remarkable care.',
  'Thank you for caring for every life that walks through your doors. Have a joyful and prosperous {year}!',
  'May {year} bless your clinic with calm days, strong teamwork, and effortless growth all year long.',
  'Here’s to compassionate healing, happier patients, and an unforgettable {year} ahead!',
];

const parseValidYear = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isInteger(num) && num >= 2020 && num <= 2100 ? num : null;
};

const maxYear = (a, b) => {
  const ya = parseValidYear(a);
  const yb = parseValidYear(b);
  if (ya === null) return yb;
  if (yb === null) return ya;
  return Math.max(ya, yb);
};

export const isAllowedNewYearRole = (role) =>
  ALLOWED_NEW_YEAR_ROLES.has(String(role || '').toLowerCase().trim());

export const isClinicPanelPath = (pathname = '') => {
  const path = String(pathname || '').toLowerCase();
  return (
    path.startsWith('/admin') ||
    path.startsWith('/organization') ||
    path.startsWith('/receptionist') ||
    path === '/whatsapp-credits'
  );
};

export const isJanuaryNewYearWindow = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  return d.getMonth() === 0;
};

export const getCurrentNewYear = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return new Date().getFullYear();
  return d.getFullYear();
};

export const getNewYearStorageKey = (user) => {
  const uid = user?._id || user?.id || user?.userId || user?.email || user?.mobile;
  return uid ? `${STORAGE_PREFIX}_${uid}` : null;
};

export const readLocalNewYearState = (user) => {
  try {
    const key = getNewYearStorageKey(user);
    if (!key) return { celebratedYear: null, trashedYear: null };
    const raw = localStorage.getItem(key);
    if (!raw) return { celebratedYear: null, trashedYear: null };
    const parsed = JSON.parse(raw);
    return {
      celebratedYear: parseValidYear(parsed?.celebratedYear),
      trashedYear: parseValidYear(parsed?.trashedYear),
    };
  } catch {
    return { celebratedYear: null, trashedYear: null };
  }
};

export const saveLocalNewYearState = (user, patch = {}) => {
  const current = readLocalNewYearState(user);
  const next = {
    celebratedYear:
      patch.celebratedYear !== undefined
        ? maxYear(current.celebratedYear, patch.celebratedYear)
        : current.celebratedYear,
    trashedYear:
      patch.trashedYear !== undefined
        ? maxYear(current.trashedYear, patch.trashedYear)
        : current.trashedYear,
  };

  try {
    const key = getNewYearStorageKey(user);
    if (key) {
      localStorage.setItem(key, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors in private/restricted modes
  }
  return next;
};

export const getMergedNewYearState = (user) => {
  const local = readLocalNewYearState(user);
  const remote = user?.newYearCelebration || {};
  return {
    celebratedYear: maxYear(local.celebratedYear, remote.celebratedYear),
    trashedYear: maxYear(local.trashedYear, remote.trashedYear),
  };
};

export const evaluateNewYearCelebration = ({ user, pathname, now = new Date() } = {}) => {
  const year = getCurrentNewYear(now);
  const isJanuary = isJanuaryNewYearWindow(now);
  const roleAllowed = isAllowedNewYearRole(user?.role);
  const panelAllowed = isClinicPanelPath(pathname);

  if (!isJanuary || !roleAllowed || !panelAllowed) {
    return {
      year,
      isJanuary,
      eligible: false,
      showPopper: false,
      shouldAutoCelebrate: false,
      isTrashedThisYear: false,
    };
  }

  const state = getMergedNewYearState(user);
  const isTrashedThisYear = state.trashedYear === year;
  const alreadyCelebratedThisYear = state.celebratedYear === year;

  return {
    year,
    isJanuary,
    eligible: true,
    showPopper: !isTrashedThisYear,
    shouldAutoCelebrate: !isTrashedThisYear && !alreadyCelebratedThisYear,
    isTrashedThisYear,
  };
};

export const pickNewYearQuote = (year = getCurrentNewYear(), index = 0) => {
  const template = NEW_YEAR_QUOTES[Math.abs(Number(index) || 0) % NEW_YEAR_QUOTES.length];
  return template.replace(/\{year\}/g, String(year));
};
