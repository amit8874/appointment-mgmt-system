/**
 * Shared doctor weekly schedule & date-slot resolution helpers.
 * Keeps `weeklySchedule` (per-weekday shifts) synchronized with legacy
 * `availability` + `workingHours` so existing endpoints and older doctor
 * profiles continue working seamlessly.
 */

export const WEEKDAY_KEYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const JS_DAY_TO_WEEKDAY = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export const DEFAULT_SHIFTS = [{ start: '09:00', end: '17:00' }];

/**
 * Normalizes a time token like "8:00" or "08:00" into 24-hour "HH:MM",
 * returning null if invalid.
 */
export const normalizeTimeHHMM = (rawTime) => {
  if (typeof rawTime !== 'string') return null;
  const match = rawTime.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
};

/**
 * Normalizes shift input (array, single {start, end} object, or JSON string)
 * into valid `{ start, end }` entries where `start < end`.
 */
export const normalizeShiftList = (rawShifts) => {
  let list = rawShifts;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) {
    list = list && typeof list === 'object' && list.start && list.end ? [list] : [];
  }

  const normalized = [];
  for (const shift of list) {
    if (!shift || typeof shift !== 'object') continue;
    const start = normalizeTimeHHMM(shift.start);
    const end = normalizeTimeHHMM(shift.end);
    if (!start || !end || start >= end) continue;
    normalized.push({ start, end });
  }
  return normalized;
};

/**
 * Extracts lowercase weekday key (e.g. "monday") from a YYYY-MM-DD string
 * using UTC to prevent local server timezone shifts.
 */
export const getWeekdayKeyFromDate = (dateStr) => {
  if (!dateStr) return null;
  const clean = String(dateStr).trim();
  const isoCandidate = /^\d{4}-\d{2}-\d{2}$/.test(clean) ? `${clean}T00:00:00Z` : clean;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) return null;
  return JS_DAY_TO_WEEKDAY[parsed.getUTCDay()];
};

/**
 * Normalizes a partial or complete `weeklySchedule` payload into all 7 days,
 * falling back cleanly to `legacyAvailability` and `legacyWorkingHours`.
 */
export const normalizeWeeklySchedule = (
  rawWeeklySchedule,
  legacyAvailability = null,
  legacyWorkingHours = null
) => {
  let input = rawWeeklySchedule;
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      input = null;
    }
  }
  if (!input || typeof input !== 'object') return undefined;

  const fallbackShifts = normalizeShiftList(legacyWorkingHours);
  const safeDefaultShifts = fallbackShifts.length > 0 ? fallbackShifts : [{ start: '09:00', end: '13:00' }];

  const result = {};
  for (const day of WEEKDAY_KEYS) {
    const dayEntry = input[day];
    if (dayEntry && typeof dayEntry === 'object') {
      const isAvailable = dayEntry.isAvailable === true || dayEntry.isAvailable === 'true';
      const parsedShifts = normalizeShiftList(dayEntry.shifts || dayEntry.workingHours);
      result[day] = {
        isAvailable,
        shifts: parsedShifts.length > 0 ? parsedShifts : (isAvailable ? safeDefaultShifts : []),
      };
    } else {
      const legacyAvail = legacyAvailability?.[day];
      const isAvailable = legacyAvail === true || legacyAvail === 'true';
      result[day] = {
        isAvailable,
        shifts: isAvailable ? safeDefaultShifts : [],
      };
    }
  }

  return result;
};

/**
 * Checks whether a doctor document has a per-weekday `weeklySchedule` configured.
 */
export const hasConfiguredWeeklySchedule = (doctor) => {
  const ws = doctor?.weeklySchedule;
  if (!ws || typeof ws !== 'object') return false;
  return WEEKDAY_KEYS.some(
    (day) => ws[day] && typeof ws[day] === 'object' && typeof ws[day].isAvailable === 'boolean'
  );
};

/**
 * Synchronizes `weeklySchedule`, `availability`, and `workingHours` in create/update payloads
 * so legacy callers and modern day-wise callers always stay consistent.
 */
