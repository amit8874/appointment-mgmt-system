import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { google } from 'googleapis';
import Organization from '../models/Organization.js';
import Doctor from '../models/Doctor.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import OldAppointment from '../models/Appointment.js';
import CalendarTask from '../models/CalendarTask.js';
import { getJwtSecret } from '../utils/jwtConfig.js';
import { isExactLocalhostOrigin } from '../utils/securityHelpers.js';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
];

const getEncryptionKey = () => {
  const rawSecret =
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim() || getJwtSecret();
  return crypto.createHash('sha256').update(rawSecret).digest();
};

export const encryptToken = (plainText) => {
  if (!plainText) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

export const decryptToken = (cipherText) => {
  if (!cipherText) return '';
  const parts = String(cipherText).split(':');
  if (parts.length !== 3) return cipherText; // Fallback if legacy unencrypted
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};

export const isGoogleCalendarConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const resolveRedirectUri = (req) => {
  if (process.env.GOOGLE_REDIRECT_URI) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const forwardedProto = req?.headers?.['x-forwarded-proto'];
  const protocol = (forwardedProto ? forwardedProto.split(',')[0] : req?.protocol) || 'http';
  const host = req?.get?.('host') || `localhost:${process.env.PORT || 5000}`;
  return `${protocol}://${host}/api/google-calendar/callback`;
};

export const resolveFrontendOrigin = (req) => {
  const allowedList = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const reqOrigin = req?.headers?.origin || req?.query?.frontendOrigin;
  if (reqOrigin && typeof reqOrigin === 'string') {
    if (isExactLocalhostOrigin(reqOrigin) || allowedList.includes(reqOrigin)) {
      return reqOrigin.replace(/\/+$/, '');
    }
  }

  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL.trim().replace(/\/+$/, '');
  }

  const nonLocalAllowed = allowedList.find((o) => o.startsWith('http'));
  if (process.env.NODE_ENV === 'production' && nonLocalAllowed) {
    return nonLocalAllowed.replace(/\/+$/, '');
  }

  return 'http://localhost:5173';
};

export const createOAuth2Client = (redirectUri) => {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri || process.env.GOOGLE_REDIRECT_URI
  );
};

export const isOrganizationOwner = (user, organization) => {
  if (!user || !organization) return false;
  const role = String(user.role || '').toLowerCase();
  if (['doctor', 'receptionist', 'patient', 'pharmacy'].includes(role)) {
    return false;
  }
  const isOwnerMatch =
    Boolean(organization.ownerId) &&
    organization.ownerId.toString() === user._id?.toString();
  return isOwnerMatch || role === 'orgadmin';
};

export const signOAuthState = (payload) => {
  const secret = getJwtSecret();
  return jwt.sign(payload, secret, { expiresIn: '15m' });
};

export const verifyOAuthState = (token) => {
  const secret = getJwtSecret();
  return jwt.verify(token, secret);
};

export const generateGoogleAuthUrl = ({ organizationId, userId, frontendOrigin, redirectUri, returnTab }) => {
  const oauth2Client = createOAuth2Client(redirectUri);
  const allowedTabs = ['Get Started', 'Calendar View', 'Connected Apps'];
  const state = signOAuthState({
    organizationId: organizationId.toString(),
    userId: userId.toString(),
    frontendOrigin,
    redirectUri,
    returnTab: allowedTabs.includes(returnTab) ? returnTab : 'Calendar View',
  });

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GOOGLE_SCOPES,
    state,
    include_granted_scopes: true,
  });
};

const getTimeZoneOffsetMs = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  const tzAsUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(hour),
    Number(map.minute),
    Number(map.second)
  );
  return tzAsUtc - date.getTime();
};

