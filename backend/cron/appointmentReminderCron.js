import cron from 'node-cron';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import Organization from '../models/Organization.js';
import { sendWhatsAppTemplate } from '../services/whatsappService.js';
import { sanitizePhone } from '../utils/phoneUtils.js';

const getIstDateString = (dateObj = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj);

const formatOrganizationAddress = (org) => {
  if (!org) return 'Clinic Front Desk';

  if (Array.isArray(org.practiceLocations) && org.practiceLocations.length > 0) {
    const preferredPhysical =
      org.practiceLocations.find((loc) => loc.type === 'physical' && loc.isDefault) ||
      org.practiceLocations.find((loc) => loc.type === 'physical');
    const physicalText = String(preferredPhysical?.address || preferredPhysical?.subtitle || '').trim();
    if (physicalText) return physicalText;
  }

  const addr = org.address;
  if (typeof addr === 'string' && addr.trim()) return addr.trim();
  if (addr && typeof addr === 'object') {
    const parts = [addr.street, addr.city, addr.state, addr.zipCode, addr.country]
      .map((part) => String(part || '').trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
  }

  return 'Clinic Front Desk';
};

const formatDoctorDisplay = (name = '') => {
  const clean = String(name || '').trim().replace(/^Dr\.?\s+/i, '');
  return clean ? `Dr. ${clean}` : 'Doctor';
};

/**
 * Sends 8:30 AM IST morning reminders strictly to confirmed appointments scheduled for
 * today's IST date that were booked on a previous day (createdAt < startOfIstDay),
 * and ONLY for organizations where an Admin has explicitly enabled
 * `settings.morningAppointmentReminderEnabled === true` (disabled by default).
 */
let isMorningReminderRunning = false;

export const runMorningAppointmentReminderJob = async () => {
  if (isMorningReminderRunning) {
    console.warn('[Cron] Skipping 8:30 AM Morning Reminder: previous run still active');
    return { total: 0, success: 0, failed: 0, skipped: 0, skippedDueToLock: true };
  }
  isMorningReminderRunning = true;
  console.log(`[Cron] Running 8:30 AM Same-Day Appointment Reminders at ${new Date().toISOString()}...`);
  try {
    const enabledOrgs = await Organization.find({
      'settings.morningAppointmentReminderEnabled': true,
      status: { $in: ['active', 'trial'] },
    }).select('_id name branding address practiceLocations settings');

    if (!enabledOrgs || enabledOrgs.length === 0) {
      console.log(
        '[Cron] 8:30 AM Morning Reminder skipped: no organizations have automatic morning reminders enabled (disabled by default).'
      );
      return { total: 0, success: 0, failed: 0, skipped: 0 };
    }

    const enabledOrgMap = new Map(
      enabledOrgs.map((org) => [org._id.toString(), org])
    );
    const enabledOrgIds = enabledOrgs.map((org) => org._id);

    const todayIstStr = getIstDateString(new Date());
    const startOfIstDay = new Date(`${todayIstStr}T00:00:00.000+05:30`);

    console.log(
      `[Cron] Searching future-booked appointments scheduled for IST date: ${todayIstStr} across ${enabledOrgIds.length} enabled organization(s)`
    );

    const appointments = await ConfirmedAppointment.find({
      organizationId: { $in: enabledOrgIds },
      status: 'confirmed',
      morningReminderSent: { $ne: true },
      createdAt: { $lt: startOfIstDay },
      $or: [
        { date: todayIstStr },
        { appointmentDate: todayIstStr },
      ],
    });

    if (appointments.length === 0) {
      console.log('[Cron] No future-booked appointments found for today needing 8:30 AM reminder.');
      return { total: 0, success: 0, failed: 0, skipped: 0 };
    }

    const templateName =
      process.env.WHATSAPP_MORNING_APPOINTMENT_TEMPLATE ||
      'appointment_today_morning_reminder';
    const templateLang =
      process.env.WHATSAPP_MORNING_APPOINTMENT_LANG ||
      process.env.WHATSAPP_OTP_TEMPLATE_LANG ||
      'en';

    let successCount = 0;
    let failureCount = 0;
    let skipCount = 0;

    for (const app of appointments) {
      const org = app.organizationId
        ? enabledOrgMap.get(app.organizationId.toString())
        : null;

      if (!org || org.settings?.morningAppointmentReminderEnabled !== true) {
        skipCount++;
        continue;
      }

      if (!app.patientPhone) {
        skipCount++;
        continue;
      }

      let whatsappMobile = String(app.patientPhone).trim();
      if (/^\d{10}$/.test(whatsappMobile)) {
        whatsappMobile = `91${whatsappMobile}`;
      }
      const sanitizedMobile = sanitizePhone(whatsappMobile);

      if (!sanitizedMobile) {
        skipCount++;
        continue;
      }

      // Atomically claim morningReminderSent before calling Meta API to avoid duplicates
      const claimed = await ConfirmedAppointment.findOneAndUpdate(
        {
          _id: app._id,
          status: 'confirmed',
          morningReminderSent: { $ne: true },
        },
        { $set: { morningReminderSent: true } },
        { new: true }
      );
      if (!claimed) {
        skipCount++;
        continue;
      }

      try {
        const clinicName = org?.branding?.clinicName || org?.name || 'Our Clinic';
        const clinicAddress = formatOrganizationAddress(org);
        const patientName =
          app.patientName ||
          `${app.firstName || ''} ${app.lastName || ''}`.trim() ||
          'Patient';
        const doctorName = formatDoctorDisplay(app.doctorName);
        const timeSlot = app.time || 'Scheduled Time';

        const response = await sendWhatsAppTemplate(
          sanitizedMobile,
          templateName,
          templateLang,
          [
            patientName,   // {{1}} Patient Name
            timeSlot,      // {{2}} Appointment Time Slot Today
            doctorName,    // {{3}} Doctor Name
            clinicName,    // {{4}} Clinic Name
            clinicAddress, // {{5}} Clinic Address / Location
          ],
          [],
          {
            organizationId: app.organizationId,
            chargeCredit: true,
            messageType: 'APPOINTMENT_MORNING_REMINDER',
            relatedEntityType: 'Appointment',
            relatedEntityId: app._id,
            metadata: {
              source: 'appointmentMorningReminderCron',
              templateName,
              appointmentDate: todayIstStr,
            },
          }
        );

        if (response && response.messages) {
          successCount++;
        } else {
          throw new Error('Invalid response from WhatsApp API');
        }
      } catch (waError) {
        await ConfirmedAppointment.updateOne(
          { _id: app._id },
          { $set: { morningReminderSent: false } }
        ).catch(() => {});
        failureCount++;
        console.error(
          `[Cron] Failed 8:30 AM reminder for appointment ${app._id}:`,
          waError.message
        );
      }
    }

    console.log(
      `[Cron] 8:30 AM Morning Reminder Complete: Total: ${appointments.length}, Success: ${successCount}, Failed: ${failureCount}, Skipped: ${skipCount}`
    );
    return { total: appointments.length, success: successCount, failed: failureCount, skipped: skipCount };
  } catch (error) {
    console.error('[Cron] Error in 8:30 AM Appointment Reminder cron:', error);
    return { total: 0, success: 0, failed: 0, skipped: 0, error: error.message };
  } finally {
    isMorningReminderRunning = false;
  }
};

/**
 * Setup cron job for Patient Same-Day 8:30 AM Morning Appointment Reminders.
 * (Admin 8:00 AM daily summary lives separately in dailyAdminSummaryCron.js and stays active.)
 */
export const setupAppointmentReminderCron = () => {
  const morningSchedule = process.env.WHATSAPP_MORNING_REMINDER_SCHEDULE || '30 8 * * *';

  cron.schedule(
    morningSchedule,
    async () => {
      await runMorningAppointmentReminderJob();
    },
    {
      scheduled: true,
      timezone: 'Asia/Kolkata',
    }
  );

  console.log(`[Cron] 8:30 AM Morning Appointment Reminder scheduled (${morningSchedule} Asia/Kolkata)`);
};
