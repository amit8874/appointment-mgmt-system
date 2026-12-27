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

export const QUEUE_GROUP_META = {
  scheduled: { label: 'Scheduled', barColor: '#F59E0B' },
  waiting: { label: 'Waiting', barColor: '#F97316' },
  engaged: { label: 'Engaged', barColor: '#0EA5E9' },
  done: { label: 'Done', barColor: '#10B981' },
};

export const normalizeHex = (hex = '#1A73E8') => {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean.split('').map((c) => c + c).join('').toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  return '#1A73E8';
};

export const getContrastTextColor = (hex = '#1A73E8') => {
  const clean = normalizeHex(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68 ? '#0F172A' : '#FFFFFF';
};

export const getSoftTintBg = (hex = '#1A73E8', alpha = 0.14) => {
  const clean = normalizeHex(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const LEGACY_STATUS_TO_KEY = {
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

export const resolveEventCalendarStatus = (resource = {}, calendarStatuses = DEFAULT_CALENDAR_STATUSES) => {
  const list = Array.isArray(calendarStatuses) && calendarStatuses.length > 0
    ? calendarStatuses
    : DEFAULT_CALENDAR_STATUSES;
  const byKey = new Map(list.map((item) => [String(item.key || '').toLowerCase(), item]));

  const calKey = String(resource?.calendarStatusKey || '').trim().toLowerCase();
  if (calKey && byKey.has(calKey)) {
    return byKey.get(calKey);
  }

  const rawStatus = String(resource?.status || '').trim().toLowerCase();
  if (rawStatus && byKey.has(rawStatus)) {
    return byKey.get(rawStatus);
  }

  const mappedKey = LEGACY_STATUS_TO_KEY[rawStatus] || 'confirmed';
  if (byKey.has(mappedKey)) {
    return byKey.get(mappedKey);
  }

  return list[0] || DEFAULT_CALENDAR_STATUSES[0];
};