const parseAppointmentDateParts = (rawDate) => {
  if (!rawDate) return null;
  const str = String(rawDate).trim();

  // YYYY-MM-DD or YYYY-MM-DDTHH:mm...
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return {
      year: Number(isoMatch[1]),
      month: Number(isoMatch[2]),
      day: Number(isoMatch[3]),
      ymd: `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`,
    };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (dmyMatch) {
    return {
      year: Number(dmyMatch[3]),
      month: Number(dmyMatch[2]),
      day: Number(dmyMatch[1]),
      ymd: `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`,
    };
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return { year: y, month: Number(m), day: Number(d), ymd: `${y}-${m}-${d}` };
  }

  return null;
};

const parseAppointmentTimeParts = (rawTime) => {
  if (!rawTime) return { hour: 9, minute: 0 };
  const str = String(rawTime).trim();

  // 12-hour format e.g. "02:30 PM" or "9:05 am"
  const ampmMatch = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = Number(ampmMatch[2]);
    const period = ampmMatch[3].toUpperCase();
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return { hour, minute };
  }

  // 24-hour format e.g. "14:30" or "09:00:00"
  const h24Match = str.match(/^(\d{1,2}):(\d{2})/);
  if (h24Match) {
    return {
      hour: Math.min(23, Math.max(0, Number(h24Match[1]))),
      minute: Math.min(59, Math.max(0, Number(h24Match[2]))),
    };
  }

  return { hour: 9, minute: 0 };
};

const buildZonedStartEnd = (rawDate, rawTime, durationMinutes, timeZone) => {
  const dateParts = parseAppointmentDateParts(rawDate);
  if (!dateParts) return null;

  const { hour, minute } = parseAppointmentTimeParts(rawTime);
  const utcGuess = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day, hour, minute, 0));
  if (Number.isNaN(utcGuess.getTime())) return null;

  let offsetMs = 0;
  try {
    offsetMs = getTimeZoneOffsetMs(utcGuess, timeZone);
  } catch {
    offsetMs = 0;
  }

  const startDate = new Date(utcGuess.getTime() - offsetMs);
  const endDate = new Date(startDate.getTime() + Math.max(10, Number(durationMinutes) || 30) * 60 * 1000);

  return {
    ymd: dateParts.ymd,
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
  };
};

const resolveDoctorDuration = async (organizationId, doctorId) => {
  if (!doctorId) return 30;
  try {
    const query = { organizationId };
    if (/^[0-9a-fA-F]{24}$/.test(String(doctorId))) {
      query.$or = [{ _id: doctorId }, { doctorId: String(doctorId) }];
    } else {
      query.doctorId = String(doctorId);
    }
    const doc = await Doctor.findOne(query).select('slotDuration').lean();
    return doc?.slotDuration || 30;
  } catch {
    return 30;
  }
};

const buildAddressString = (org) => {
  if (!org) return '';
  const parts = [
    org.name,
    org.address?.street,
    org.address?.city,
    org.address?.state,
  ].filter(Boolean);
  return parts.join(', ');
};

const buildEventPayload = (appointment, org, startEnd, timeZone) => {
  const patientName =
    appointment.patientName ||
    [appointment.firstName, appointment.lastName].filter(Boolean).join(' ').trim() ||
    'Patient';

  const cleanDocName = appointment.doctorName
    ? `Dr. ${String(appointment.doctorName).replace(/^Dr\.?\s*/i, '').trim()}`
    : 'Doctor';

  const summary = `${patientName} - ${cleanDocName}`;

  const descLines = [
    `Clinic: ${org?.name || 'CMS Clinic'}`,
    appointment.shortId ? `Appointment ID: ${appointment.shortId}` : null,
    `Patient: ${patientName}`,
    appointment.patientPhone ? `Phone: ${appointment.patientPhone}` : null,
    `Doctor: ${cleanDocName}`,
    appointment.specialty ? `Specialty: ${appointment.specialty}` : null,
    `Status: ${(appointment.status || 'confirmed').toUpperCase()}`,
    appointment.reason ? `Reason: ${appointment.reason}` : null,
    appointment.symptoms ? `Symptoms: ${appointment.symptoms}` : null,
    appointment.notes ? `Notes: ${appointment.notes}` : null,
  ].filter(Boolean);

  return {
    summary,
    location: buildAddressString(org),
    description: descLines.join('\n'),
    start: {
      dateTime: startEnd.startIso,
      timeZone,
    },
    end: {
      dateTime: startEnd.endIso,
      timeZone,
    },
    status: 'confirmed',
  };
};

