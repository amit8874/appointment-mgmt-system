/**
 * Shared frontend utilities for per-weekday doctor schedules, slot previews,
 * and backward-compatible legacy availability + workingHours fallbacks.
 */

export const WEEKDAYS = [
  { key: 'monday', label: 'Monday', short: 'Mon' },
  { key: 'tuesday', label: 'Tuesday', short: 'Tue' },
  { key: 'wednesday', label: 'Wednesday', short: 'Wed' },
  { key: 'thursday', label: 'Thursday', short: 'Thu' },
  { key: 'friday', label: 'Friday', short: 'Fri' },
  { key: 'saturday', label: 'Saturday', short: 'Sat' },
  { key: 'sunday', label: 'Sunday', short: 'Sun' },
];

export const DEFAULT_WEEKDAY_SHIFTS = [{ start: '09:00', end: '13:00' }];

export const normalizeTimeHHMM = (rawTime) => {
  if (typeof rawTime !== 'string') return '';
  const match = rawTime.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
};

export const formatTime12h = (hhmm) => {
  const norm = normalizeTimeHHMM(hhmm);
  if (!norm) return hhmm || '';
  const [hStr, mStr] = norm.split(':');
  const h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  return `${displayH}:${mStr} ${ampm}`;
};

export const formatShiftRange12h = (shift) => {
  if (!shift?.start || !shift?.end) return '';
  return `${formatTime12h(shift.start)} - ${formatTime12h(shift.end)}`;
};

export const normalizeShiftArray = (rawShifts, fallback = null) => {
  let list = rawShifts;
  if (!Array.isArray(list)) {
    list = list && typeof list === 'object' && list.start && list.end ? [list] : [];
  }
  const clean = list
    .filter((s) => s && typeof s === 'object' && (s.start || s.end))
    .map((s) => ({
      start: normalizeTimeHHMM(s.start) || '09:00',
      end: normalizeTimeHHMM(s.end) || '13:00',
    }));
  if (clean.length > 0) return clean;
  return fallback ? fallback.map((s) => ({ ...s })) : [];
};

/**
 * Builds a complete 7-day `weeklySchedule` object from an existing doctor record
 * (migrating legacy `availability` + `workingHours` seamlessly).
 */
export const buildInitialWeeklySchedule = (doctor = null) => {
  const legacyAvailability = doctor?.availability || {
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    sunday: false,
  };
  const legacyShifts = normalizeShiftArray(doctor?.workingHours, DEFAULT_WEEKDAY_SHIFTS);
  const existingWs = doctor?.weeklySchedule;

  const schedule = {};
  for (const { key } of WEEKDAYS) {
    const wsDay = existingWs?.[key];
    if (wsDay && typeof wsDay === 'object' && typeof wsDay.isAvailable === 'boolean') {
      const parsedShifts = normalizeShiftArray(wsDay.shifts);
      schedule[key] = {
        isAvailable: Boolean(wsDay.isAvailable),
        shifts: parsedShifts.length > 0 ? parsedShifts : (wsDay.isAvailable ? legacyShifts.map((s) => ({ ...s })) : []),
      };
    } else {
      const rawAvail = legacyAvailability[key];
      const isAvail = rawAvail === true || rawAvail === 'true';
      schedule[key] = {
        isAvailable: isAvail,
        shifts: isAvail ? legacyShifts.map((s) => ({ ...s })) : [],
      };
    }
  }
  return schedule;
};

/**
 * Converts a 7-day `weeklySchedule` back into legacy `availability` + `workingHours`
 * fields so payloads remain compatible with older views and filters.
 */
export const weeklyScheduleToLegacyFields = (weeklySchedule = {}) => {
  const availability = {};
  let primaryWorkingHours = null;

  for (const { key } of WEEKDAYS) {
    const entry = weeklySchedule[key];
    const isAvail = Boolean(entry?.isAvailable);
    availability[key] = isAvail;
    const shifts = normalizeShiftArray(entry?.shifts);
    if (!primaryWorkingHours && isAvail && shifts.length > 0) {
      primaryWorkingHours = shifts;
    }
  }

  if (!primaryWorkingHours) {
    for (const { key } of WEEKDAYS) {
      const shifts = normalizeShiftArray(weeklySchedule[key]?.shifts);
      if (shifts.length > 0) {
        primaryWorkingHours = shifts;
        break;
      }
    }
  }

  return {
    availability,
    workingHours: primaryWorkingHours || DEFAULT_WEEKDAY_SHIFTS.map((s) => ({ ...s })),
  };
};

/**
 * Validates open days in `weeklySchedule`. Returns an error string or null when valid.
 */