export const syncDoctorSchedulePayload = (payload = {}, existingDoctor = null) => {
  if (!payload || typeof payload !== 'object') return payload;

  if (payload.weeklySchedule !== undefined) {
    const normalizedWs = normalizeWeeklySchedule(
      payload.weeklySchedule,
      payload.availability ?? existingDoctor?.availability,
      payload.workingHours ?? existingDoctor?.workingHours
    );

    if (normalizedWs) {
      payload.weeklySchedule = normalizedWs;

      const syncedAvailability = {};
      let primaryShifts = null;
      for (const day of WEEKDAY_KEYS) {
        syncedAvailability[day] = Boolean(normalizedWs[day].isAvailable);
        if (!primaryShifts && normalizedWs[day].isAvailable && normalizedWs[day].shifts.length > 0) {
          primaryShifts = normalizedWs[day].shifts;
        }
      }
      payload.availability = syncedAvailability;

      if (!primaryShifts) {
        const anyConfiguredDay = WEEKDAY_KEYS.find((day) => normalizedWs[day].shifts.length > 0);
        if (anyConfiguredDay) primaryShifts = normalizedWs[anyConfiguredDay].shifts;
      }
      if (primaryShifts && primaryShifts.length > 0) {
        payload.workingHours = primaryShifts;
      }
    } else {
      delete payload.weeklySchedule;
    }
  } else if (
    (payload.availability !== undefined || payload.workingHours !== undefined) &&
    existingDoctor &&
    hasConfiguredWeeklySchedule(existingDoctor) &&
    payload.workingHours !== undefined
  ) {
    // Preserve explicit legacy workingHours edits only if caller did not send weeklySchedule;
    // avoid silently wiping weeklySchedule unless caller explicitly clears it.
  }

  return payload;
};

/**
 * Resolves availability and working shift windows for a doctor on a given date (`YYYY-MM-DD`).
 * Priority:
 *  1. Single-date `availabilityOverrides` matching `dateStr`
 *  2. Per-weekday `weeklySchedule[dayOfWeek]` (if configured)
 *  3. Legacy `availability[dayOfWeek]` + `workingHours`
 */
export const resolveDoctorScheduleForDate = (
  doctor,
  dateStr,
  { allowPast = false, defaultShifts = DEFAULT_SHIFTS } = {}
) => {
  const dayOfWeek = getWeekdayKeyFromDate(dateStr);
  const override = doctor?.availabilityOverrides?.find((o) => o?.date === dateStr);

  if (override) {
    const overrideShifts = normalizeShiftList(override.workingHours);
    return {
      isAvailable: Boolean(override.isAvailable),
      workingHours: overrideShifts,
      isOverride: true,
      source: 'override',
      dayOfWeek,
    };
  }

  const wsEntry = dayOfWeek ? doctor?.weeklySchedule?.[dayOfWeek] : null;
  const usesWeeklySchedule =
    wsEntry && typeof wsEntry === 'object' && typeof wsEntry.isAvailable === 'boolean';

  let isAvailable = false;
  let workingHours = [];
  let source = 'legacy';

  if (usesWeeklySchedule) {
    source = 'weeklySchedule';
    isAvailable = Boolean(wsEntry.isAvailable);
    workingHours = normalizeShiftList(wsEntry.shifts);
    if (isAvailable && workingHours.length === 0) {
      const legacyShifts = normalizeShiftList(doctor?.workingHours);
      workingHours = legacyShifts.length > 0 ? legacyShifts : defaultShifts;
    }
  } else {
    isAvailable = Boolean(dayOfWeek && doctor?.availability?.[dayOfWeek]);
    const legacyShifts = normalizeShiftList(doctor?.workingHours);
    workingHours = legacyShifts.length > 0 ? legacyShifts : defaultShifts;
  }

  if (!isAvailable && allowPast) {
    isAvailable = true;
    if (workingHours.length === 0) {
      const fallbackDay = WEEKDAY_KEYS.find((d) => {
        const s = normalizeShiftList(doctor?.weeklySchedule?.[d]?.shifts);
        return s.length > 0;
      });
      if (fallbackDay) {
        workingHours = normalizeShiftList(doctor.weeklySchedule[fallbackDay].shifts);
      } else {
        const legacyShifts = normalizeShiftList(doctor?.workingHours);
        workingHours = legacyShifts.length > 0 ? legacyShifts : defaultShifts;
      }
    }
  }

  return {
    isAvailable,
    workingHours,
    isOverride: false,
    source,
    dayOfWeek,
  };
};