const getAuthorizedCalendarClient = async (organizationId) => {
  if (!isGoogleCalendarConfigured() || !organizationId) return null;

  const org = await Organization.findById(organizationId).select(
    '+googleCalendar.accessToken +googleCalendar.refreshToken'
  );
  if (!org?.googleCalendar?.connected || !org?.googleCalendar?.syncEnabled) {
    return null;
  }

  const refreshToken = decryptToken(org.googleCalendar.refreshToken);
  const accessToken = decryptToken(org.googleCalendar.accessToken);
  if (!refreshToken && !accessToken) return null;

  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({
    access_token: accessToken || undefined,
    refresh_token: refreshToken || undefined,
    expiry_date: org.googleCalendar.tokenExpiry
      ? new Date(org.googleCalendar.tokenExpiry).getTime()
      : undefined,
  });

  oauth2Client.on('tokens', async (tokens) => {
    try {
      const update = {};
      if (tokens.access_token) {
        update['googleCalendar.accessToken'] = encryptToken(tokens.access_token);
      }
      if (tokens.refresh_token) {
        update['googleCalendar.refreshToken'] = encryptToken(tokens.refresh_token);
      }
      if (tokens.expiry_date) {
        update['googleCalendar.tokenExpiry'] = new Date(tokens.expiry_date);
      }
      if (Object.keys(update).length > 0) {
        await Organization.findByIdAndUpdate(org._id, { $set: update });
      }
    } catch (err) {
      console.warn('[GoogleCalendar] Failed saving refreshed token:', err.message);
    }
  });

  return {
    org,
    calendar: google.calendar({ version: 'v3', auth: oauth2Client }),
    calendarId: org.googleCalendar.calendarId || 'primary',
  };
};

export const syncAppointmentToGoogleCalendar = async (appointmentDoc) => {
  try {
    if (!appointmentDoc?.organizationId) return null;
    const status = String(appointmentDoc.status || '').toLowerCase();
    if (status === 'cancelled') {
      if (appointmentDoc.googleEventId) {
        await deleteGoogleCalendarEvent(
          appointmentDoc.organizationId,
          appointmentDoc.googleEventId,
          appointmentDoc.googleCalendarId
        );
        if (appointmentDoc.constructor?.findByIdAndUpdate && appointmentDoc._id) {
          await appointmentDoc.constructor.findByIdAndUpdate(appointmentDoc._id, {
            $set: { googleEventId: null, googleCalendarId: null },
          });
        }
      }
      return null;
    }

    const clientCtx = await getAuthorizedCalendarClient(appointmentDoc.organizationId);
    if (!clientCtx) return null;

    const { org, calendar, calendarId } = clientCtx;
    const timeZone = org.settings?.timezone || 'Asia/Kolkata';
    const durationMins = await resolveDoctorDuration(org._id, appointmentDoc.doctorId);

    const rawDate = appointmentDoc.date || appointmentDoc.appointmentDate;
    const rawTime = appointmentDoc.time || appointmentDoc.appointmentTime;
    const startEnd = buildZonedStartEnd(rawDate, rawTime, durationMins, timeZone);
    if (!startEnd) return null;

    const eventBody = buildEventPayload(appointmentDoc, org, startEnd, timeZone);

    let eventId = appointmentDoc.googleEventId;
    const targetCalendarId = appointmentDoc.googleCalendarId || calendarId;

    if (eventId) {
      try {
        const updated = await calendar.events.update({
          calendarId: targetCalendarId,
          eventId,
          requestBody: eventBody,
        });
        eventId = updated.data.id;
      } catch (err) {
        const code = err?.code || err?.response?.status;
        if (code === 404 || code === 410) {
          const inserted = await calendar.events.insert({
            calendarId,
            requestBody: eventBody,
          });
          eventId = inserted.data.id;
        } else {
          throw err;
        }
      }
    } else {
      const inserted = await calendar.events.insert({
        calendarId,
        requestBody: eventBody,
      });
      eventId = inserted.data.id;
    }

    if (eventId && appointmentDoc.constructor?.findByIdAndUpdate && appointmentDoc._id) {
      await appointmentDoc.constructor.findByIdAndUpdate(appointmentDoc._id, {
        $set: {
          googleEventId: eventId,
          googleCalendarId: calendarId,
        },
      });
    }

    await Organization.findByIdAndUpdate(org._id, {
      $set: {
        'googleCalendar.lastSyncedAt': new Date(),
        'googleCalendar.lastSyncError': '',
      },
    });

    return eventId;
  } catch (err) {
    console.warn('[GoogleCalendar] Sync failed (non-blocking):', err.message);
    if (appointmentDoc?.organizationId) {
      Organization.findByIdAndUpdate(appointmentDoc.organizationId, {
        $set: { 'googleCalendar.lastSyncError': err.message },
      }).catch(() => {});
    }
    return null;
  }
};