export const validateWeeklySchedule = (weeklySchedule = {}) => {
  for (const { key, label } of WEEKDAYS) {
    const entry = weeklySchedule[key];
    if (!entry?.isAvailable) continue;
    const shifts = Array.isArray(entry.shifts) ? entry.shifts : [];
    if (shifts.length === 0) {
      return `Please add at least one shift for ${label} or mark ${label} as Closed.`;
    }
    for (let i = 0; i < shifts.length; i += 1) {
      const s = normalizeTimeHHMM(shifts[i]?.start);
      const e = normalizeTimeHHMM(shifts[i]?.end);
      if (!s || !e) {
        return `Please enter valid start and end times for ${label} (Shift ${i + 1}).`;
      }
      if (s >= e) {
        return `${label} Shift ${i + 1}: End time (${formatTime12h(e)}) must be after start time (${formatTime12h(s)}).`;
      }
    }
  }
  return null;
};

/**
 * Resolves a doctor's recurring schedule for a specific lowercase weekday key.
 */
export const resolveDayScheduleForWeekday = (doctor, weekdayKey) => {
  const key = String(weekdayKey || '').toLowerCase();
  const wsDay = doctor?.weeklySchedule?.[key];
  if (wsDay && typeof wsDay === 'object' && typeof wsDay.isAvailable === 'boolean') {
    const shifts = normalizeShiftArray(wsDay.shifts);
    return {
      isAvailable: Boolean(wsDay.isAvailable),
      workingHours: shifts.length > 0 ? shifts : (wsDay.isAvailable ? normalizeShiftArray(doctor?.workingHours, [{ start: '09:00', end: '17:00' }]) : []),
    };
  }

  const rawAvail = doctor?.availability?.[key];
  const isAvail = rawAvail === true || rawAvail === 'true';
  return {
    isAvailable: isAvail,
    workingHours: normalizeShiftArray(doctor?.workingHours, [{ start: '09:00', end: '17:00' }]),
  };
};

/**
 * Resolves schedule for a `YYYY-MM-DD` date string matching backend priority:
 * `availabilityOverrides` -> `weeklySchedule` -> legacy `availability` + `workingHours`.
 */
export const resolveDayScheduleForDate = (doctor, dateStr) => {
  const override = doctor?.availabilityOverrides?.find((o) => o?.date === dateStr);
  if (override) {
    return {
      isAvailable: Boolean(override.isAvailable),
      workingHours: normalizeShiftArray(override.workingHours),
      isOverride: true,
    };
  }

  const clean = String(dateStr || '').trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(clean) ? new Date(`${clean}T00:00:00Z`) : new Date(clean);
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dayKey = !Number.isNaN(parsed.getTime()) ? days[parsed.getUTCDay()] : 'monday';

  return {
    ...resolveDayScheduleForWeekday(doctor, dayKey),
    isOverride: false,
  };
};

/**
 * Generates 12-hour preview slots ("09:00 AM - 09:30 AM") from shift arrays.
 */
export const generateTimeSlotsFromShifts = (workingHours, slotDurationMinutes = 30) => {
  const slots = [];
  const step = Number(slotDurationMinutes) > 0 ? Number(slotDurationMinutes) : 30;
  try {
    const shifts = normalizeShiftArray(workingHours, [{ start: '09:00', end: '17:00' }]);
    shifts.forEach((shift) => {
      const start = shift.start || '09:00';
      const end = shift.end || '17:00';
      const current = new Date(`1970-01-01T${start}:00`);
      const last = new Date(`1970-01-01T${end}:00`);
      if (Number.isNaN(current.getTime()) || Number.isNaN(last.getTime())) return;
      while (current < last) {
        const slotEnd = new Date(current.getTime() + step * 60000);
        if (slotEnd > last) break;
        const startTime = current.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        const endTime = slotEnd.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        slots.push(`${startTime} - ${endTime}`);
        current.setMinutes(current.getMinutes() + step);
      }
    });
  } catch {
    return [];
  }
  return slots;
};

/**
 * Produces a concise human-readable timing summary for doctor cards & profiles.
 */
export const formatDoctorTimingSummary = (doctor) => {
  if (!doctor) return '09:00 AM - 05:00 PM';

  const openDays = WEEKDAYS.map(({ key, short }) => {
    const { isAvailable, workingHours } = resolveDayScheduleForWeekday(doctor, key);
    return {
      key,
      short,
      isAvailable,
      text: workingHours.map(formatShiftRange12h).filter(Boolean).join(', '),
    };
  }).filter((d) => d.isAvailable && d.text);

  if (openDays.length === 0) {
    const fallback = normalizeShiftArray(doctor.workingHours, [{ start: '09:00', end: '17:00' }]);
    return fallback.map(formatShiftRange12h).join(', ');
  }

  const uniquePatterns = [...new Set(openDays.map((d) => d.text))];
  if (uniquePatterns.length === 1) {
    return uniquePatterns[0];
  }

  // Group consecutive days that share the same timing text
  const groups = [];
  for (const day of openDays) {
    const prev = groups[groups.length - 1];
    if (prev && prev.text === day.text) {
      prev.endShort = day.short;
    } else {
      groups.push({ startShort: day.short, endShort: day.short, text: day.text });
    }
  }

  return groups
    .map((g) => `${g.startShort === g.endShort ? g.startShort : `${g.startShort}-${g.endShort}`}: ${g.text}`)
    .join(' • ');
};
