export const VALID_BASE_STATUSES = [
  'pending',
  'confirmed',
  'arrived',
  'waiting',
  'in-progress',
  'with-doctor',
  'completed',
  'checkout',
  'cancelled',
  'missed',
];

export const VALID_QUEUE_GROUPS = ['scheduled', 'waiting', 'engaged', 'done'];

export const DEFAULT_CALENDAR_STATUSES = [
  {
    key: 'confirmed',
    label: 'Scheduled / Confirmed',
    color: '#1A73E8',
    baseStatus: 'confirmed',
    queueGroup: 'scheduled',
    isSystem: true,
    order: 0,
  },
  {
    key: 'just_visited',
    label: 'Just Visited / Waiting',
    color: '#F59E0B',
    baseStatus: 'arrived',
    queueGroup: 'waiting',
    isSystem: true,
    order: 1,
  },
  {
    key: 'in_dr_room',
    label: 'Patient in Dr Room',
    color: '#4F46E5',
    baseStatus: 'in-progress',
    queueGroup: 'engaged',
    isSystem: true,
    order: 2,
  },
  {
    key: 'checkout_done',
    label: 'Checkout Done',
    color: '#0D9488',
    baseStatus: 'completed',
    queueGroup: 'done',
    isSystem: true,
    order: 3,
  },
  {
    key: 'follow_up',
    label: 'Follow-up',
    color: '#7C3AED',
    baseStatus: 'confirmed',
    queueGroup: 'scheduled',
    isSystem: true,
    order: 4,
  },
  {
    key: 'query',
    label: 'Query / Pending',
    color: '#E67C73',
    baseStatus: 'pending',
    queueGroup: 'waiting',
    isSystem: true,
    order: 5,
  },
  {
    key: 'cancelled',
    label: 'Cancelled',
    color: '#E11D48',
    baseStatus: 'cancelled',
    queueGroup: 'done',
    isSystem: true,
    order: 6,
  },
];

export const normalizeHexColor = (hex = '#1A73E8') => {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean.split('').map((c) => c + c).join('').toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  return '#1A73E8';
};

const SYSTEM_KEY_SET = new Set(DEFAULT_CALENDAR_STATUSES.map((s) => s.key));

export const normalizeCalendarStatuses = (rawList) => {
  const defaultsByKey = new Map(DEFAULT_CALENDAR_STATUSES.map((d) => [d.key, d]));
  const result = [];
  const seenKeys = new Set();

  if (Array.isArray(rawList)) {
    rawList.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const rawKey = String(item.key || item.label || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (!rawKey || seenKeys.has(rawKey)) return;
      seenKeys.add(rawKey);

      const sysDefault = defaultsByKey.get(rawKey);
      const label = String(item.label || sysDefault?.label || rawKey).trim();
      if (!label) return;

      const baseStatus = VALID_BASE_STATUSES.includes(String(item.baseStatus || '').toLowerCase())
        ? String(item.baseStatus).toLowerCase()
        : sysDefault?.baseStatus || 'confirmed';

      const queueGroup = VALID_QUEUE_GROUPS.includes(String(item.queueGroup || '').toLowerCase())
        ? String(item.queueGroup).toLowerCase()
        : sysDefault?.queueGroup || 'scheduled';

      result.push({
        key: rawKey,
        label,
        color: normalizeHexColor(item.color || sysDefault?.color || '#1A73E8'),
        baseStatus,
        queueGroup,
        isSystem: SYSTEM_KEY_SET.has(rawKey) || Boolean(item.isSystem),
        order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx,
      });
    });
  }

  // Ensure every system default exists so core appointment flows always have a home
  DEFAULT_CALENDAR_STATUSES.forEach((def) => {
    if (!seenKeys.has(def.key)) {
      seenKeys.add(def.key);
      result.push({ ...def, order: result.length });
    }
  });

  return result.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
};

/**
 * Given an organization's calendarStatuses list and an incoming status / calendarStatusKey,
 * returns the safe Mongoose baseStatus + resolved calendarStatusKey.
 */
export const resolveAppointmentStatusPair = (
  orgCalendarStatuses,
  incomingStatus,
  incomingCalendarKey
) => {
  const list = normalizeCalendarStatuses(orgCalendarStatuses);
  const byKey = new Map(list.map((s) => [s.key, s]));

  const keyCandidate = String(incomingCalendarKey || '').trim().toLowerCase();
  const statusCandidate = String(incomingStatus || '').trim().toLowerCase();

  if (keyCandidate && byKey.has(keyCandidate)) {
    const matched = byKey.get(keyCandidate);
    const effectiveBase = VALID_BASE_STATUSES.includes(statusCandidate)
      ? statusCandidate
      : matched.baseStatus;
    return { baseStatus: effectiveBase, calendarStatusKey: matched.key };
  }

  if (statusCandidate && byKey.has(statusCandidate)) {
    const matched = byKey.get(statusCandidate);
    return { baseStatus: matched.baseStatus, calendarStatusKey: matched.key };
  }

  // Map legacy status strings to default keys
  const legacyMap = {
    confirmed: 'confirmed',
    arrived: 'just_visited',
    waiting: 'just_visited',
    'in-progress': 'in_dr_room',
    'with-doctor': 'in_dr_room',
    completed: 'checkout_done',
    checkout: 'checkout_done',
    pending: 'query',
    cancelled: 'cancelled',
    missed: 'cancelled',
  };

  if (VALID_BASE_STATUSES.includes(statusCandidate)) {
    return {
      baseStatus: statusCandidate,
      calendarStatusKey: keyCandidate || legacyMap[statusCandidate] || 'confirmed',
    };
  }

  return { baseStatus: 'confirmed', calendarStatusKey: keyCandidate || 'confirmed' };
};