export const syncCalendarTaskToGoogleCalendar = async (taskDoc) => {
  try {
    if (!taskDoc?.organizationId) return null;

    if (taskDoc.status === 'completed' || taskDoc.status === 'cancelled') {
      if (taskDoc.googleEventId) {
        await deleteGoogleCalendarEvent(
          taskDoc.organizationId,
          taskDoc.googleEventId,
          taskDoc.googleCalendarId
        );
        if (taskDoc.constructor?.findByIdAndUpdate && taskDoc._id) {
          await taskDoc.constructor.findByIdAndUpdate(taskDoc._id, {
            $set: { googleEventId: null, googleCalendarId: null },
          });
        }
      }
      return null;
    }

    const clientCtx = await getAuthorizedCalendarClient(taskDoc.organizationId);
    if (!clientCtx) return null;

    const { org, calendar, calendarId } = clientCtx;
    const timeZone = org.settings?.timezone || 'Asia/Kolkata';

    const startParts = parseAppointmentTimeParts(taskDoc.startTime);
    const endParts = parseAppointmentTimeParts(taskDoc.endTime);
    const diffMins =
      endParts.hour * 60 + endParts.minute - (startParts.hour * 60 + startParts.minute);
    const durationMinutes = diffMins >= 15 ? diffMins : 60;

    const startEnd = buildZonedStartEnd(taskDoc.date, taskDoc.startTime, durationMinutes, timeZone);
    if (!startEnd) return null;

    const typeLabelMap = {
      task: 'Task',
      program: 'Program',
      reminder: 'Reminder',
      meeting: 'Meeting',
      out_of_office: 'Out of office',
    };
    const label = typeLabelMap[taskDoc.eventType] || 'Task';

    const descLines = [
      `Clinic: ${org?.name || 'CMS Clinic'}`,
      `Type: ${label}`,
      taskDoc.teamMemberName ? `Team member: ${taskDoc.teamMemberName}` : null,
      taskDoc.description ? `\n${taskDoc.description}` : null,
    ].filter(Boolean);

    const recurrenceMap = {
      daily: ['RRULE:FREQ=DAILY'],
      weekly: ['RRULE:FREQ=WEEKLY'],
      monthly: ['RRULE:FREQ=MONTHLY'],
    };

    const eventBody = {
      summary: `[${label}] ${taskDoc.title || label}`,
      location: buildAddressString(org),
      description: descLines.join('\n'),
      start: {
        dateTime: startEnd.startIso,
        timeZone,
      },
      end: {
        dateTime: startEnd.endIso,
        timeZone,
      },
      ...(recurrenceMap[taskDoc.repeat] ? { recurrence: recurrenceMap[taskDoc.repeat] } : {}),
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 0 },
          { method: 'popup', minutes: 10 },
        ],
      },
      status: 'confirmed',
    };

    let eventId = taskDoc.googleEventId;
    const targetCalendarId = taskDoc.googleCalendarId || calendarId;

    if (eventId) {
      try {
        const updated = await calendar.events.update({
          calendarId: targetCalendarId,
          eventId,
          requestBody: eventBody,
        });
        eventId = updated.data.id;
      } catch (err) {
        const code = err?.code || err?.response?.status;
        if (code === 404 || code === 410) {
          const inserted = await calendar.events.insert({
            calendarId,
            requestBody: eventBody,
          });
          eventId = inserted.data.id;
        } else {
          throw err;
        }
      }
    } else {
      const inserted = await calendar.events.insert({
        calendarId,
        requestBody: eventBody,
      });
      eventId = inserted.data.id;
    }

    if (eventId && taskDoc.constructor?.findByIdAndUpdate && taskDoc._id) {
      await taskDoc.constructor.findByIdAndUpdate(taskDoc._id, {
        $set: {
          googleEventId: eventId,
          googleCalendarId: calendarId,
        },
      });
    }

    await Organization.findByIdAndUpdate(org._id, {
      $set: {
        'googleCalendar.lastSyncedAt': new Date(),
        'googleCalendar.lastSyncError': '',
      },
    });

    return eventId;
  } catch (err) {
    console.warn('[GoogleCalendar] Task sync failed (non-blocking):', err.message);
    return null;
  }
};

export const deleteGoogleCalendarEvent = async (
  organizationId,
  googleEventId,
  googleCalendarId
) => {
  try {
    if (!organizationId || !googleEventId) return;
    const clientCtx = await getAuthorizedCalendarClient(organizationId);
    if (!clientCtx) return;

    const { org, calendar, calendarId } = clientCtx;
    try {
      await calendar.events.delete({
        calendarId: googleCalendarId || calendarId,
        eventId: googleEventId,
      });
    } catch (err) {
      const code = err?.code || err?.response?.status;
      if (code !== 404 && code !== 410) {
        throw err;
      }
    }

    await Organization.findByIdAndUpdate(org._id, {
      $set: {
        'googleCalendar.lastSyncedAt': new Date(),
        'googleCalendar.lastSyncError': '',
      },
    });
  } catch (err) {
    console.warn('[GoogleCalendar] Delete event failed (non-blocking):', err.message);
  }
};

export const syncExistingUpcomingAppointments = async (organizationId) => {
  const clientCtx = await getAuthorizedCalendarClient(organizationId);
  if (!clientCtx) {
    return { syncedCount: 0, skippedCount: 0 };
  }

  const { org } = clientCtx;
  const timeZone = org.settings?.timezone || 'Asia/Kolkata';
  const todayYmd = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const unsyncedFilter = {
    organizationId: org._id,
    $or: [{ googleEventId: null }, { googleEventId: { $exists: false } }, { googleEventId: '' }],
    status: { $nin: ['cancelled', 'completed', 'missed', 'checkout'] },
  };

  const [pendingList, confirmedList, oldList] = await Promise.all([
    PendingAppointment.find(unsyncedFilter),
    ConfirmedAppointment.find(unsyncedFilter),
    OldAppointment.find(unsyncedFilter),
  ]);

  const allCandidates = [...pendingList, ...confirmedList, ...oldList];
  const upcoming = allCandidates.filter((appt) => {
    const parts = parseAppointmentDateParts(appt.date || appt.appointmentDate);
    return parts && parts.ymd >= todayYmd;
  });

  let syncedCount = 0;
  let skippedCount = 0;

  for (const appt of upcoming) {
    const eventId = await syncAppointmentToGoogleCalendar(appt);
    if (eventId) {
      syncedCount += 1;
    } else {
      skippedCount += 1;
    }
  }

  await Organization.findByIdAndUpdate(org._id, {
    $set: {
      'googleCalendar.lastSyncedAt': new Date(),
      'googleCalendar.lastSyncCount': syncedCount,
    },
  });

  return { syncedCount, skippedCount };
};

export const listExternalGoogleCalendarEvents = async (
  organizationId,
  { timeMin, timeMax } = {}
) => {
  const clientCtx = await getAuthorizedCalendarClient(organizationId);
  if (!clientCtx) {
    return { connected: false, googleEmail: '', events: [] };
  }

  const { org, calendar, calendarId } = clientCtx;
  const now = Date.now();
  const minDate = timeMin ? new Date(timeMin) : new Date(now - 30 * 86400000);
  const maxDate = timeMax ? new Date(timeMax) : new Date(now + 90 * 86400000);

  const safeMin = Number.isNaN(minDate.getTime())
    ? new Date(now - 30 * 86400000).toISOString()
    : minDate.toISOString();
  const safeMax = Number.isNaN(maxDate.getTime())
    ? new Date(now + 90 * 86400000).toISOString()
    : maxDate.toISOString();

  try {
    const [gcalRes, pendingIds, confirmedIds, oldIds, taskIds] = await Promise.all([
      calendar.events.list({
        calendarId,
        timeMin: safeMin,
        timeMax: safeMax,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 250,
      }),
      PendingAppointment.find({ organizationId: org._id, googleEventId: { $ne: null } })
        .select('googleEventId')
        .lean(),
      ConfirmedAppointment.find({ organizationId: org._id, googleEventId: { $ne: null } })
        .select('googleEventId')
        .lean(),
      OldAppointment.find({ organizationId: org._id, googleEventId: { $ne: null } })
        .select('googleEventId')
        .lean(),
      CalendarTask.find({ organizationId: org._id, googleEventId: { $ne: null } })
        .select('googleEventId')
        .lean(),
    ]);

    const knownOviaanIds = new Set(
      [...pendingIds, ...confirmedIds, ...oldIds, ...taskIds]
        .map((doc) => doc.googleEventId)
        .filter(Boolean)
    );

    const rawItems = Array.isArray(gcalRes?.data?.items) ? gcalRes.data.items : [];
    const events = rawItems
      .filter((ev) => ev && ev.status !== 'cancelled' && ev.id && !knownOviaanIds.has(ev.id))
      .map((ev) => {
        const isAllDay = Boolean(ev.start?.date && !ev.start?.dateTime);
        return {
          id: `gcal-${ev.id}`,
          googleEventId: ev.id,
          title: ev.summary || '(Busy / Google Event)',
          description: ev.description || '',
          location: ev.location || '',
          htmlLink: ev.htmlLink || '',
          hangoutLink: ev.hangoutLink || '',
          start: ev.start?.dateTime || (ev.start?.date ? `${ev.start.date}T09:00:00` : ''),
          end: ev.end?.dateTime || (ev.end?.date ? `${ev.end.date}T10:00:00` : ''),
          startDateYmd: ev.start?.date || '',
          allDay: isAllDay,
          organizerEmail: ev.organizer?.email || org.googleCalendar?.googleEmail || '',
          source: 'google_calendar',
        };
      });

    return {
      connected: true,
      googleEmail: org.googleCalendar?.googleEmail || '',
      events,
    };
  } catch (err) {
    console.warn('[GoogleCalendar] Failed fetching external events:', err.message);
    return {
      connected: Boolean(org.googleCalendar?.connected),
      googleEmail: org.googleCalendar?.googleEmail || '',
      events: [],
      error: err.message,
    };
  }
};
