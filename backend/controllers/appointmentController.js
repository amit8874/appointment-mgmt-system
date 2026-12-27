import mongoose from 'mongoose';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import Billing from '../models/Billing.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import OldAppointment from '../models/Appointment.js';
import Notification from '../models/Notification.js';
import Patient from '../models/PaitentEditProfile.js';
import Doctor from '../models/Doctor.js';
import User from '../models/User.js';
import Counter from '../models/Counter.js';
import PatientNote from '../models/PatientNote.js';
import { incrementUsage } from '../middleware/subscription.js';
import { generatePatientId, getMonthlyPrefix } from '../utils/idGenerator.js';
import Organization from '../models/Organization.js';
import { sendWhatsAppTemplate } from '../services/whatsappService.js';
import { sanitizePhone, normalizeMobileLast10 } from '../utils/phoneUtils.js';
import OTP from '../models/OTP.js';
import { syncPatientDataToDependents } from '../utils/patientSync.js';
import { formatPatientFullName, cleanPatientName, sanitizePatientNames, splitPatientFullName } from '../utils/nameUtils.js';
import { syncAppointmentToGoogleCalendar, deleteGoogleCalendarEvent } from '../services/googleCalendarService.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import { resolveAppointmentStatusPair } from '../utils/calendarStatuses.js';
import { formatDateDDMMYYYY, getIstDateYMD } from '../utils/dateUtils.js';
import { issueOtpRecord, verifyAndConsumeOtpRecord } from '../utils/otpHelper.js';
import { escapeRegex } from '../utils/securityHelpers.js';

const getIstNowDateAndTime = () => {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const dateStr = getIstDateYMD();
  const timeStr = `${String(istNow.getUTCHours()).padStart(2, '0')}:${String(istNow.getUTCMinutes()).padStart(2, '0')}`;
  return { dateStr, timeStr, istNow };
};

const resolveOrgDoctor = async (organizationId, doctorId, doctorName = '') => {
  const orgScope = organizationId ? { organizationId } : {};
  let docObj = null;
  if (doctorId) {
    if (mongoose.Types.ObjectId.isValid(doctorId)) {
      docObj = await Doctor.findOne({ _id: doctorId, ...orgScope });
    }
    if (!docObj) {
      docObj = await Doctor.findOne({ doctorId: String(doctorId), ...orgScope });
    }
  }
  if (!docObj && doctorName && organizationId) {
    const cleanName = escapeRegex(String(doctorName).replace(/^Dr\.?\s*/i, '').trim());
    if (cleanName) {
      docObj = await Doctor.findOne({
        organizationId,
        name: { $regex: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') },
      });
    }
  }
  return docObj;
};

const buildDoctorSlotMatchClauses = (docObj, fallbackDoctorId = '', fallbackDoctorName = '') => {
  const doctorMatchClauses = [];
  const docIdStr = docObj?._id ? docObj._id.toString() : '';
  const docCustomId = docObj?.doctorId ? docObj.doctorId.trim() : null;
  const docName = (docObj?.name || fallbackDoctorName || '').trim();

  if (docIdStr) {
    doctorMatchClauses.push({ doctorId: docIdStr });
    if (mongoose.Types.ObjectId.isValid(docIdStr)) {
      doctorMatchClauses.push({ doctorId: docObj._id });
    }
  } else if (fallbackDoctorId) {
    doctorMatchClauses.push({ doctorId: String(fallbackDoctorId) });
    if (mongoose.Types.ObjectId.isValid(fallbackDoctorId)) {
      doctorMatchClauses.push({ doctorId: new mongoose.Types.ObjectId(fallbackDoctorId) });
    }
  }

  if (docCustomId) {
    if (docName) {
      const cleanName = escapeRegex(docName.replace(/^Dr\.?\s*/i, '').trim());
      doctorMatchClauses.push({
        doctorId: docCustomId,
        $or: [
          { doctorName: { $regex: new RegExp(cleanName, 'i') } },
          { doctorName: { $exists: false } },
          { doctorName: null },
          { doctorName: '' }
        ]
      });
    } else {
      doctorMatchClauses.push({ doctorId: docCustomId });
    }
  }

  if (docName) {
    const cleanName = escapeRegex(docName.replace(/^Dr\.?\s*/i, '').trim());
    if (cleanName) {
      doctorMatchClauses.push({
        doctorName: { $regex: new RegExp(`^(\\s*Dr\\.?\\s*)?${cleanName}\\s*$`, 'i') }
      });
    }
  }

  return doctorMatchClauses;
};

const hasDoctorSlotConflict = async ({
  organizationId,
  date,
  time,
  docObj,
  doctorId,
  doctorName = '',
  excludeAppointmentId = null,
}) => {
  if (!date || !time) return false;
  const doctorClauses = buildDoctorSlotMatchClauses(docObj, doctorId, doctorName);
  if (doctorClauses.length === 0) return false;

  const baseFilter = {
    ...(organizationId ? { organizationId } : {}),
    date,
    time,
    ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
    $or: doctorClauses,
  };

  const [pending, confirmed, oldActive] = await Promise.all([
    PendingAppointment.findOne(baseFilter).select('_id').lean(),
    ConfirmedAppointment.findOne(baseFilter).select('_id').lean(),
    OldAppointment.findOne({ ...baseFilter, status: { $nin: ['cancelled', 'missed'] } }).select('_id').lean(),
  ]);

  return Boolean(pending || confirmed || oldActive);
};

const verifyCallerOwnsPatientAppointmentScope = async (patientIdParam, req) => {
  const role = String(req.user?.role || '').toLowerCase();
  if (role === 'superadmin') return true;
  if (['orgadmin', 'admin', 'doctor', 'receptionist'].includes(role)) return true;
  if (role !== 'patient') return false;
  if (String(req.user._id) === String(patientIdParam)) return true;
  const userMobile = normalizeMobileLast10(req.user?.mobile || '');
  const patientOr = [{ patientId: String(patientIdParam) }];
  if (mongoose.Types.ObjectId.isValid(patientIdParam)) {
    patientOr.push({ _id: patientIdParam });
  }
  const p = await Patient.findOne({ $or: patientOr }).select('userId mobile').lean().catch(() => null);
  if (!p) return false;
  const patMobile = normalizeMobileLast10(p.mobile || '');
  return Boolean(
    (p.userId && String(p.userId) === String(req.user._id)) ||
    (userMobile && patMobile && userMobile === patMobile)
  );
};

/**
 * Helper to safely create or update a Simple Patient / Appointment Note
 * in PatientNote (strictly separated from Clinical Notes).
 */
const saveAppointmentPatientNote = async ({
  organizationId,
  patientId,
  doctorId,
  doctorName,
  appointmentId,
  patientName,
  patientPhone,
  date,
  time,
  title,
  note,
  contentHtml,
  noteStatus,
  noteDateTime,
  editorRole,
  medicalCodes,
  attachments,
  signatureSnapshot,
  tags,
  noteType,
  noteSource = 'appointment',
  priority,
  userId,
  userRole
}) => {
  const hasRichContent = Boolean(
    (typeof note === 'string' && note.trim()) ||
    (typeof contentHtml === 'string' && contentHtml.replace(/<[^>]+>/g, '').trim())
  );
  if (!hasRichContent) return null;
  try {
    const trimmedNote = (typeof note === 'string' && note.trim())
      ? note.trim()
      : (typeof contentHtml === 'string' ? contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');

    // Resolve sequential display patientId (e.g. '2026120001') to Patient._id so notes stay isolated per patient
    let resolvedPatientObjId;
    if (patientId && mongoose.Types.ObjectId.isValid(patientId)) {
      resolvedPatientObjId = patientId;
    } else if (patientId && organizationId) {
      const matchedPat = await Patient.findOne({ organizationId, patientId: String(patientId) })
        .select('_id')
        .lean();
      if (matchedPat?._id) resolvedPatientObjId = matchedPat._id;
    }

    const recentThreshold = new Date(Date.now() - 5 * 60 * 1000); // 5 minutes
    const orConditions = [];
    if (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) {
      orConditions.push({ appointmentId, isDeleted: false });
    }
    const matchCond = {
      note: trimmedNote,
      isDeleted: false,
      createdAt: { $gte: recentThreshold }
    };
    if (resolvedPatientObjId) {
      matchCond.patientId = resolvedPatientObjId;
    } else if (patientName) {
      matchCond.patientName = patientName;
    }
    orConditions.push(matchCond);

    const existingNote = await PatientNote.findOne({
      organizationId,
      isDeleted: false,
      $or: orConditions
    });

    if (existingNote) {
      let dirty = false;
      if (appointmentId && (!existingNote.appointmentId || String(existingNote.appointmentId) !== String(appointmentId))) {
        existingNote.appointmentId = appointmentId;
        dirty = true;
      }
      if (trimmedNote && existingNote.note !== trimmedNote) {
        existingNote.note = trimmedNote;
        dirty = true;
      }
      if (title && existingNote.title !== title) {
        existingNote.title = title;
        dirty = true;
      }
      if (date && existingNote.appointmentDate !== date) {
        existingNote.appointmentDate = date;
        dirty = true;
      }
      if (time !== undefined && existingNote.appointmentTime !== time) {
        existingNote.appointmentTime = time;
        dirty = true;
      }
      if (doctorName && existingNote.doctorName !== doctorName) {
        existingNote.doctorName = doctorName;
        dirty = true;
      }
      if (resolvedPatientObjId && !existingNote.patientId) {
        existingNote.patientId = resolvedPatientObjId;
        dirty = true;
      }
      if (dirty) {
        await existingNote.save();
      }
      return existingNote;
    }

    const finalStatus = noteStatus === 'signed' ? 'signed' : 'draft';
    return await PatientNote.create({
      organizationId,
      patientId: resolvedPatientObjId,
      doctorId: (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) ? doctorId : undefined,
      appointmentId: (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) ? appointmentId : undefined,
      patientName: patientName || '',
      patientPhone: patientPhone || '',
      doctorName: doctorName || '',
      appointmentDate: date || '',
      appointmentTime: time || '',
      noteCategory: 'patient',
      noteSource: noteSource || 'appointment',
      title: title || 'Appointment Note',
      note: trimmedNote,
      contentHtml: contentHtml || '',
      status: finalStatus,
      signedAt: finalStatus === 'signed' ? new Date() : undefined,
      noteDateTime: noteDateTime ? new Date(noteDateTime) : new Date(),
      editorRole: editorRole || 'Editor',
      medicalCodes: Array.isArray(medicalCodes) ? medicalCodes : [],
      attachments: Array.isArray(attachments) ? attachments : [],
      signatureSnapshot: finalStatus === 'signed' && signatureSnapshot ? signatureSnapshot : undefined,
      tags: Array.isArray(tags) ? tags : [],
      noteType: noteType || 'appointment',
      visibility: 'both',
      priority: priority || 'medium',
      createdBy: (userId && mongoose.Types.ObjectId.isValid(userId)) ? userId : undefined,
      createdByRole: userRole || 'receptionist'
    });
  } catch (err) {
    console.error('[AppointmentController] Error in saveAppointmentPatientNote:', err);
    return null;
  }
};

/**
 * Helper to send a dedicated WhatsApp appointment alert to the selected doctor.
 * Template:
 * Hello Dr. {{1}},
 * A new patient appointment has been scheduled for you at {{2}}.
 * Appointment Details:
 * • Patient Name: {{3}}
 * • Date: {{4}}
 * • Slot Time: {{5}}
 * Thank You.
 * Team Oviaan.
 */
const sendDoctorAppointmentWhatsApp = async ({
  organizationId,
  doctorId,
  doctorName,
  patientName,
  date,
  time,
  appointmentId,
  req
}) => {
  try {
    let doctorPhone = '';
    const targetDoctor = await resolveOrgDoctor(organizationId, doctorId, doctorName);

    if (targetDoctor) {
      doctorPhone = targetDoctor.phone || targetDoctor.mobile;
      if (!doctorPhone && targetDoctor.userId) {
        const docUser = await User.findById(targetDoctor.userId);
        doctorPhone = docUser?.mobile || docUser?.phone;
      }
    }

    if (!doctorPhone) {
      console.warn(`[WhatsApp] Cannot send doctor alert: No phone number found for doctor ${doctorName || doctorId}`);
      return null;
    }

    const sanitizedDocMobile = sanitizePhone(doctorPhone);
    const docTemplate = process.env.WHATSAPP_DOCTOR_APPOINTMENT_TEMPLATE || 'doctor_appointment_notification';
    const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

    const organization = await Organization.findById(organizationId);
    const clinicName = organization?.name || 'our clinic';

    const formattedDate = formatDateDDMMYYYY(date, 'Not Specified');
    const formattedTime = time || 'Not Specified';
    const cleanDoctorName = (targetDoctor?.name || doctorName || 'Doctor').replace(/^Dr\.?\s*/i, '');

    const waResponse = await sendWhatsAppTemplate(
      sanitizedDocMobile,
      docTemplate,
      templateLang,
      [
        cleanDoctorName,          // {{1}}: Doctor Name
        clinicName,               // {{2}}: Clinic Name
        patientName || 'Patient', // {{3}}: Patient Name
        formattedDate,            // {{4}}: Date
        formattedTime             // {{5}}: Slot Time
      ],
      [],
      {
        organizationId,
        chargeCredit: true,
        messageType: 'DOCTOR_APPOINTMENT_ALERT',
        relatedEntityType: 'Appointment',
        relatedEntityId: appointmentId,
        metadata: {
          source: 'appointmentController',
          templateName: docTemplate,
          doctorId: targetDoctor?._id || doctorId,
          doctorPhone: sanitizedDocMobile
        },
        io: req?.app?.get ? req.app.get('io') : undefined
      }
    );

    if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
      console.log(`[WhatsApp] Doctor alert sent to ${cleanDoctorName} (${sanitizedDocMobile}). ID: ${waResponse.messages[0].id}`);
    }

    return waResponse;
  } catch (err) {
    console.error('Error sending doctor WhatsApp alert:', err);
    return null;
  }
};

const formatDisplayPhone = (rawPhone) => {
  const raw = String(rawPhone || '').trim();
  if (!raw) return 'Not Provided';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2)}`;
  if (raw.startsWith('+')) return raw;
  return digits ? `+${digits}` : raw;
};

/**
 * Sends a WhatsApp alert to the clinic's registered Admin/Owner mobile number
 * when a patient books an appointment via the Oviaan public portal.
 * Template: doctor_oviaan_booking_alert
 * Body:
 * Hello Dr. {{1}},
 * You have received a new online appointment booking via Oviaan for {{2}}.
 * Appointment Details:
 * • Patient Name: {{3}}
 * • Patient Phone: {{4}}
 * • Date: {{5}}
 * • Slot Time: {{6}}
 * Please contact the patient for confirmation or more details.
 * Thank you,
 * Team Oviaan
 */
const sendAdminOviaanPublicBookingWhatsApp = async ({
  organizationId,
  doctorName,
  patientName,
  patientPhone,
  date,
  time,
  appointmentId,
  req,
}) => {
  try {
    const org = await Organization.findById(organizationId)
      .select('name phone ownerId')
      .lean();
    if (!org) {
      console.warn(`[WhatsApp] Cannot send Oviaan admin alert: Organization ${organizationId} not found`);
      return null;
    }

    const owner = org.ownerId
      ? await User.findById(org.ownerId).select('name mobile').lean()
      : null;

    let adminPhone = owner?.mobile || org.phone || '';
    if (!adminPhone) {
      const fallbackAdmin = await User.findOne({
        organizationId,
        role: { $in: ['orgadmin', 'admin'] },
        mobile: { $exists: true, $ne: '' },
      })
        .select('name mobile')
        .lean();
      adminPhone = fallbackAdmin?.mobile || '';
    }

    const sanitizedAdminMobile = sanitizePhone(adminPhone);
    if (!sanitizedAdminMobile) {
      console.warn(`[WhatsApp] Cannot send Oviaan admin alert: No registered admin mobile found for org ${organizationId}`);
      return null;
    }

    const templateName =
      process.env.WHATSAPP_DOCTOR_OVIAAN_BOOKING_TEMPLATE || 'doctor_oviaan_booking_alert';
    const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
    const clinicName = org.name || 'our clinic';
    const cleanDoctorName =
      (doctorName || owner?.name || 'Doctor').replace(/^Dr\.?\s*/i, '').trim() || 'Doctor';
    const displayPatientPhone = formatDisplayPhone(patientPhone);
    const formattedDate = formatDateDDMMYYYY(date, 'Not Specified');
    const formattedTime = time || 'Not Specified';

    const waResponse = await sendWhatsAppTemplate(
      sanitizedAdminMobile,
      templateName,
      templateLang,
      [
        cleanDoctorName,          // {{1}}: Doctor Name
        clinicName,               // {{2}}: Clinic Name
        patientName || 'Patient', // {{3}}: Patient Name
        displayPatientPhone,      // {{4}}: Patient Phone
        formattedDate,            // {{5}}: Date
        formattedTime,            // {{6}}: Slot Time
      ],
      [],
      {
        organizationId,
        chargeCredit: true,
        messageType: 'DOCTOR_OVIAAN_BOOKING_ALERT',
        relatedEntityType: 'Appointment',
        relatedEntityId: appointmentId,
        metadata: {
          source: 'appointmentController_publicBooking',
          templateName,
          adminPhone: sanitizedAdminMobile,
          patientPhone: displayPatientPhone,
        },
        io: req?.app?.get ? req.app.get('io') : undefined,
      }
    );

    if (waResponse?.messages?.[0]?.id) {
      console.log(
        `[WhatsApp] Oviaan public booking admin alert sent to ${sanitizedAdminMobile}. ID: ${waResponse.messages[0].id}`
      );
    }
    return waResponse;
  } catch (err) {
    console.error('[WhatsApp] Error sending Oviaan public booking admin alert:', err?.response?.data || err.message);
    return null;
  }
};

/**
 * Enriches appointment objects with `isOviaanBooked` whenever either the appointment itself
 * or the linked Patient record was acquired/booked through the Oviaan public portal.
 */
const attachOviaanPatientFlag = async (appointmentsList, organizationId = null) => {
  if (!Array.isArray(appointmentsList) || appointmentsList.length === 0) {
    return [];
  }

  const rawIds = [
    ...new Set(
      appointmentsList
        .map((a) => (a?.patientId ? String(a.patientId).trim() : ''))
        .filter(Boolean)
    ),
  ];

  if (rawIds.length === 0) {
    return appointmentsList.map((a) => ({
      ...a,
      isOviaanBooked: Boolean(a?.isOviaanBooked || a?.bookingSource === 'public_website'),
    }));
  }

  const objectIds = rawIds
    .filter((id) => mongoose.Types.ObjectId.isValid(id) && String(id).length === 24)
    .map((id) => new mongoose.Types.ObjectId(id));

  const oviaanPatients = await Patient.find({
    ...(organizationId ? { organizationId } : {}),
    $and: [
      {
        $or: [
          { patientId: { $in: rawIds } },
          ...(objectIds.length > 0 ? [{ _id: { $in: objectIds } }] : []),
        ],
      },
      {
        $or: [{ isOviaanBooked: true }, { bookingSource: 'public_website' }],
      },
    ],
  })
    .select('_id patientId')
    .lean();

  const oviaanKeys = new Set();
  oviaanPatients.forEach((p) => {
    if (p.patientId) oviaanKeys.add(String(p.patientId));
    if (p._id) oviaanKeys.add(String(p._id));
  });

  return appointmentsList.map((a) => {
    const pid = a?.patientId ? String(a.patientId).trim() : '';
    const isOviaan = Boolean(
      a?.isOviaanBooked ||
      a?.bookingSource === 'public_website' ||
      (pid && oviaanKeys.has(pid))
    );
    return {
      ...a,
      isOviaanBooked: isOviaan,
      ...(isOviaan && !a.bookingSource ? { bookingSource: 'public_website' } : {}),
    };
  });
};

export const getDoctorAppointments = async (req, res) => {
  try {
    const { doctorId } = req.params;
    const organizationId = req.tenantId;

    if (String(req.user?.role || '').toLowerCase() === 'doctor') {
      const doctorDoc = await Doctor.findOne({
        organizationId,
        $or: [
          ...(mongoose.Types.ObjectId.isValid(doctorId) ? [{ _id: doctorId }] : []),
          { doctorId },
        ]
      }).lean();
      const userMobile = normalizeMobileLast10(req.user?.mobile || '');
      const docMobile = normalizeMobileLast10(doctorDoc?.phone || '');
      const ownsDoctor =
        String(req.user._id) === String(doctorId) ||
        (doctorDoc &&
          ((req.user.email && doctorDoc.email && req.user.email.toLowerCase() === doctorDoc.email.toLowerCase()) ||
            (userMobile && docMobile && userMobile === docMobile)));
      if (!ownsDoctor) {
        return res.status(403).json({ message: 'Not authorized to view another doctor appointments' });
      }
    }

    const query = { doctorId, organizationId };
    
    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(query).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(query).sort({ createdAt: -1 }),
      CancelledAppointment.find(query).sort({ createdAt: -1 }),
      OldAppointment.find(query).sort({ createdAt: -1 })
    ]);


    const all = [
      ...pending.map(app => ({ ...app.toObject(), status: 'pending' })),
      ...confirmed.map(app => ({ ...app.toObject(), status: app.status || 'confirmed' })),
      ...cancelled.map(app => ({ ...app.toObject(), status: 'cancelled' })),
      ...oldAppointments.map(app => ({ ...app.toObject() }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(await attachOviaanPatientFlag(all, organizationId));
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ message: error.message });
  }
};

const resolveUniqueNewPatientId = async (organizationId, candidateId) => {
  if (candidateId && candidateId !== 'Loading...') {
    const dup = await Patient.findOne({ organizationId, patientId: candidateId });
    if (!dup) {
      return candidateId;
    }
    if (!candidateId.startsWith(getMonthlyPrefix())) {
      const error = new Error(
        `Patient ID "${candidateId}" is already registered to ${dup.fullName || dup.firstName}. Please use a different Patient ID.`
      );
      error.statusCode = 400;
      throw error;
    }
  }
  return generatePatientId(organizationId);
};

const buildPatientAppointmentFilter = async (patientId, organizationId) => {
  if (mongoose.Types.ObjectId.isValid(patientId)) {
    const orgFilter = organizationId ? { organizationId } : {};
    const directPatient = await Patient.findOne({
      $or: [{ _id: patientId }, { patientId }],
      ...orgFilter,
    });

    if (directPatient) {
      const idMatches = [directPatient.patientId, directPatient._id?.toString()].filter(Boolean);
      return {
        organizationId: organizationId || directPatient.organizationId,
        patientId: { $in: idMatches },
      };
    }

    const user = await User.findById(patientId);
    if (user && user.role === 'patient') {
      const userOrg = organizationId || user.organizationId;
      const patient = await Patient.findOne({ mobile: user.mobile, organizationId: userOrg });
      if (patient) {
        const idMatches = [patient.patientId, patient._id?.toString()].filter(Boolean);
        return {
          organizationId: userOrg,
          $or: [
            { patientId: { $in: idMatches } },
            ...(patient.mobile ? [{ patientPhone: patient.mobile }] : []),
          ],
        };
      }
    }

    return {
      ...(organizationId ? { organizationId } : {}),
      $or: [{ patientId }, { _id: patientId }],
    };
  }

  return {
    ...(organizationId ? { organizationId } : {}),
    patientId,
  };
};

export const getPatientSummary = async (req, res) => {
  try {
    const { patientId } = req.params;
    if (!(await verifyCallerOwnsPatientAppointmentScope(patientId, req))) {
      return res.status(403).json({ message: 'Not authorized to view these appointments' });
    }
    const organizationId = req.user?.role === 'patient' ? undefined : req.tenantId;
    const patientFilter = await buildPatientAppointmentFilter(patientId, organizationId);

    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 }),
      ConfirmedAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 }),
      CancelledAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 }),
      OldAppointment.find(patientFilter).populate('organizationId', 'name branding').sort({ createdAt: -1 })
    ]);

    const formatAppt = (app, status) => {
      const obj = app.toObject();
      return {
        ...obj,
        status: status || obj.status,
        organizationName: obj.organizationId ? obj.organizationId.name : 'Unknown Clinic'
      };
    };

    const allAppointments = [
      ...pending.map(app => formatAppt(app, app.status === 'cancelled' ? 'cancelled' : 'confirmed')),
      ...confirmed.map(app => formatAppt(app, app.status || 'confirmed')),
      ...cancelled.map(app => formatAppt(app, 'cancelled')),
      ...oldAppointments.map(app => formatAppt(app, app.status === 'cancelled' ? 'cancelled' : (app.status || 'confirmed')))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // Enrich appointments with Doctor qualification & specialization
    const doctorIds = [...new Set(allAppointments.map(a => a.doctorId).filter(Boolean))];
    let docMap = {};
    if (doctorIds.length > 0) {
      const doctors = await Doctor.find({
        $or: [
          { doctorId: { $in: doctorIds } },
          { _id: { $in: doctorIds.filter(id => mongoose.Types.ObjectId.isValid(id)) } }
        ]
      }).select('doctorId qualification specialization department name').lean();

      doctors.forEach(d => {
        if (d.doctorId) docMap[d.doctorId] = d;
        if (d._id) docMap[d._id.toString()] = d;
      });
    }

    const enrichedAppointments = await attachOviaanPatientFlag(
      allAppointments.map(app => {
        const doc = docMap[app.doctorId];
        return {
          ...app,
          doctorQualification: app.doctorQualification || doc?.qualification || '',
          doctorSpecialization: app.doctorSpecialization || app.specialty || doc?.specialization || doc?.department || ''
        };
      }),
      organizationId || null
    );

    res.json(enrichedAppointments);
  } catch (error) {
    console.error('Error fetching global appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const bookPatientAppointment = async (req, res) => {
  try {
    const callerRole = String(req.user?.role || '').toLowerCase();
    const { organizationId: bodyOrgId, patientId, doctorId, doctorName, specialty, date, time, reason, symptoms, notes, amount, paymentStatus, paymentMethod, patientDetails, sendWhatsApp = false, sendWhatsAppToDoctor = false, skipBilling = false, isNewPatient = false } = req.body;
    const organizationId = callerRole === 'patient' || callerRole === 'superadmin'
      ? bodyOrgId
      : (req.tenantId || bodyOrgId);

    if (!organizationId) return res.status(400).json({ message: 'Organization is required' });
    if (!patientDetails || !patientDetails.firstName) {
      return res.status(400).json({ message: 'Patient first name is required' });
    }
    if (callerRole === 'patient' && patientId) {
      const ownsTarget = await verifyCallerOwnsPatientAppointmentScope(patientId, req);
      if (!ownsTarget) {
        return res.status(403).json({ message: 'Cannot book under another patient identifier' });
      }
    }

    if (doctorId && date && time) {
      const docObjCheck = await resolveOrgDoctor(organizationId, doctorId, doctorName);
      const conflict = await hasDoctorSlotConflict({
        organizationId,
        date,
        time,
        docObj: docObjCheck,
        doctorId,
        doctorName,
      });

      if (conflict) {
        return res.status(400).json({ message: 'This time slot is already booked for this doctor' });
      }
    }

    let existingPatient = null;
    const candidateId = (patientId || patientDetails?.patientId || '').toString().trim();
    
    // 1. First try to find by patientId OR MongoDB _id
    if (candidateId && candidateId !== 'Loading...') {
      existingPatient = await Patient.findOne({ organizationId, patientId: candidateId });
      if (!existingPatient && mongoose.Types.ObjectId.isValid(candidateId)) {
        existingPatient = await Patient.findOne({ organizationId, _id: candidateId });
      }
    }

    // If caller explicitly indicated this is a new patient registration, never overwrite an existing patient record
    if (isNewPatient && existingPatient) {
      if (!candidateId.startsWith(getMonthlyPrefix())) {
        return res.status(400).json({
          message: `Patient ID "${candidateId}" is already registered to ${existingPatient.fullName || existingPatient.firstName}. Please use a different Patient ID.`
        });
      }
      existingPatient = null;
    }

    if (!existingPatient) {
      let newPatientId;
      try {
        newPatientId = await resolveUniqueNewPatientId(organizationId, candidateId);
      } catch (idErr) {
        if (idErr.statusCode === 400) {
          return res.status(400).json({ message: idErr.message });
        }
        throw idErr;
      }

      const bpaSource = (!patientDetails.firstName && patientDetails.fullName)
        ? splitPatientFullName(patientDetails.fullName, patientDetails.designation)
        : {
            designation: patientDetails.designation,
            firstName: patientDetails.firstName,
            middleName: patientDetails.middleName || '',
            lastName: patientDetails.lastName,
          };
      const sanitizedNames = sanitizePatientNames(
        bpaSource.designation,
        bpaSource.firstName,
        bpaSource.lastName,
        bpaSource.middleName
      );

      existingPatient = new Patient({
        organizationId,
        patientId: newPatientId,
        designation: sanitizedNames.designation || '',
        firstName: sanitizedNames.firstName || '',
        middleName: sanitizedNames.middleName || '',
        lastName: sanitizedNames.lastName || '',
        fullName: sanitizedNames.fullName || 'Unknown Patient',
        mobile: patientDetails.phone || '',
        email: patientDetails.email || '',
        address: patientDetails.address || '',
        city: patientDetails.city || '',
        state: patientDetails.state || '',
        zip: patientDetails.zip || '',
        bloodGroup: patientDetails.bloodGroup || undefined,
        religion: patientDetails.religion || '',
        alternateMobile: patientDetails.alternateMobile || '',
        emergencyContact: patientDetails.emergencyContact || '',
        emergencyPhone: patientDetails.emergencyPhone || '',
        allergies: patientDetails.allergies || '',
        pastMedicalHistory: patientDetails.pastMedicalHistory || '',
        age: patientDetails.age,
        ageType: patientDetails.ageType || 'Year',
        gender: patientDetails.gender ? (patientDetails.gender.charAt(0).toUpperCase() + patientDetails.gender.slice(1).toLowerCase()) : undefined,
      });

      try {
        await existingPatient.save();
      } catch (saveError) {
        // Only fall back by mobile if NOT explicitly registering a new patient; if auto ID collided, retry with fresh ID
        if (saveError.code === 11000 && !isNewPatient && patientDetails.phone) {
          existingPatient = await Patient.findOne({ organizationId, mobile: patientDetails.phone });
          if (!existingPatient) throw saveError;
        } else if (saveError.code === 11000 && isNewPatient && saveError?.keyPattern?.patientId) {
          existingPatient.patientId = await generatePatientId(organizationId);
          await existingPatient.save();
        } else {
          throw saveError;
        }
      }
    } else {
      if (!existingPatient.organizationId) {
        existingPatient.organizationId = organizationId;
      }
      if (!existingPatient.mobile && patientDetails.phone && String(patientDetails.phone).trim()) {
        existingPatient.mobile = String(patientDetails.phone).trim();
      }
      if (patientDetails.email) existingPatient.email = patientDetails.email;
      if (patientDetails.address) existingPatient.address = patientDetails.address;
      if (patientDetails.city) existingPatient.city = patientDetails.city;
      if (patientDetails.state) existingPatient.state = patientDetails.state;
      if (patientDetails.zip) existingPatient.zip = patientDetails.zip;
      if (patientDetails.bloodGroup) existingPatient.bloodGroup = patientDetails.bloodGroup;
      if (patientDetails.religion) existingPatient.religion = patientDetails.religion;
      if (patientDetails.alternateMobile) existingPatient.alternateMobile = patientDetails.alternateMobile;
      if (patientDetails.emergencyContact) existingPatient.emergencyContact = patientDetails.emergencyContact;
      if (patientDetails.emergencyPhone) existingPatient.emergencyPhone = patientDetails.emergencyPhone;
      if (patientDetails.allergies) existingPatient.allergies = patientDetails.allergies;
      if (patientDetails.pastMedicalHistory) existingPatient.pastMedicalHistory = patientDetails.pastMedicalHistory;
    }
    
    // Always update the Patient's assigned doctor to the latest booked doctor
    existingPatient.assignedDoctor = doctorName || '';
    existingPatient.assignedDoctorId = doctorId || '';
    
    // Generate numeric shortId for appointment (standardizing)
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const baseId = 23440000;
    const shortId = (baseId + counter.value).toString();
    
    existingPatient.lastShortId = shortId;
    if (!existingPatient.lastVisit || new Date(date) >= new Date(existingPatient.lastVisit)) {
      existingPatient.lastVisit = date;
    }
    await existingPatient.save();
    
    const patientIdToUse = existingPatient.patientId || existingPatient._id.toString();
    const patientName = formatPatientFullName(patientDetails.designation, patientDetails.firstName, patientDetails.lastName) || 'Unknown Patient';

    // Look up doctor details scoped to organization
    const docObj = await resolveOrgDoctor(organizationId, doctorId, doctorName);
    const isClinicStaffCaller = ['superadmin', 'orgadmin', 'admin', 'doctor', 'receptionist'].includes(callerRole);
    const serverFee = Number(docObj?.fee) >= 0 ? Number(docObj.fee) : 500;
    const finalAmount = isClinicStaffCaller && Number(amount) >= 0 && amount !== undefined ? Number(amount) : serverFee;

    const effectivePaymentStatus = isClinicStaffCaller && paymentStatus ? paymentStatus : 'pending';
    const normalizedPaymentStatus = effectivePaymentStatus.toLowerCase();
    const isPaid = normalizedPaymentStatus === 'paid';
    
    // Doctor appointments are always confirmed bookings
    const AppointmentModel = ConfirmedAppointment;

    // Use doctor's unique _id as doctorId to guarantee isolation between multiple doctors in the clinic
    const resolvedDoctorId = docObj ? docObj._id.toString() : (doctorId ? doctorId.toString() : '');
    const resolvedDoctorName = doctorName || docObj?.name || '';

    const appointment = new AppointmentModel({
      shortId,
      organizationId,
      patientId: patientIdToUse,
      designation: patientDetails.designation,
      firstName: patientDetails.firstName,
      lastName: patientDetails.lastName,
      doctorId: resolvedDoctorId,
      doctorName: resolvedDoctorName,
      specialty: specialty || docObj?.specialization || 'General',
      date: date || '',
      time: time || '',
      reason: reason || '',
      symptoms: symptoms || '',
      notes: notes || '',
      patientName,
      patientPhone: patientDetails.phone || '',
      patientEmail: patientDetails.email || '',
      patientAge: patientDetails.age,
      ageType: patientDetails.ageType || 'Year',
      rateListType: patientDetails.rateListType || 'Main',
      dispatchMethods: patientDetails.dispatchMethods || [],
      amount: finalAmount,
      paymentStatus: effectivePaymentStatus,
      paymentMethod: isClinicStaffCaller ? (paymentMethod || 'N/A') : 'N/A',
      status: req.body?.status || 'confirmed',
      calendarStatusKey: req.body?.calendarStatusKey || ''
    });

    await appointment.save();
    void syncAppointmentToGoogleCalendar(appointment);

    if (notes && notes.trim() !== '') {
      await saveAppointmentPatientNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientDetails?.phone || '',
        doctorName: doctorName || (docObj ? docObj.name : ''),
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: notes,
        contentHtml: req.body.noteHtml || '',
        noteStatus: req.body.noteStatus || 'draft',
        noteDateTime: req.body.noteDateTime || undefined,
        editorRole: req.body.noteEditorRole || 'Editor',
        medicalCodes: req.body.noteMedicalCodes || [],
        attachments: req.body.noteAttachments || [],
        signatureSnapshot: req.body.noteSignatureSnapshot || null,
        tags: req.body.noteTags || [],
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    try {
      const staffUsers = await User.find({ organizationId, role: { $in: ['superadmin', 'orgadmin', 'admin', 'receptionist'] } });
      const notifications = staffUsers.map(user => {
        let message = `New appointment booked by ${patientName} with Dr. ${doctorName || 'Unassigned'} on ${date || 'unscheduled date'} at ${time || 'unscheduled time'} - Fee: ₹${finalAmount}`;
        if (user.role === 'doctor') {
          message = `New appointment: ${patientName} booked with Dr. ${doctorName || 'Unassigned'} on ${date || 'unscheduled date'} at ${time || 'unscheduled time'} - Fee: ₹${finalAmount}`;
        }
        return {
          organizationId,
          message,
          type: 'info',
          userId: user._id,
          appointmentId: appointment._id,
          category: 'appointment_booking',
          createdAt: new Date()
        };
      });
      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    } catch (notifError) {
      console.error('Error creating notifications:', notifError);
    }

    // Create Billing Record
    if (!skipBilling) {
      try {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${organizationId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        const billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
        
        const fee = finalAmount;
  
        const newBill = new Billing({
          billId,
          organizationId: organizationId,
          patientId: patientIdToUse,
          patientName,
          patientPhone: patientDetails.phone || '',
          doctorId: docObj ? docObj.doctorId : doctorId || '',
          doctorName: doctorName || '',
          amount: fee,
          paidAmount: isPaid ? fee : 0,
          dueAmount: isPaid ? 0 : fee,
          appointmentId: appointment._id.toString(),
          appointmentDate: date || '',
          appointmentTime: time || '',
          items: [{ description: 'Consultation Fee', cost: fee, unitPrice: fee, subtotal: fee, qty: 1 }],
          status: isPaid ? 'Paid' : 'Pending',
          notes: `Patient Web Booking on ${date || ''} at ${time || ''}`,
          paymentMethod: isClinicStaffCaller ? (paymentMethod || 'N/A') : 'N/A'
        });
        await newBill.save();
      } catch (billingError) {
        console.error('Error creating linked bill for patient booking:', billingError);
      }
    }

    const responseData = {
      ...appointment.toObject(),
      patientDbId: existingPatient._id
    };

    res.status(201).json(responseData);

    // 8. Send WhatsApp Confirmation Message to Patient
    if (sendWhatsApp && patientDetails?.phone && String(patientDetails.phone).trim()) {
      try {
        const organization = await Organization.findById(organizationId);
      const clinicName = organization?.name || 'our clinic';
      
      // Construct full address
      let fullAddress = '';
      if (organization?.address) {
        const { street, city, state, zipCode } = organization.address;
        fullAddress = [street, city, state, zipCode].filter(Boolean).join(', ');
      }
      
      const sanitizedMobile = sanitizePhone(patientDetails.phone);
      const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        confirmationTemplate,
        templateLang,
        [
          patientName || 'Patient',
          doctorName || 'Doctor',
          clinicName,
          formatDateDDMMYYYY(date, 'Not Specified'),
          time || 'Not Specified'
        ],
        [],
        {
          organizationId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CONFIRMATION',
          relatedEntityType: 'Appointment',
          relatedEntityId: appointment._id,
          createdBy: req.user?._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_confirmation'
          },
          io: req.app.get('io')
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Intake booking confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send intake booking confirmation:', waError.message);
    }
  }

  // 9. Send WhatsApp Alert to Selected Doctor
  if (sendWhatsAppToDoctor) {
    await sendDoctorAppointmentWhatsApp({
      organizationId,
      doctorId,
      doctorName,
      patientName,
      date,
      time,
      appointmentId: appointment._id,
      req
    });
  }
} catch (error) {
    console.error('Error booking appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

// Send WhatsApp OTP (cryptographic + HMAC hashed + rate-limited)
export const sendWhatsAppOTP = async (req, res) => {
  try {
    const { phone } = req.body;
    const normalizedPhone = normalizeMobileLast10(phone || '');
    if (!/^\d{10}$/.test(normalizedPhone)) {
      return res.status(400).json({ message: 'Valid 10-digit phone number is required' });
    }

    const otp = await issueOtpRecord(normalizedPhone, 'appointment');
    const sanitizedPhone = sanitizePhone(normalizedPhone);

    // Send via WhatsApp Template
    try {
      const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
      const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
      
      const response = await sendWhatsAppTemplate(sanitizedPhone, otpTemplate, otpLang, [otp], [otp]);
      
      if (response && response.messages && response.messages[0] && response.messages[0].id) {
        return res.json({ success: true, message: 'OTP sent successfully', wamid: response.messages[0].id });
      } else {
        console.error('[OTP] Meta API success but no message ID returned:', response);
        return res.status(500).json({ message: 'Failed to deliver OTP' });
      }
    } catch (waError) {
      console.error('WhatsApp Template Error:', waError.response?.data || waError.message);
      return res.status(500).json({ message: 'Failed to send OTP' });
    }
  } catch (error) {
    console.error('Error sending OTP:', error);
    res.status(500).json({ message: 'Failed to send OTP' });
  }
};

// Verify WhatsApp OTP
export const verifyWhatsAppOTP = async (req, res) => {
  try {
    const { phone, otp } = req.body;
    const normalizedPhone = normalizeMobileLast10(phone || '');
    if (!/^\d{10}$/.test(normalizedPhone) || !otp) {
      return res.status(400).json({ message: 'Valid 10-digit phone and OTP are required' });
    }

    const result = await verifyAndConsumeOtpRecord(normalizedPhone, otp, 'appointment');
    if (!result.valid) {
      return res.status(400).json({ message: result.reason || 'Invalid or expired OTP' });
    }

    res.json({ success: true, message: 'OTP verified successfully' });
  } catch (error) {
    console.error('Error verifying OTP:', error);
    res.status(500).json({ message: 'Failed to verify OTP' });
  }
};

export const getPatientAppointments = async (req, res) => {
  try {
    const { patientId } = req.params;
    if (!(await verifyCallerOwnsPatientAppointmentScope(patientId, req))) {
      return res.status(403).json({ message: 'Not authorized to view these appointments' });
    }
    const organizationId = req.user?.role === 'patient' ? undefined : req.tenantId;
    const patientFilter = await buildPatientAppointmentFilter(patientId, organizationId);
    
    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(patientFilter).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(patientFilter).sort({ createdAt: -1 }),
      CancelledAppointment.find(patientFilter).sort({ createdAt: -1 }),
      OldAppointment.find(patientFilter).sort({ createdAt: -1 })
    ]);

    const allAppointments = [
      ...pending.map(app => ({
        ...app.toObject(),
        status: 'pending',
        organizationId: app.organizationId,
        appointmentId: app._id
      })),
      ...confirmed.map(app => ({
        ...app.toObject(),
        status: 'confirmed',
        organizationId: app.organizationId,
        appointmentId: app._id
      })),
      ...cancelled.map(app => ({
        ...app.toObject(),
        status: 'cancelled',
        organizationId: app.organizationId,
        appointmentId: app._id
      })),
      ...oldAppointments.map(app => ({
        ...app.toObject(),
        status: app.status || 'completed',
        organizationId: app.organizationId,
        appointmentId: app._id
      }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(await attachOviaanPatientFlag(allAppointments, organizationId));
  } catch (error) {
    console.error('Error fetching patient appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getPatientTenantAppointments = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;
    const patientFilter = await buildPatientAppointmentFilter(patientId, organizationId);

    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(patientFilter).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(patientFilter).sort({ createdAt: -1 }),
      CancelledAppointment.find(patientFilter).sort({ createdAt: -1 }),
      OldAppointment.find(patientFilter).sort({ createdAt: -1 })
    ]);

    const allAppointments = [
      ...pending.map(app => ({ ...app.toObject(), status: app.status || 'pending' })),
      ...confirmed.map(app => ({ ...app.toObject(), status: app.status || 'confirmed' })),
      ...cancelled.map(app => ({ ...app.toObject(), status: 'cancelled' })),
      ...oldAppointments.map(app => ({ ...app.toObject() }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(await attachOviaanPatientFlag(allAppointments, organizationId));
  } catch (error) {
    console.error('Error fetching tenant-specific patient appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getAllAppointments = async (req, res) => {
  try {
    const { date } = req.query;
    let query = { organizationId: req.tenantId };
    if (date) {
      query.date = date;
    }

    const [pending, confirmed, cancelled, oldAppointments] = await Promise.all([
      PendingAppointment.find(query).sort({ createdAt: -1 }),
      ConfirmedAppointment.find(query).sort({ createdAt: -1 }),
      CancelledAppointment.find(query).sort({ createdAt: -1 }),
      OldAppointment.find(query).sort({ createdAt: -1 })
    ]);

    const allAppointments = [
      ...pending.map(app => ({ ...app.toObject(), status: app.status || 'pending' })),
      ...confirmed.map(app => ({ ...app.toObject(), status: app.status || 'confirmed' })),
      ...cancelled.map(app => ({ ...app.toObject(), status: 'cancelled' })),
      ...oldAppointments.map(app => ({ ...app.toObject() }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json(await attachOviaanPatientFlag(allAppointments, req.tenantId));
  } catch (error) {
    console.error('Error fetching all appointments:', error);
    res.status(500).json({ message: error.message });
  }
};

export const bookAppointment = async (req, res) => {
  try {
    const { patientId, doctorId, doctorName, specialty, date, time, reason, symptoms, patientDetails, amount, sendWhatsApp = false, sendWhatsAppToDoctor = false, skipBilling = false, isNewPatient = false } = req.body;

    if (!patientDetails || !patientDetails.firstName) return res.status(400).json({ message: 'Patient first name is required' });

    const resolvedOrgDoc = await resolveOrgDoctor(req.tenantId, doctorId, doctorName);
    if ((doctorId || doctorName) && date && time) {
      const conflict = await hasDoctorSlotConflict({
        organizationId: req.tenantId,
        date,
        time,
        docObj: resolvedOrgDoc,
        doctorId,
        doctorName,
      });
      if (conflict) {
        return res.status(400).json({ message: 'This time slot is already booked for this doctor' });
      }
    }

    // Generate numeric shortId for appointment (standardizing with public bookings)
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const baseId = 23440000;
    const shortId = (baseId + counter.value).toString();

    let candidateId = (patientId || patientDetails?.patientId || '').toString().trim();
    let existingPatient = null;

    // First try by ID
    if (candidateId && candidateId !== 'Loading...') {
      existingPatient = await Patient.findOne({ organizationId: req.tenantId, patientId: candidateId });
      if (!existingPatient && mongoose.Types.ObjectId.isValid(candidateId)) {
        existingPatient = await Patient.findOne({ organizationId: req.tenantId, _id: candidateId });
      }
    }

    if (isNewPatient && existingPatient) {
      if (!candidateId.startsWith(getMonthlyPrefix())) {
        return res.status(400).json({
          message: `Patient ID "${candidateId}" is already registered to ${existingPatient.fullName || existingPatient.firstName}. Please use a different Patient ID.`
        });
      }
      existingPatient = null;
    }

    if (!existingPatient) {
      let newPatientId;
      try {
        newPatientId = await resolveUniqueNewPatientId(req.tenantId, candidateId);
      } catch (idErr) {
        if (idErr.statusCode === 400) {
          return res.status(400).json({ message: idErr.message });
        }
        throw idErr;
      }

      const baSource = (!patientDetails.firstName && patientDetails.fullName)
        ? splitPatientFullName(patientDetails.fullName, patientDetails.designation)
        : {
            designation: patientDetails.designation,
            firstName: patientDetails.firstName,
            middleName: patientDetails.middleName || '',
            lastName: patientDetails.lastName,
          };
      const baSanitized = sanitizePatientNames(
        baSource.designation,
        baSource.firstName,
        baSource.lastName,
        baSource.middleName
      );

      existingPatient = new Patient({
        organizationId: req.tenantId,
        patientId: newPatientId,
        designation: baSanitized.designation || '',
        firstName: baSanitized.firstName || '',
        middleName: baSanitized.middleName || '',
        lastName: baSanitized.lastName || '',
        fullName: baSanitized.fullName || 'Unknown Patient',
        mobile: patientDetails.phone || '',
        email: patientDetails.email || '',
        address: patientDetails.address || '',
        age: patientDetails.age,
        gender: patientDetails.gender ? (patientDetails.gender.charAt(0).toUpperCase() + patientDetails.gender.slice(1).toLowerCase()) : undefined,
        dateOfBirth: patientDetails.dateOfBirth,
        bloodGroup: patientDetails.bloodGroup || undefined,
        religion: patientDetails.religion || '',
        status: 'active'
      });

      await existingPatient.save();
    } else {
      const updateData = {};
      if (patientDetails.firstName) updateData.firstName = patientDetails.firstName;
      if (patientDetails.lastName) updateData.lastName = patientDetails.lastName;
      if (patientDetails.firstName || patientDetails.lastName) {
        const des = patientDetails.designation || existingPatient.designation;
        const first = patientDetails.firstName || existingPatient.firstName;
        const last = patientDetails.lastName || existingPatient.lastName;
        updateData.fullName = formatPatientFullName(des, first, last);
        updateData.firstName = first;
        updateData.lastName = last;
        if (patientDetails.designation) updateData.designation = patientDetails.designation;
      }
      if (patientDetails.email) updateData.email = patientDetails.email;
      if (patientDetails.address) updateData.address = patientDetails.address;
      if (patientDetails.age) updateData.age = patientDetails.age;
      if (patientDetails.gender) {
        const genderMap = { male: 'Male', female: 'Female', other: 'Other' };
        updateData.gender = genderMap[patientDetails.gender.toLowerCase()] || patientDetails.gender;
      }
      if (patientDetails.dateOfBirth) updateData.dateOfBirth = patientDetails.dateOfBirth;
      if (patientDetails.bloodGroup && patientDetails.bloodGroup.trim()) {
        updateData.bloodGroup = patientDetails.bloodGroup;
      }
      if (patientDetails.religion !== undefined) {
        updateData.religion = patientDetails.religion;
      }
      
      if (Object.keys(updateData).length > 0) {
        await Patient.findByIdAndUpdate(existingPatient._id, updateData, { runValidators: true });
        await syncPatientDataToDependents(req.tenantId, existingPatient.patientId, existingPatient._id, updateData);
      }
    }

    patientIdToUse = existingPatient.patientId || existingPatient._id.toString();

    const patientName = patientDetails?.firstName 
      ? `${patientDetails.firstName} ${patientDetails.lastName || ''}`.trim()
      : 'Unknown Patient';
    const patientPhone = patientDetails?.phone || '';
    const patientEmail = patientDetails?.email || '';

    // Look up doctor details scoped to this organization
    const organizationId = req.tenantId;
    const docObj = await resolveOrgDoctor(organizationId, doctorId, doctorName);
    const fee = docObj?.fee !== undefined && docObj?.fee !== null ? Number(docObj.fee) : 500;

    const resolvedDoctorId = docObj ? docObj._id.toString() : (doctorId ? doctorId.toString() : '');
    const resolvedDoctorName = doctorName || docObj?.name || '';

    const appointment = new ConfirmedAppointment({
      shortId,
      organizationId,
      patientId: patientIdToUse,
      doctorId: resolvedDoctorId,
      doctorName: resolvedDoctorName,
      specialty: specialty || docObj?.specialization || 'General',
      date: date || '',
      time: time || '',
      reason: reason || '',
      symptoms: symptoms || '',
      patientName,
      patientPhone,
      patientEmail,
      patientAge: patientDetails.age,
      amount: fee,
      paymentStatus: 'pending',
      status: req.body?.status || 'confirmed',
      calendarStatusKey: req.body?.calendarStatusKey || ''
    });

    await appointment.save();
    void syncAppointmentToGoogleCalendar(appointment);

    if (notes && notes.trim() !== '') {
      await saveAppointmentPatientNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientDetails?.phone || '',
        doctorName: doctorName || (docObj ? docObj.name : ''),
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: notes,
        contentHtml: req.body.noteHtml || '',
        noteStatus: req.body.noteStatus || 'draft',
        noteDateTime: req.body.noteDateTime || undefined,
        editorRole: req.body.noteEditorRole || 'Editor',
        medicalCodes: req.body.noteMedicalCodes || [],
        attachments: req.body.noteAttachments || [],
        signatureSnapshot: req.body.noteSignatureSnapshot || null,
        tags: req.body.noteTags || [],
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    // Update patient's lastVisit date and reference the latest appointment ID
    if (existingPatient) {
      existingPatient.lastVisit = date || '';
      existingPatient.lastShortId = shortId;
      await existingPatient.save();
    }

    await incrementUsage('appointmentsThisMonth')(req, res, () => {});

    try {
      const notificationCount = await Notification.countDocuments({ organizationId: req.tenantId });

      if (notificationCount >= 50) {
        const oldestNotification = await Notification.findOne({ organizationId: req.tenantId }).sort({ createdAt: 1 });
        if (oldestNotification) {
          await Notification.findByIdAndDelete(oldestNotification._id);
        }
      }

      const notification = new Notification({
        organizationId: req.tenantId,
        message: `New appointment booked: ${patientDetails.firstName} ${patientDetails.lastName} with ${doctorName} on ${date} at ${time}`,
        type: 'info',
        category: 'appointment_booking',
        appointmentId: appointment._id,
      });
      await notification.save();
    } catch (notificationError) {
      console.error('Error creating notification:', notificationError);
    }
    
    // Create Billing Record
    if (!skipBilling) {
      try {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${req.tenantId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        const billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
        
        // Look up doctor fee scoped to organization (preserve Rs. 0 fees)
        const docObj = resolvedOrgDoc || await resolveOrgDoctor(req.tenantId, doctorId, doctorName);
        const explicitFee = amount !== undefined && amount !== null && amount !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
          ? Number(amount)
          : null;
        const docFee = docObj?.fee !== undefined && docObj?.fee !== null && Number.isFinite(Number(docObj.fee)) && Number(docObj.fee) >= 0
          ? Number(docObj.fee)
          : null;
        const fee = explicitFee ?? docFee ?? 500;
  
        const newBill = new Billing({
          billId,
          organizationId: req.tenantId,
          patientId: patientIdToUse,
          patientName,
          patientPhone: patientPhone || '',
          doctorId: docObj ? docObj.doctorId : doctorId,
          doctorName: doctorName || '',
          amount: fee,
          paidAmount: 0,
          dueAmount: fee,
          appointmentId: appointment._id.toString(),
          appointmentDate: date,
          appointmentTime: time,
          items: [{ description: 'Consultation Fee', cost: fee, unitPrice: fee, subtotal: fee, qty: 1 }],
          status: 'Pending',
          notes: `Auto-generated for appointment on ${date} at ${time}`,
          paymentMethod: 'N/A'
        });
        await newBill.save();
      } catch (billingError) {
        console.error('Error creating linked bill:', billingError);
      }
    }

    res.status(201).json(appointment);

    // 7. Send WhatsApp Confirmation Message to Patient
    if (sendWhatsApp && patientPhone && String(patientPhone).trim()) {
      try {
      const organization = await Organization.findById(req.tenantId);
      const clinicName = organization?.name || 'our clinic';
      
      // Construct full address
      let fullAddress = '';
      if (organization?.address) {
        const { street, city, state, zipCode } = organization.address;
        fullAddress = [street, city, state, zipCode].filter(Boolean).join(', ');
      }
      
      const sanitizedMobile = sanitizePhone(patientPhone);
      const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        confirmationTemplate,
        templateLang,
        [
          patientName || 'Patient',
          doctorName || 'Doctor',
          clinicName,
          formatDateDDMMYYYY(date, 'Not Specified'),
          time || 'Not Specified'
        ],
        [],
        {
          organizationId: req.tenantId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CONFIRMATION',
          relatedEntityType: 'Appointment',
          relatedEntityId: appointment._id,
          createdBy: req.user?._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_confirmation'
          },
          io: req.app.get('io')
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Internal booking confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      } else {
        console.error('[WhatsApp] Meta API success but no message ID returned:', waResponse);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send internal booking confirmation:', waError.message);
      }
    }

    // 8. Send WhatsApp Alert to Selected Doctor
    if (sendWhatsAppToDoctor) {
      await sendDoctorAppointmentWhatsApp({
        organizationId: req.tenantId,
        doctorId,
        doctorName,
        patientName,
        date,
        time,
        appointmentId: appointment._id,
        req
      });
    }
  } catch (error) {
    console.error('Error booking appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

export const updateAppointmentStatus = async (req, res) => {
  try {
    const { status: rawStatus, calendarStatusKey: rawCalendarStatusKey, isStarred, cancellationReason } = req.body;
    const appointmentId = req.params.id;

    if (!rawStatus && !rawCalendarStatusKey && isStarred === undefined) {
      return res.status(400).json({ message: 'Status is required' });
    }

    const orgScope = req.tenantId ? { organizationId: req.tenantId } : {};
    let appointment = await PendingAppointment.findOne({ _id: appointmentId, ...orgScope });
    let currentModel = PendingAppointment;
    if (!appointment) {
      appointment = await ConfirmedAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = ConfirmedAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = CancelledAppointment;
    }
    if (!appointment) {
      appointment = await OldAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = OldAppointment;
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    if (!rawStatus && !rawCalendarStatusKey && isStarred !== undefined) {
      const updatedStar = await currentModel.findByIdAndUpdate(
        appointmentId,
        { $set: { isStarred: Boolean(isStarred) } },
        { new: true }
      );
      return res.json(updatedStar || appointment);
    }

    const orgDoc = appointment.organizationId
      ? await Organization.findById(appointment.organizationId).select('calendarStatuses')
      : null;
    const { baseStatus: status, calendarStatusKey } = resolveAppointmentStatusPair(
      orgDoc?.calendarStatuses,
      rawStatus,
      rawCalendarStatusKey
    );

    if (
      status !== appointment.status ||
      calendarStatusKey !== (appointment.calendarStatusKey || '') ||
      isStarred !== undefined
    ) {
      let newModel = ConfirmedAppointment;
      if (status === 'confirmed' || status === 'in-progress' || status === 'arrived' || status === 'waiting' || status === 'with-doctor') newModel = ConfirmedAppointment;
      else if (status === 'completed' || status === 'checkout' || status === 'missed') newModel = OldAppointment;
      else if (status === 'cancelled') newModel = CancelledAppointment;
      else if (status === 'pending') newModel = PendingAppointment;

      let newAppointment;
      if (newModel.modelName === currentModel.modelName) {
        newAppointment = await currentModel.findByIdAndUpdate(
          appointmentId,
          {
            $set: {
              status,
              calendarStatusKey,
              ...(isStarred !== undefined ? { isStarred: Boolean(isStarred) } : {}),
              cancellationReason: cancellationReason || appointment.cancellationReason,
            },
          },
          { new: true }
        );
      } else {
        newAppointment = new newModel({
          ...appointment.toObject(),
          _id: appointment._id, // Explicitly preserve the _id across collections
          status: status,
          calendarStatusKey,
          ...(isStarred !== undefined ? { isStarred: Boolean(isStarred) } : {}),
          cancellationReason: cancellationReason || appointment.cancellationReason
        });

        await newAppointment.save();
        await currentModel.findByIdAndDelete(appointmentId);
      }

      if (status === 'cancelled') {
        if (appointment.googleEventId) {
          void deleteGoogleCalendarEvent(appointment.organizationId, appointment.googleEventId, appointment.googleCalendarId);
        }
      } else {
        void syncAppointmentToGoogleCalendar(newAppointment);
      }

      // Send WhatsApp Confirmation if status is now 'confirmed'
      if (status === 'confirmed') {
        try {
          const organization = await Organization.findById(appointment.organizationId);
          const clinicName = organization?.name || 'our clinic';
          const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
          
          let whatsappMobile = newAppointment.patientPhone;
          if (whatsappMobile && whatsappMobile.length === 10) {
            whatsappMobile = `91${whatsappMobile}`;
          }

          if (whatsappMobile) {
            const sanitizedMobile = sanitizePhone(whatsappMobile);
            const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
            const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
            
            const waResponse = await sendWhatsAppTemplate(
              sanitizedMobile,
              confirmationTemplate,
              templateLang,
              [
                patientName || 'Patient',
                newAppointment.doctorName || 'Doctor',
                clinicName,
                formatDateDDMMYYYY(newAppointment.date, 'Not Specified'),
                newAppointment.time || 'Not Specified'
              ],
              [],
              {
                organizationId: appointment.organizationId,
                chargeCredit: true,
                messageType: 'APPOINTMENT_CONFIRMATION',
                metadata: {
                  source: 'appointmentController',
                  templateName: 'appointment_confirmation'
                },
                relatedEntityType: 'Appointment',
                relatedEntityId: appointment._id,
                createdBy: req.user?._id
              }
            );
            
            if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
              console.log(`[WhatsApp] Appointment confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
            }
          }
        } catch (waError) {
          console.error('[WhatsApp] Failed to send appointment confirmation:', waError.message);
        }
      }

      // Sync with Billing: If appointment is cancelled, cancel the bill too
      if (status === 'cancelled') {
        try {
          console.log(`[SYNC DEBUG] Attempting to cancel bill for appointmentId: ${appointmentId}`);
          
          // Send WhatsApp Cancellation Notification
          try {
            const organization = await Organization.findById(appointment.organizationId);
            const clinicName = organization?.name || 'our clinic';
            const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
            
            let whatsappMobile = newAppointment.patientPhone;
            if (whatsappMobile && whatsappMobile.length === 10) {
              whatsappMobile = `91${whatsappMobile}`;
            }

            if (whatsappMobile) {
              const sanitizedMobile = sanitizePhone(whatsappMobile);
              const cancellationTemplate = process.env.WHATSAPP_APPOINTMENT_CANCELLATION_TEMPLATE || 'appointment_cancellation';
              const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

              const waResponse = await sendWhatsAppTemplate(
                sanitizedMobile,
                cancellationTemplate,
                templateLang,
                [
                  patientName || 'Patient',
                  newAppointment.doctorName || 'Doctor',
                  clinicName,
                  formatDateDDMMYYYY(newAppointment.date, 'Not Specified'),
                  newAppointment.time || 'Not Specified'
                ],
                [],
                {
                  organizationId: appointment.organizationId,
                  chargeCredit: true,
                  messageType: 'APPOINTMENT_CANCELLED',
                  relatedEntityType: 'Appointment',
                  relatedEntityId: appointment._id,
                  createdBy: req.user?._id,
                  metadata: {
                    source: 'appointmentController',
                    templateName: 'appointment_cancellation'
                  }
                }
              );
              
              if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
                console.log(`[WhatsApp] Appointment cancellation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
              }
            }
          } catch (waError) {
            console.error('[WhatsApp] Failed to send appointment cancellation:', waError.message);
          }

          // Use a more flexible query to ensure we find the bill within this appointment's organization
          const updatedBill = await Billing.findOneAndUpdate(
            {
              organizationId: appointment.organizationId,
              $or: [
                { appointmentId: appointmentId },
                { appointmentId: appointmentId.toString() }
              ]
            },
            { $set: { status: 'Cancelled' } },
            { new: true }
          );

          if (updatedBill) {
            console.log(`[SYNC DEBUG] Bill ${updatedBill.billId} successfully cancelled.`);
          } else {
            console.warn(`[SYNC DEBUG] No Bill record found with appointmentId: ${appointmentId}. Trying fallback...`);
            // Fallback: Find by patient details if appointmentId is missing/incorrect in Billing
            const latestBill = await Billing.findOne({
              patientId: appointment.patientId,
              organizationId: appointment.organizationId,
              status: 'Pending'
            }).sort({ createdAt: -1 });

            if (latestBill && latestBill.amount === appointment.amount) {
              latestBill.status = 'Cancelled';
              await latestBill.save();
              console.log(`[SYNC DEBUG] Fallback: Found and cancelled bill ${latestBill.billId} via patientId match.`);
            }
          }
        } catch (billingSyncError) {
          console.error('[SYNC DEBUG] Error syncing billing status:', billingSyncError);
        }
      }

      return res.json(newAppointment);
    }

    return res.json(appointment);
  } catch (error) {
    console.error('Error updating appointment status:', error);
    res.status(500).json({ message: error.message });
  }
};

export const updateAppointment = async (req, res) => {
  try {
    const { date, time, reason, symptoms, status, cancellationReason } = req.body;
    const appointmentId = req.params.id;

    const orgScope = req.tenantId ? { organizationId: req.tenantId } : {};
    let appointment = await PendingAppointment.findOne({ _id: appointmentId, ...orgScope });
    let currentModel = PendingAppointment;
    if (!appointment) {
      appointment = await ConfirmedAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = ConfirmedAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = CancelledAppointment;
    }
    if (!appointment) {
      appointment = await OldAppointment.findOne({ _id: appointmentId, ...orgScope });
      currentModel = OldAppointment;
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    if (date && time) {
      const slotScope = appointment.organizationId || req.tenantId;
      const docForCheck = await resolveOrgDoctor(slotScope, appointment.doctorId, appointment.doctorName);
      const conflict = await hasDoctorSlotConflict({
        organizationId: slotScope,
        date,
        time,
        docObj: docForCheck,
        doctorId: appointment.doctorId,
        doctorName: appointment.doctorName,
        excludeAppointmentId: appointmentId,
      });

      if (conflict) {
        return res.status(400).json({ message: 'This time slot is already booked' });
      }
    }

    if (status && status !== appointment.status) {
      let newModel = null;
      if (['confirmed', 'in-progress', 'arrived', 'waiting', 'with-doctor', 'checkout'].includes(status)) {
        newModel = ConfirmedAppointment;
      } else if (status === 'completed' || status === 'missed') {
        newModel = OldAppointment;
      } else if (status === 'cancelled') {
        newModel = CancelledAppointment;
      } else if (status === 'pending') {
        newModel = PendingAppointment;
      }

      if (!newModel) {
        return res.status(400).json({ message: `Invalid appointment status: ${status}` });
      }

      const nextFields = {
        status,
        date: date || appointment.date,
        time: time || appointment.time,
        reason: reason !== undefined ? reason : appointment.reason,
        symptoms: symptoms !== undefined ? symptoms : appointment.symptoms,
        notes: req.body.notes !== undefined ? req.body.notes : appointment.notes,
        visitNotes: req.body.visitNotes !== undefined ? req.body.visitNotes : appointment.visitNotes,
        cancellationReason: cancellationReason !== undefined ? cancellationReason : appointment.cancellationReason,
      };

      let newAppointment;
      if (newModel.modelName === currentModel.modelName) {
        newAppointment = await currentModel.findOneAndUpdate(
          { _id: appointmentId, ...orgScope },
          { $set: nextFields },
          { new: true }
        );
      } else {
        newAppointment = new newModel({
          ...appointment.toObject(),
          _id: appointment._id, // Explicitly preserve the _id across collections
          ...nextFields,
        });
        await newAppointment.save();
        await currentModel.findByIdAndDelete(appointmentId);
      }
      if (status === 'cancelled') {
        if (appointment.googleEventId) {
          void deleteGoogleCalendarEvent(appointment.organizationId, appointment.googleEventId, appointment.googleCalendarId);
        }
      } else {
        void syncAppointmentToGoogleCalendar(newAppointment);
      }

      // Send WhatsApp Confirmation if status is now 'confirmed'
      if (status === 'confirmed') {
        try {
          const organization = await Organization.findById(appointment.organizationId);
          const clinicName = organization?.name || 'our clinic';
          const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
          
          let whatsappMobile = newAppointment.patientPhone;
          if (whatsappMobile && whatsappMobile.length === 10) {
            whatsappMobile = `91${whatsappMobile}`;
          }

          if (whatsappMobile) {
            const sanitizedMobile = sanitizePhone(whatsappMobile);
            const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
            const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

            const waResponse = await sendWhatsAppTemplate(
              sanitizedMobile,
              confirmationTemplate,
              templateLang,
              [
                patientName || 'Patient',
                newAppointment.doctorName || 'Doctor',
                clinicName,
                formatDateDDMMYYYY(newAppointment.date, 'Not Specified'),
                newAppointment.time || 'Not Specified'
              ],
              [],
              {
                organizationId: appointment.organizationId,
                chargeCredit: true,
                messageType: 'APPOINTMENT_CONFIRMATION',
                metadata: {
                  source: 'appointmentController',
                  templateName: 'appointment_confirmation'
                },
                relatedEntityType: 'Appointment',
                relatedEntityId: appointment._id,
                createdBy: req.user?._id
              }
            );
            
            if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
              console.log(`[WhatsApp] Appointment confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
            }
          }
        } catch (waError) {
          console.error('[WhatsApp] Failed to send appointment confirmation:', waError.message);
        }
      }

      try {
        if ((status === 'confirmed' || status === 'cancelled') && appointment.patientId) {
          const statusMessages = {
            confirmed: `✅ Your appointment with ${appointment.doctorName} on ${appointment.date} at ${appointment.time} has been confirmed.`,
            cancelled: `❌ Your appointment with ${appointment.doctorName} on ${appointment.date} at ${appointment.time} has been cancelled.`,
          };

          // If status is cancelled, also send WhatsApp
          if (status === 'cancelled') {
            try {
              const organization = await Organization.findById(appointment.organizationId);
              const clinicName = organization?.name || 'our clinic';
              const patientName = newAppointment.patientName || `${newAppointment.firstName} ${newAppointment.lastName}`.trim() || 'Patient';
              
              let whatsappMobile = newAppointment.patientPhone;
              if (whatsappMobile && whatsappMobile.length === 10) {
                whatsappMobile = `91${whatsappMobile}`;
              }

              if (whatsappMobile) {
                const sanitizedMobile = sanitizePhone(whatsappMobile);
                const cancellationTemplate = process.env.WHATSAPP_APPOINTMENT_CANCELLATION_TEMPLATE || 'appointment_cancellation';
                const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

                const waResponse = await sendWhatsAppTemplate(
                  sanitizedMobile,
                  cancellationTemplate,
                  templateLang,
                  [
                    patientName || 'Patient',
                    newAppointment.doctorName || 'Doctor',
                    clinicName,
                    formatDateDDMMYYYY(newAppointment.date, 'Not Specified'),
                    newAppointment.time || 'Not Specified'
                  ],
                  [],
                  {
                    organizationId: appointment.organizationId,
                    chargeCredit: true,
                    messageType: 'APPOINTMENT_CANCELLED',
                    relatedEntityType: 'Appointment',
                    relatedEntityId: appointment._id,
                    createdBy: req.user?._id,
                    metadata: {
                      source: 'appointmentController',
                      templateName: 'appointment_cancellation'
                    }
                  }
                );
                
                if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
                  console.log(`[WhatsApp] Appointment cancellation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
                }
              }
            } catch (waError) {
              console.error('[WhatsApp] Failed to send appointment cancellation:', waError.message);
            }
          }

          const patientNotification = new Notification({
            message: statusMessages[status],
            type: status === 'confirmed' ? 'success' : 'warning',
            category: 'appointment_update',
            userId: appointment.patientId,
            appointmentId: newAppointment._id,
          });
          await patientNotification.save();
        }
      } catch (notifError) {
        console.error('Error creating patient notification:', notifError);
      }

      res.json(newAppointment);
    } else {
      const updateData = {};
      if (date) {
        updateData.date = date;
        if (date !== appointment.date) {
          updateData.whatsappReminderSent = false;
          updateData.morningReminderSent = false;
        }
      }
      if (time) {
        updateData.time = time;
        if (time !== appointment.time) {
          updateData.whatsappReminderSent = false;
          updateData.morningReminderSent = false;
        }
      }
      if (reason !== undefined) updateData.reason = reason;
      if (symptoms !== undefined) updateData.symptoms = symptoms;
      if (req.body.notes !== undefined) updateData.notes = req.body.notes;
      if (req.body.visitNotes !== undefined) updateData.visitNotes = req.body.visitNotes;

      const updatedAppointment = await currentModel.findByIdAndUpdate(
        appointmentId,
        updateData,
        { new: true, runValidators: true }
      );
      void syncAppointmentToGoogleCalendar(updatedAppointment);

      const noteToSync = req.body.notes !== undefined ? req.body.notes : req.body.visitNotes;
      if (noteToSync && typeof noteToSync === 'string' && noteToSync.trim() !== '') {
        try {
          await saveAppointmentPatientNote({
            organizationId: updatedAppointment.organizationId,
            patientId: updatedAppointment.patientId,
            doctorId: updatedAppointment.doctorId,
            doctorName: updatedAppointment.doctorName,
            appointmentId: updatedAppointment._id,
            patientName: updatedAppointment.patientName,
            patientPhone: updatedAppointment.patientPhone || '',
            date: updatedAppointment.date || '',
            time: updatedAppointment.time || '',
            title: req.body.noteTitle || 'Appointment Note',
            note: noteToSync.trim(),
            noteType: req.body.noteType || 'appointment',
            priority: req.body.notePriority || 'medium',
            userId: req.user?._id,
            userRole: req.user?.role || 'doctor'
          });
        } catch (noteErr) {
          console.error('[AppointmentController] Error syncing clinical note in updateAppointment:', noteErr);
        }
      }

      res.json(updatedAppointment);
    }
  } catch (error) {
    console.error('Error updating appointment:', error);
    res.status(400).json({ message: error.message });
  }
};

export const deleteAppointment = async (req, res) => {
  try {
    const deleteFilter = {
      _id: req.params.id,
      ...(req.tenantId ? { organizationId: req.tenantId } : {})
    };
    let modelName = 'PendingAppointment';
    let appointment = await PendingAppointment.findOneAndDelete(deleteFilter);
    if (!appointment) {
      modelName = 'ConfirmedAppointment';
      appointment = await ConfirmedAppointment.findOneAndDelete(deleteFilter);
    }
    if (!appointment) {
      modelName = 'CancelledAppointment';
      appointment = await CancelledAppointment.findOneAndDelete(deleteFilter);
    }
    if (!appointment) {
      modelName = 'Appointment';
      appointment = await OldAppointment.findOneAndDelete(deleteFilter);
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    const patientLabel =
      appointment.patientName ||
      formatPatientFullName(appointment.designation, appointment.firstName, appointment.lastName, appointment.middleName) ||
      'Patient';
    await moveToTrash({
      req,
      organizationId: appointment.organizationId || req.tenantId,
      category: 'Appointments',
      itemType: 'Appointment',
      title: appointment.purpose || appointment.doctorName || 'Appointment',
      subtitle: formatShortDate(appointment.appointmentDate || appointment.date, appointment.appointmentTime || appointment.time),
      clientName: patientLabel,
      location: 'Calendar',
      modelName,
      doc: appointment,
    });

    if (appointment.googleEventId) {
      void deleteGoogleCalendarEvent(appointment.organizationId, appointment.googleEventId, appointment.googleCalendarId);
    }

    res.json({ message: 'Appointment deleted successfully', appointment });
  } catch (error) {
    console.error('Error deleting appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getAvailableSlots = async (req, res) => {
  try {
    const { doctorId, date } = req.params;

    const doctor = await resolveOrgDoctor(req.tenantId || null, doctorId);
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

    if (!['Active', 'Verified'].includes(doctor.status)) {
      return res.json({ available: false, availableSlots: [], message: 'Doctor is not available' });
    }

    const allowPast = req.query.allowPast === 'true' || req.query.allowPast === true;
    const override = doctor.availabilityOverrides?.find((o) => o.date === date);

    let isAvailable = false;
    let workingHours = [];

    if (override) {
      isAvailable = Boolean(override.isAvailable);
      workingHours = Array.isArray(override.workingHours) && override.workingHours.length > 0
        ? override.workingHours
        : [];
    } else {
      const appointmentDate = new Date(`${date}T00:00:00Z`);
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const dayOfWeek = !Number.isNaN(appointmentDate.getTime())
        ? days[appointmentDate.getUTCDay()]
        : new Date(date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();

      isAvailable = Boolean(doctor.availability?.[dayOfWeek]);
      if (Array.isArray(doctor.workingHours) && doctor.workingHours.length > 0) {
        workingHours = doctor.workingHours;
      } else if (doctor.workingHours?.start && doctor.workingHours?.end) {
        workingHours = [{ start: doctor.workingHours.start, end: doctor.workingHours.end }];
      } else {
        workingHours = [{ start: '09:00', end: '17:00' }];
      }
      if (!isAvailable && allowPast) {
        isAvailable = true;
      }
    }

    if (!isAvailable) {
      return res.json({
        available: false,
        availableSlots: [],
        message: override ? 'Doctor is marked as unavailable for this date' : 'Doctor is not available on this day'
      });
    }

    const slotStepMinutes = Number(doctor.slotDuration) > 0 ? Number(doctor.slotDuration) : 15;
    const allSlots = [];
    for (const shift of workingHours) {
      if (!shift?.start || !shift?.end) continue;
      const start = new Date(`1970-01-01T${shift.start}:00`);
      const end = new Date(`1970-01-01T${shift.end}:00`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
      while (start < end) {
        const slot = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
        if (!allSlots.includes(slot)) allSlots.push(slot);
        start.setMinutes(start.getMinutes() + slotStepMinutes);
      }
    }

    const doctorMatchClauses = buildDoctorSlotMatchClauses(doctor, doctorId);
    const bookedQuery = {
      organizationId: doctor.organizationId,
      date,
      $or: doctorMatchClauses.length > 0 ? doctorMatchClauses : [{ doctorId: doctor._id.toString() }]
    };

    const [pending, confirmed, old] = await Promise.all([
      PendingAppointment.find(bookedQuery),
      ConfirmedAppointment.find(bookedQuery),
      OldAppointment.find({ ...bookedQuery, status: { $nin: ['cancelled', 'missed'] } })
    ]);

    const bookedTimes = [...pending, ...confirmed, ...old].map((app) => app.time);
    const availableSlots = allSlots.filter((slot) => !bookedTimes.includes(slot));

    res.json({ availableSlots });
  } catch (error) {
    console.error('Error fetching available slots:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getStatsToday = async (req, res) => {
  try {
    const localDate = req.query.date || getIstDateYMD();

    const [pending, confirmed, cancelled, old] = await Promise.all([
      PendingAppointment.countDocuments({ organizationId: req.tenantId, date: localDate }),
      ConfirmedAppointment.countDocuments({ organizationId: req.tenantId, date: localDate }),
      CancelledAppointment.countDocuments({ organizationId: req.tenantId, date: localDate }),
      OldAppointment.countDocuments({ organizationId: req.tenantId, date: localDate })
    ]);

    res.json({
      total: pending + confirmed + cancelled + old,
      pending,
      confirmed,
      cancelled,
      checkedIn: confirmed,
      waiting: pending
    });
  } catch (error) {
    console.error('Error fetching today\'s appointment stats:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Book a public appointment
 * Handles patient creation/retrieval via mobile and generates numeric shortId.
 */
export const bookPublicAppointment = async (req, res) => {
  try {
    const { 
      doctorId, 
      date, 
      time, 
      patientName, 
      patientPhone, 
      patientEmail,
      isForSelf,
      notes
    } = req.body;

    if (!doctorId || !date || !time || !patientPhone || !patientName) {
      return res.status(400).json({ message: 'Missing required booking details' });
    }

    // 1. Find doctor to get organizationId and Fee
    let doctor = await Doctor.findOne({ doctorId }).populate('organizationId');
    if (!doctor && mongoose.Types.ObjectId.isValid(doctorId)) {
      doctor = await Doctor.findById(doctorId).populate('organizationId');
    }

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    const organizationId = doctor.organizationId?._id || doctor.organizationId;
    if (!organizationId) {
      return res.status(400).json({ message: 'Doctor is not associated with an organization' });
    }

    const doctorIdValue = doctor.doctorId || doctor._id.toString();
    const conflict = await hasDoctorSlotConflict({
      organizationId,
      date,
      time,
      docObj: doctor,
      doctorId: doctorIdValue,
      doctorName: doctor.name,
    });

    if (conflict) {
      return res.status(400).json({ message: 'This time slot is already booked' });
    }

    // 2. Generate numeric shortId for appointment (e.g., 23449760)
    // We'll use a global counter or a random base for premium feel
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    
    // Starting from a high base for premium feel like in the screenshot
    const baseId = 23440000;
    const shortId = baseId + counter.value;

    // 3. Find or Create Patient based on normalized mobile number and organization
    const normalizedMobile = normalizeMobileLast10(patientPhone);
    const phoneMatchValues = [...new Set([normalizedMobile, String(patientPhone).trim()].filter(Boolean))];
    let patient = await Patient.findOne({ organizationId, mobile: { $in: phoneMatchValues } });

    if (!patient) {
      const orphanPatient = await Patient.findOne({
        mobile: { $in: phoneMatchValues },
        $or: [{ organizationId: null }, { organizationId: { $exists: false } }],
      });
      if (orphanPatient) {
        orphanPatient.organizationId = organizationId;
        patient = orphanPatient;
      }
    }

    if (!patient) {
      // Generate internal Patient ID
      const newPatientId = await generatePatientId(organizationId);

      // Split name cleanly for firstName/lastName
      const parsedName = splitPatientFullName(patientName);
      const sanitizedNames = sanitizePatientNames(
        parsedName.designation,
        parsedName.firstName || patientName.trim().split(/\s+/)[0],
        parsedName.lastName,
        parsedName.middleName
      );

      patient = new Patient({
        organizationId,
        patientId: newPatientId,
        designation: sanitizedNames.designation || '',
        firstName: sanitizedNames.firstName || patientName.trim().split(/\s+/)[0],
        middleName: sanitizedNames.middleName || '',
        lastName: sanitizedNames.lastName || '',
        fullName: sanitizedNames.fullName || patientName.trim(),
        mobile: normalizedMobile || patientPhone,
        email: patientEmail || '',
        assignedDoctor: doctor.name || '',
        assignedDoctorId: doctor.doctorId || doctor._id.toString(),
        bookingSource: 'public_website',
        isOviaanBooked: true,
        oviaanBookedAt: new Date(),
        status: 'active'
      });
      
      try {
        await patient.save();
      } catch (saveError) {
        if (saveError.code === 11000) {
          patient = await Patient.findOne({ organizationId, mobile: { $in: phoneMatchValues } });
          if (!patient) throw saveError;
        } else {
          throw saveError;
        }
      }
    }

    // Mark patient (new or existing clinic patient) as acquired/booked via Oviaan
    patient.isOviaanBooked = true;
    patient.bookingSource = 'public_website';
    if (!patient.oviaanBookedAt) {
      patient.oviaanBookedAt = new Date();
    }
    if (!patient.email && patientEmail) {
      patient.email = patientEmail;
    }

    // 4. Create Pending Appointment
    const appointment = new PendingAppointment({
      shortId: shortId.toString(),
      organizationId,
      patientId: patient.patientId || patient._id.toString(),
      doctorId: doctor.doctorId || doctor._id.toString(),
      doctorName: doctor.name,
      specialty: doctor.specialization,
      date,
      time,
      patientName,
      patientPhone,
      patientEmail: patientEmail || '',
      amount: doctor.fee || 500,
      paymentStatus: 'pending', // Pay at clinic
      bookingSource: 'public_website',
      isOviaanBooked: true,
      isForSelf: isForSelf === undefined ? true : isForSelf
    });

    await appointment.save();
    void syncAppointmentToGoogleCalendar(appointment);

    if (notes && typeof notes === 'string' && notes.trim() !== '') {
      await saveAppointmentPatientNote({
        organizationId,
        patientId: patient?._id,
        doctorId: doctor?._id,
        appointmentId: appointment._id,
        patientName,
        patientPhone: patientPhone || '',
        doctorName: doctor.name || '',
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: notes,
        contentHtml: req.body.noteHtml || '',
        noteStatus: req.body.noteStatus || 'draft',
        noteDateTime: req.body.noteDateTime || undefined,
        editorRole: req.body.noteEditorRole || 'Editor',
        medicalCodes: req.body.noteMedicalCodes || [],
        attachments: req.body.noteAttachments || [],
        signatureSnapshot: req.body.noteSignatureSnapshot || null,
        tags: req.body.noteTags || [],
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || patient?._id,
        userRole: req.user?.role || 'patient'
      });
    }

    // Update patient's lastVisit date and reference the latest appointment ID
    if (patient) {
      patient.lastVisit = date;
      patient.lastShortId = shortId.toString();
      await patient.save();
    }

    // 5. Create Notifications for all organization staff (admin, receptionist)
    try {
      const staffUsers = await User.find({ 
        organizationId, 
        role: { $in: ['superadmin', 'orgadmin', 'admin', 'receptionist'] } 
      });

      const notifications = staffUsers.map(user => ({
        organizationId,
        userId: user._id,
        message: `New Web Booking [ID: ${shortId}]: ${patientName} with ${doctor.name} on ${date} at ${time}`,
        type: 'info',
        category: 'appointment_booking',
        appointmentId: appointment._id,
      }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    } catch (err) {
      console.error('Notification error:', err);
    }

    // 6. Create Billing Record
    try {
      const billCounter = await Counter.findOneAndUpdate(
        { name: `billId_${organizationId}` },
        { $inc: { value: 1 } },
        { new: true, upsert: true }
      );
      const billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
      
      const fee = doctor.fee || 500;

      const newBill = new Billing({
        billId,
        organizationId,
        patientId: patient.patientId || patient._id.toString(),
        patientName,
        patientPhone: patientPhone || '',
        doctorId: doctor.doctorId || doctor._id.toString(),
        doctorName: doctor.name,
        amount: fee,
        paidAmount: 0,
        dueAmount: fee,
        appointmentId: appointment._id.toString(),
        appointmentDate: date,
        appointmentTime: time,
        items: [{ description: 'Consultation Fee', cost: fee, unitPrice: fee, subtotal: fee, qty: 1 }],
        status: 'Pending',
        notes: 'Auto-generated for website booking',
        paymentMethod: 'Cash' // Assume cash on arrival by default for web bookings
      });
      await newBill.save();
    } catch (billingError) {
      console.error('Error creating linked bill for public booking:', billingError);
    }

    // 7. Emit Real-time update for Admin/Receptionist popup
    try {
      const io = req.app.get("io");
      if (io) {
        const room = String(organizationId);
        io.to(room).emit("public-appointment-booked", { 
          appointment: {
            ...appointment.toObject(),
            bookingSource: 'public_website',
            isOviaanBooked: true,
            patientDetails: {
              name: patientName,
              phone: patientPhone,
              email: patientEmail,
              age: patient.age,
              gender: patient.gender,
              isOviaanBooked: true
            }
          }
        });
      }
    } catch (socketErr) {
      // Silent error for socket to not break the booking process
    }

    res.status(201).json({
      message: 'Appointment booked successfully',
      appointment: {
        id: appointment._id,
        shortId: appointment.shortId,
        date: appointment.date,
        time: appointment.time,
        patientName: appointment.patientName,
        patientEmail: appointment.patientEmail,
        patientPhone: appointment.patientPhone,
        doctorName: appointment.doctorName,
        amount: appointment.amount,
        bookingSource: 'public_website',
        isOviaanBooked: true
      }
    });

    // 8. Send WhatsApp Confirmation Message to Patient
    try {
      const organization = await Organization.findById(organizationId);
      const clinicName = organization?.name || 'our clinic';
      
      // Construct full address
      let fullAddress = '';
      if (organization?.address) {
        const { street, city, state, zipCode } = organization.address;
        fullAddress = [street, city, state, zipCode].filter(Boolean).join(', ');
      }
      
      const sanitizedMobile = sanitizePhone(patientPhone);
      const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        confirmationTemplate,
        templateLang,
        [
          patientName || 'Patient',
          doctor.name || 'Doctor',
          clinicName,
          formatDateDDMMYYYY(date, 'Not Specified'),
          time || 'Not Specified'
        ],
        [],
        {
          organizationId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CONFIRMATION',
          relatedEntityType: 'Appointment',
          relatedEntityId: appointment._id,
          createdBy: req.user?._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_confirmation'
          },
          io: req.app.get('io')
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Public booking confirmation sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      } else {
        console.error('[WhatsApp] Meta API success but no message ID returned:', waResponse);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send public booking confirmation:', waError.message);
    }

    // 9. Send WhatsApp Alert to Registered Admin/Owner Mobile Number
    await sendAdminOviaanPublicBookingWhatsApp({
      organizationId,
      doctorName: doctor.name,
      patientName,
      patientPhone,
      date,
      time,
      appointmentId: appointment._id,
      req,
    });

  } catch (error) {
    console.error('Error booking public appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Cancel a public appointment
 * Moves the appointment from Pending to Cancelled collection and deletes from Pending.
 */
export const cancelPublicAppointment = async (req, res) => {
  try {
    const { shortId } = req.params;
    const providedPhone = normalizeMobileLast10(req.body?.patientPhone || req.body?.phone || req.query?.phone || '');

    if (!shortId) {
      return res.status(400).json({ message: 'Appointment ID is required' });
    }

    // 1. Find the pending appointment
    const pendingApp = await PendingAppointment.findOne({ shortId });
    if (!pendingApp) {
      return res.status(404).json({ message: 'Appointment not found or already processed' });
    }

    // Prevent unauthenticated shortId enumeration cancellations without verifying matching phone
    const expectedPhone = normalizeMobileLast10(pendingApp.patientPhone || '');
    if (expectedPhone && (!providedPhone || providedPhone !== expectedPhone)) {
      return res.status(403).json({ message: 'Matching patient phone number is required to cancel this appointment' });
    }

    // 2. Create a record in CancelledAppointment
    const cancelledApp = new CancelledAppointment({
      ...pendingApp.toObject(),
      _id: undefined, // Let mongoose generate a new ID
      status: 'cancelled',
      cancelledAt: new Date(),
      reason: 'Cancelled by user from web portal'
    });

    await cancelledApp.save();

    // 3. Delete from PendingAppointment
    await PendingAppointment.deleteOne({ shortId });
    if (pendingApp.googleEventId) {
      void deleteGoogleCalendarEvent(pendingApp.organizationId, pendingApp.googleEventId, pendingApp.googleCalendarId);
    }

    // 4. Create notifications for all organization staff
    try {
      const staffUsers = await User.find({ 
        organizationId: pendingApp.organizationId, 
        role: { $in: ['admin', 'receptionist', 'doctor'] } 
      });

      const notifications = staffUsers.map(user => ({
        organizationId: pendingApp.organizationId,
        userId: user._id,
        message: `Appointment [ID: ${shortId}] was cancelled by the patient (${pendingApp.patientName}).`,
        type: 'warning',
        category: 'appointment_cancellation',
        appointmentId: pendingApp._id // Note: Record still exists in memory
      }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    } catch (err) {
      console.error("Error creating cancellation notifications:", err);
    }

    // 5. Sync with Billing: If appointment is cancelled, cancel the bill too
    try {
      await Billing.findOneAndUpdate(
        { organizationId: pendingApp.organizationId, appointmentId: pendingApp._id.toString() },
        { $set: { status: 'Cancelled' } }
      );
    } catch (billingSyncError) {
      console.error('Error syncing billing status on public appointment cancellation:', billingSyncError);
    }

    // 6. Send WhatsApp Cancellation Message to Patient
    try {
      const organization = await Organization.findById(pendingApp.organizationId);
      const clinicName = organization?.name || 'our clinic';
      const sanitizedMobile = sanitizePhone(pendingApp.patientPhone);
      const cancellationTemplate = process.env.WHATSAPP_APPOINTMENT_CANCELLATION_TEMPLATE || 'appointment_cancellation';
      const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const waResponse = await sendWhatsAppTemplate(
        sanitizedMobile,
        cancellationTemplate,
        templateLang,
        [
          pendingApp.patientName || 'Patient',
          pendingApp.doctorName || 'Doctor',
          clinicName,
          formatDateDDMMYYYY(pendingApp.date, 'Not Specified'),
          pendingApp.time || 'Not Specified'
        ],
        [],
        {
          organizationId: pendingApp.organizationId,
          chargeCredit: true,
          messageType: 'APPOINTMENT_CANCELLED',
          relatedEntityType: 'Appointment',
          relatedEntityId: pendingApp._id,
          metadata: {
            source: 'appointmentController',
            templateName: 'appointment_cancellation'
          }
        }
      );

      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[WhatsApp] Public cancellation message sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
      }
    } catch (waError) {
      console.error('[WhatsApp] Failed to send public cancellation message:', waError.message);
    }

    res.status(200).json({ message: 'Appointment cancelled successfully' });

  } catch (error) {
    console.error('Error cancelling public appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

// --- NEW STANDARDIZED ENDPOINTS WITH REAL-TIME SYNC ---

export const getTodayAppointments = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    
    // Read date from query if provided, otherwise fallback to IST today
    const today = req.query.date || getIstDateYMD();
    
    const query = { organizationId, date: today };
    const [pending, confirmed, cancelled, old] = await Promise.all([
      PendingAppointment.find(query),
      ConfirmedAppointment.find(query),
      CancelledAppointment.find(query),
      OldAppointment.find(query)
    ]);

    const all = [
      ...pending.map(a => ({ ...a.toObject(), status: 'pending' })),
      ...confirmed.map(a => ({ ...a.toObject(), status: a.status || 'confirmed' })),
      ...cancelled.map(a => ({ ...a.toObject(), status: 'cancelled' })),
      ...old.map(a => ({ ...a.toObject() }))
    ];

    res.json(await attachOviaanPatientFlag(all, organizationId));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const patchAppointmentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status: rawStatus, calendarStatusKey: rawCalendarStatusKey, isStarred, cancellationReason } = req.body;
    const organizationId = req.tenantId;

    // 1. Find the current appointment in any possible collection
    let appointment = null;
    let oldModel = null;
    
    const models = [PendingAppointment, ConfirmedAppointment, OldAppointment, CancelledAppointment];
    for (const model of models) {
      appointment = await model.findOne({ _id: id, ...(organizationId ? { organizationId } : {}) });
      if (appointment) {
        oldModel = model;
        break;
      }
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    if (!rawStatus && !rawCalendarStatusKey && isStarred !== undefined) {
      const updatedStar = await oldModel.findByIdAndUpdate(
        id,
        { $set: { isStarred: Boolean(isStarred), updatedAt: new Date() } },
        { new: true }
      );
      return res.json(updatedStar || appointment);
    }

    const orgDoc = organizationId
      ? await Organization.findById(organizationId).select('calendarStatuses')
      : null;
    const { baseStatus: status, calendarStatusKey } = resolveAppointmentStatusPair(
      orgDoc?.calendarStatuses,
      rawStatus,
      rawCalendarStatusKey
    );

    // 2. Determine the target collection for the new status
    let newModel = ConfirmedAppointment;
    if (status === 'confirmed' || status === 'in-progress' || status === 'arrived' || status === 'waiting' || status === 'with-doctor') newModel = ConfirmedAppointment;
    else if (status === 'completed' || status === 'checkout' || status === 'missed') newModel = OldAppointment;
    else if (status === 'cancelled') newModel = CancelledAppointment;
    else if (status === 'pending') newModel = PendingAppointment;

    let updatedAppointment;

    // 3. Handle Update in Place vs. Migration
    if (newModel.modelName === oldModel.modelName) {
      // Stay in the SAME collection, just update
      updatedAppointment = await newModel.findByIdAndUpdate(
        id,
        { 
          status,
          calendarStatusKey,
          ...(isStarred !== undefined ? { isStarred: Boolean(isStarred) } : {}),
          cancellationReason: cancellationReason || appointment.cancellationReason,
          updatedAt: new Date()
        },
        { new: true }
      );
    } else {
      // MIGRATE to DIFFERENT collection
      const appointmentData = {
        ...appointment.toObject(),
        status,
        calendarStatusKey,
        ...(isStarred !== undefined ? { isStarred: Boolean(isStarred) } : {}),
        cancellationReason: cancellationReason || appointment.cancellationReason,
        updatedAt: new Date()
      };

      updatedAppointment = new newModel(appointmentData);
      await updatedAppointment.save();
      
      // Delete from original collection
      await oldModel.findByIdAndDelete(id);
    }

    // 4. Emit Real-time update
    if (status === 'cancelled') {
      if (appointment.googleEventId) {
        void deleteGoogleCalendarEvent(appointment.organizationId, appointment.googleEventId, appointment.googleCalendarId);
      }
    } else {
      void syncAppointmentToGoogleCalendar(updatedAppointment);
    }

    const io = req.app.get("io");
    if (io) {
      const room = organizationId.toString();
      console.log(`[REAL-TIME] Emitting status_change for ${id} to room ${room}`);
      io.to(room).emit("appointment-updated", { 
        type: 'status_change', 
        appointment: updatedAppointment 
      });
    }

    res.json(updatedAppointment);
  } catch (error) {
    console.error('Status mapping error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const patchReschedule = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      appointmentDate,
      appointmentTime,
      doctorId,
      doctorName,
      specialty,
      reason,
      notes,
      sendWhatsAppToPatient = true,
      sendWhatsAppToDoctor = true
    } = req.body;
    const organizationId = req.tenantId;

    const resolvedTime = appointmentTime ? String(appointmentTime).trim() : '';

    if (!appointmentDate) {
      return res.status(400).json({ message: 'Appointment date is required for rescheduling' });
    }

    const orgScope = organizationId ? { organizationId } : {};
    let appointment = await ConfirmedAppointment.findOne({ _id: id, ...orgScope });
    let currentModel = ConfirmedAppointment;
    if (!appointment) {
      appointment = await PendingAppointment.findOne({ _id: id, ...orgScope });
      currentModel = PendingAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findOne({ _id: id, ...orgScope });
      currentModel = CancelledAppointment;
    }
    if (!appointment) {
      appointment = await OldAppointment.findOne({ _id: id, ...orgScope });
      currentModel = OldAppointment;
    }

    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    // Target doctor resolution scoped to organization
    const reqDoctorId = doctorId || appointment.doctorId;
    const reqDoctorName = doctorName || appointment.doctorName;
    const targetDoctor = await resolveOrgDoctor(organizationId, reqDoctorId, reqDoctorName);

    const resolvedDoctorId = targetDoctor ? targetDoctor._id.toString() : (reqDoctorId || appointment.doctorId);
    const resolvedDoctorName = targetDoctor ? targetDoctor.name : (reqDoctorName || appointment.doctorName);
    const resolvedSpecialty = targetDoctor ? (targetDoctor.specialty || targetDoctor.department || '') : (specialty || appointment.specialty || '');

    if (resolvedTime) {
      const conflict = await hasDoctorSlotConflict({
        organizationId,
        date: appointmentDate,
        time: resolvedTime,
        docObj: targetDoctor,
        doctorId: resolvedDoctorId,
        doctorName: resolvedDoctorName,
        excludeAppointmentId: id,
      });

      if (conflict) {
        return res.status(400).json({ message: `Selected time slot is already booked for Dr. ${resolvedDoctorName || 'this doctor'}. Please select another slot.` });
      }
    }

    // 3. Update appointment fields
    appointment.date = appointmentDate;
    appointment.appointmentDate = appointmentDate;
    appointment.time = resolvedTime;
    appointment.appointmentTime = resolvedTime;
    appointment.doctorId = resolvedDoctorId;
    appointment.doctorName = resolvedDoctorName;
    if (resolvedSpecialty) appointment.specialty = resolvedSpecialty;
    if (reason !== undefined) appointment.reason = reason;
    if (notes !== undefined) appointment.notes = notes;
    appointment.status = 'confirmed';
    appointment.isRescheduled = true;
    appointment.whatsappReminderSent = false;
    appointment.morningReminderSent = false;
    appointment.updatedAt = new Date();

    let savedAppointment;
    if (currentModel !== ConfirmedAppointment) {
      savedAppointment = new ConfirmedAppointment({
        ...appointment.toObject(),
        _id: appointment._id,
        status: 'confirmed',
        isRescheduled: true,
        whatsappReminderSent: false,
        morningReminderSent: false,
        updatedAt: new Date()
      });
      await savedAppointment.save();
      await currentModel.findByIdAndDelete(id);
    } else {
      savedAppointment = await appointment.save();
    }
    void syncAppointmentToGoogleCalendar(savedAppointment);

    // 4. Save appointment / reschedule note in PatientNote (separate from Clinical Notes)
    if (notes && typeof notes === 'string' && notes.trim() !== '') {
      try {
        await saveAppointmentPatientNote({
          organizationId,
          patientId: savedAppointment.patientId,
          doctorId: targetDoctor ? targetDoctor._id : (mongoose.Types.ObjectId.isValid(resolvedDoctorId) ? resolvedDoctorId : undefined),
          appointmentId: savedAppointment._id,
          patientName: savedAppointment.patientName || 'Patient',
          patientPhone: savedAppointment.patientPhone || '',
          doctorName: resolvedDoctorName,
          date: appointmentDate || '',
          time: resolvedTime,
          title: req.body.noteTitle || 'Rescheduled Appointment Note',
          note: notes,
          noteType: req.body.noteType || 'appointment',
          noteSource: 'reschedule',
          priority: req.body.notePriority || 'medium',
          userId: req.user?._id,
          userRole: req.user?.role || 'receptionist'
        });
      } catch (noteErr) {
        console.warn('Could not save patient note during reschedule:', noteErr.message);
      }
    }

    // 5. Update patient's lastVisit date (look up strictly by patientId/_id first so shared phones don't cross-update)
    try {
      let patientRecord = null;
      if (savedAppointment.patientId) {
        patientRecord = await Patient.findOne({
          organizationId: req.tenantId || organizationId,
          $or: [
            { patientId: savedAppointment.patientId },
            ...(mongoose.Types.ObjectId.isValid(savedAppointment.patientId)
              ? [{ _id: savedAppointment.patientId }]
              : []),
          ],
        });
      } else if (savedAppointment.patientPhone && String(savedAppointment.patientPhone).trim()) {
        patientRecord = await Patient.findOne({
          mobile: savedAppointment.patientPhone,
          organizationId: req.tenantId || organizationId,
        });
      }
      if (patientRecord) {
        patientRecord.lastVisit = appointmentDate;
        await patientRecord.save();
      }
    } catch (patErr) {
      console.warn('Could not update patient lastVisit during reschedule:', patErr.message);
    }

    // 6. Send WhatsApp Reschedule Message to Patient
    if (sendWhatsAppToPatient !== false) {
      try {
        const organization = await Organization.findById(organizationId);
        const clinicName = organization?.name || 'our clinic';
        const patientName = savedAppointment.patientName || `${savedAppointment.firstName || ''} ${savedAppointment.lastName || ''}`.trim() || 'Patient';
        
        let whatsappMobile = savedAppointment.patientPhone;
        if (whatsappMobile && whatsappMobile.length === 10) {
          whatsappMobile = `91${whatsappMobile}`;
        }

        if (whatsappMobile) {
          const sanitizedMobile = sanitizePhone(whatsappMobile);
          const rescheduleTemplate = process.env.WHATSAPP_APPOINTMENT_RESCHEDULE_TEMPLATE || 'appointment_reschedule';
          const fallbackTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
          const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

          const formattedDate = formatDateDDMMYYYY(appointmentDate, 'Not Specified');
          const formattedTime = resolvedTime || 'Not Specified';

          const bodyParams = [
            patientName || 'Patient',
            resolvedDoctorName || 'Doctor',
            clinicName,
            formattedDate,
            formattedTime
          ];

          try {
            const waResponse = await sendWhatsAppTemplate(
              sanitizedMobile,
              rescheduleTemplate,
              templateLang,
              bodyParams,
              [],
              {
                organizationId,
                chargeCredit: true,
                messageType: 'APPOINTMENT_RESCHEDULED',
                relatedEntityType: 'Appointment',
                relatedEntityId: savedAppointment._id,
                createdBy: req.user?._id,
                metadata: {
                  source: 'appointmentController',
                  templateName: rescheduleTemplate
                }
              }
            );
            if (waResponse?.messages?.[0]?.id) {
              console.log(`[WhatsApp] Reschedule notification sent to ${sanitizedMobile}. ID: ${waResponse.messages[0].id}`);
            }
          } catch (primaryErr) {
            console.warn(`[WhatsApp] Failed to send '${rescheduleTemplate}', trying fallback '${fallbackTemplate}':`, primaryErr.message);
            if (fallbackTemplate && fallbackTemplate !== rescheduleTemplate) {
              await sendWhatsAppTemplate(
                sanitizedMobile,
                fallbackTemplate,
                templateLang,
                bodyParams,
                [],
                {
                  organizationId,
                  chargeCredit: true,
                  messageType: 'APPOINTMENT_CONFIRMATION',
                  relatedEntityType: 'Appointment',
                  relatedEntityId: savedAppointment._id,
                  createdBy: req.user?._id,
                  metadata: {
                    source: 'appointmentController',
                    templateName: fallbackTemplate,
                    note: 'reschedule_fallback'
                  }
                }
              );
            }
          }
        }
      } catch (waError) {
        console.error('[WhatsApp] Failed to send patient reschedule notification:', waError.message);
      }
    }

    // 7. Send WhatsApp Alert to Doctor
    if (sendWhatsAppToDoctor !== false) {
      try {
        await sendDoctorAppointmentWhatsApp({
          organizationId,
          doctorId: resolvedDoctorId,
          doctorName: resolvedDoctorName,
          patientName: savedAppointment.patientName || `${savedAppointment.firstName || ''} ${savedAppointment.lastName || ''}`.trim() || 'Patient',
          date: appointmentDate,
          time: resolvedTime,
          appointmentId: savedAppointment._id,
          req
        });
      } catch (docWaError) {
        console.error('[WhatsApp] Failed to send doctor reschedule alert:', docWaError.message);
      }
    }

    // 8. Emit Real-time update
    const io = req.app.get("io");
    const orgIdStr = organizationId?._id?.toString() || organizationId?.toString();
    if (orgIdStr && orgIdStr !== '[object Object]') {
      io.to(orgIdStr).emit("appointment-updated", { 
        type: 'reschedule', 
        appointment: savedAppointment 
      });
    }

    res.json(savedAppointment);
  } catch (error) {
    console.error('Error rescheduling appointment:', error);
    res.status(500).json({ message: error.message });
  }
};

export const deleteAppointmentV2 = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId;

    const apptFilter = { _id: id, ...(organizationId ? { organizationId } : {}) };
    let appointment = await PendingAppointment.findOne(apptFilter) ||
                      await ConfirmedAppointment.findOne(apptFilter);
    let modelName = appointment ? appointment.constructor.modelName : null;

    if (!appointment) {
      const cancelledDoc = await CancelledAppointment.findOne(apptFilter);
      if (cancelledDoc) {
        const patientLabel =
          cancelledDoc.patientName ||
          formatPatientFullName(cancelledDoc.designation, cancelledDoc.firstName, cancelledDoc.lastName, cancelledDoc.middleName) ||
          'Patient';
        await moveToTrash({
          req,
          organizationId: cancelledDoc.organizationId || organizationId,
          category: 'Appointments',
          itemType: 'Appointment',
          title: cancelledDoc.purpose || cancelledDoc.doctorName || 'Cancelled Appointment',
          subtitle: formatShortDate(cancelledDoc.appointmentDate || cancelledDoc.date, cancelledDoc.appointmentTime || cancelledDoc.time),
          clientName: patientLabel,
          location: 'Calendar',
          modelName: 'CancelledAppointment',
          doc: cancelledDoc,
        });
        await CancelledAppointment.findOneAndDelete(apptFilter);
        return res.json({ message: 'Appointment deleted and moved to Trash' });
      }
      return res.status(404).json({ message: 'Appointment not found' });
    }

    const patientLabel =
      appointment.patientName ||
      formatPatientFullName(appointment.designation, appointment.firstName, appointment.lastName, appointment.middleName) ||
      'Patient';
    await moveToTrash({
      req,
      organizationId: appointment.organizationId || organizationId,
      category: 'Appointments',
      itemType: 'Appointment',
      title: appointment.purpose || appointment.doctorName || 'Appointment',
      subtitle: formatShortDate(appointment.appointmentDate || appointment.date, appointment.appointmentTime || appointment.time),
      clientName: patientLabel,
      location: 'Calendar',
      modelName,
      doc: appointment,
    });

    const cancelledApp = new CancelledAppointment({
      ...appointment.toObject(),
      status: 'cancelled',
      updatedAt: new Date()
    });

    await cancelledApp.save();
    await appointment.constructor.findOneAndDelete(apptFilter);
    if (appointment.googleEventId) {
      void deleteGoogleCalendarEvent(appointment.organizationId, appointment.googleEventId, appointment.googleCalendarId);
    }

    const io = req.app.get("io");
    const orgIdStr = organizationId?._id?.toString() || organizationId?.toString();
    if (orgIdStr && orgIdStr !== '[object Object]') {
      io.to(orgIdStr).emit("appointment-updated", { 
        type: 'cancelled', 
        appointmentId: id 
      });
    }

    res.json({ message: 'Appointment cancelled and archived' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateVisitNotes = async (req, res) => {
  try {
    const { id } = req.params;
    const { visitNotes, notes } = req.body;
    const organizationId = req.tenantId;

    // The appointment could be in Confirmed, Pending, Cancelled, or OldAppointment (Completed usually lands in OldAppointment or stays in Confirmed depending on system logic)
    let appointment = await OldAppointment.findById(id);
    let Model = OldAppointment;

    if (!appointment) {
      appointment = await ConfirmedAppointment.findById(id);
      Model = ConfirmedAppointment;
    }
    if (!appointment) {
      appointment = await PendingAppointment.findById(id);
      Model = PendingAppointment;
    }
    if (!appointment) {
      appointment = await CancelledAppointment.findById(id);
      Model = CancelledAppointment;
    }

    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    // Authorization check
    if (appointment.organizationId.toString() !== organizationId.toString()) {
      return res.status(403).json({ message: 'Unauthorized access to appointment' });
    }

    const noteToSave = notes !== undefined ? notes : visitNotes;
    if (visitNotes !== undefined) appointment.visitNotes = visitNotes;
    if (notes !== undefined) appointment.notes = notes;
    if (appointment.visitNotes === undefined && noteToSave !== undefined) appointment.visitNotes = noteToSave;
    if (appointment.notes === undefined && noteToSave !== undefined) appointment.notes = noteToSave;

    await appointment.save();

    if (noteToSave && typeof noteToSave === 'string' && noteToSave.trim() !== '') {
      try {
        await saveAppointmentPatientNote({
          organizationId,
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          doctorName: appointment.doctorName,
          appointmentId: appointment._id,
          patientName: appointment.patientName,
          patientPhone: appointment.patientPhone || '',
          date: appointment.date || '',
          time: appointment.time || '',
          title: req.body.noteTitle || 'Appointment Note',
          note: noteToSave.trim(),
          noteType: req.body.noteType || 'appointment',
          priority: req.body.notePriority || 'medium',
          userId: req.user?._id,
          userRole: req.user?.role || 'doctor'
        });
      } catch (errSync) {
        console.error('[AppointmentController] Error syncing clinical note in updateVisitNotes:', errSync);
      }
    }

    res.json({ message: 'Visit notes updated successfully', appointment });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Book a Walk-in Patient Appointment
 * Handles instant check-in and integrated billing
 */
export const bookWalkInAppointment = async (req, res) => {
  try {
    const { 
      designation,
      firstName,
      middleName,
      lastName,
      fullName,
      age,
      ageType,
      mobileNumber,
      gender,
      department,
      doctorId,
      doctorName,
      patientId,
      isNewPatient = false,
      symptoms,
      notes,
      administrativeNotes,
      billingStatus,
      paymentMode,
      sendWhatsApp = false,
      sendWhatsAppToDoctor = false,
      skipBilling = false,
      email,
      address,
      city,
      state,
      zip,
      bloodGroup,
      religion,
      alternateMobile,
      emergencyContact,
      emergencyPhone,
      allergies,
      pastMedicalHistory
    } = req.body;

    const organizationId = req.tenantId;

    if (!firstName && !fullName) {
      return res.status(400).json({ message: 'Patient first name is required' });
    }

    // 1. Find or Create Patient
    let existingPatient = null;
    const candidateId = (patientId || '').toString().trim();

    if (candidateId && candidateId !== 'Loading...') {
      existingPatient = await Patient.findOne({ organizationId, patientId: candidateId });
      if (isNewPatient && existingPatient) {
        if (!candidateId.startsWith(getMonthlyPrefix())) {
          return res.status(400).json({
            message: `Patient ID "${candidateId}" is already registered to ${existingPatient.fullName || existingPatient.firstName}. Please use a different Patient ID.`
          });
        }
        existingPatient = null;
      }
    }

    if (!existingPatient && !isNewPatient && mobileNumber && (!candidateId || candidateId === 'Loading...')) {
      existingPatient = await Patient.findOne({ organizationId, mobile: mobileNumber });
    }

    if (!existingPatient) {
      let newPatientId;
      try {
        newPatientId = await resolveUniqueNewPatientId(organizationId, candidateId);
      } catch (idErr) {
        if (idErr.statusCode === 400) {
          return res.status(400).json({ message: idErr.message });
        }
        throw idErr;
      }

      const bwaSource = (!firstName && fullName)
        ? splitPatientFullName(fullName, designation)
        : { designation, firstName, middleName: middleName || '', lastName };
      const sanitizedNames = sanitizePatientNames(
        bwaSource.designation,
        bwaSource.firstName,
        bwaSource.lastName,
        bwaSource.middleName
      );

      existingPatient = new Patient({
        organizationId,
        patientId: newPatientId,
        designation: sanitizedNames.designation || '',
        firstName: sanitizedNames.firstName || '',
        middleName: sanitizedNames.middleName || '',
        lastName: sanitizedNames.lastName || '',
        fullName: sanitizedNames.fullName || 'Unknown Patient',
        mobile: mobileNumber || '',
        email: email || '',
        address: address || '',
        city: city || '',
        state: state || '',
        zip: zip || '',
        bloodGroup: bloodGroup || undefined,
        religion: religion || '',
        alternateMobile: alternateMobile || '',
        emergencyContact: emergencyContact || '',
        emergencyPhone: emergencyPhone || '',
        allergies: allergies || '',
        pastMedicalHistory: pastMedicalHistory || '',
        age: age,
        ageType: ageType || 'Year',
        gender: gender ? (gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase()) : undefined,
        status: 'active'
      });
      await existingPatient.save();
    } else {
      // Update patient info if provided
      if (!existingPatient.mobile && mobileNumber && String(mobileNumber).trim()) {
        existingPatient.mobile = String(mobileNumber).trim();
      }
      if (age) existingPatient.age = age;
      if (ageType) existingPatient.ageType = ageType;
      if (gender) existingPatient.gender = gender ? (gender.charAt(0).toUpperCase() + gender.slice(1).toLowerCase()) : undefined;
      if (email) existingPatient.email = email;
      if (address) existingPatient.address = address;
      if (city) existingPatient.city = city;
      if (state) existingPatient.state = state;
      if (zip) existingPatient.zip = zip;
      if (bloodGroup) existingPatient.bloodGroup = bloodGroup;
      if (religion) existingPatient.religion = religion;
      if (alternateMobile) existingPatient.alternateMobile = alternateMobile;
      if (emergencyContact) existingPatient.emergencyContact = emergencyContact;
      if (emergencyPhone) existingPatient.emergencyPhone = emergencyPhone;
      if (allergies) existingPatient.allergies = allergies;
      if (pastMedicalHistory) existingPatient.pastMedicalHistory = pastMedicalHistory;
      await existingPatient.save();
    }

    // 2. Setup Visit Details (Supports past/custom date if provided)
    const visitDate = req.body.date || req.body.visitDate || req.body.appointmentDate;
    const visitTime = req.body.time || req.body.appointmentTime;

    const { dateStr: defaultDate, timeStr: defaultTime } = getIstNowDateAndTime();

    const date = visitDate || defaultDate;
    const time = visitTime || defaultTime;

    // 3. Look up doctor scoped to organization & guard explicit scheduled slot conflicts
    const docObj = await resolveOrgDoctor(organizationId, doctorId, doctorName);
    const resolvedDoctorId = docObj ? docObj._id.toString() : (doctorId ? doctorId.toString() : '');
    if (visitDate && visitTime && resolvedDoctorId) {
      const conflict = await hasDoctorSlotConflict({
        organizationId,
        date,
        time,
        docObj,
        doctorId: resolvedDoctorId,
        doctorName: doctorName || docObj?.name || '',
      });
      if (conflict) {
        return res.status(400).json({ message: 'This time slot is already booked for this doctor' });
      }
    }

    // 4. Generate ShortID
    const counter = await Counter.findOneAndUpdate(
      { name: 'global_appointment_short_id' },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const shortId = (23440000 + counter.value).toString();

    // Preserve explicit Rs. 0 fee and allow numeric fee override
    const rawWalkInFee = req.body.amount;
    const amount = (rawWalkInFee !== undefined && rawWalkInFee !== null && rawWalkInFee !== '' && Number.isFinite(Number(rawWalkInFee)) && Number(rawWalkInFee) >= 0)
      ? Number(rawWalkInFee)
      : (docObj?.fee !== undefined && docObj?.fee !== null && Number.isFinite(Number(docObj.fee)) && Number(docObj.fee) >= 0 ? Number(docObj.fee) : 500);

    const normalizedBillingStatus = (billingStatus || '').toLowerCase();
    const isPaid = normalizedBillingStatus === 'paid';
    const AppointmentModel = ConfirmedAppointment;

    const resolvedDoctorName = doctorName || docObj?.name || '';

    const appointment = new AppointmentModel({
      shortId,
      organizationId,
      patientId: existingPatient.patientId || existingPatient._id.toString(),
      designation: designation || existingPatient.designation,
      firstName: firstName || existingPatient.firstName,
      lastName: lastName || existingPatient.lastName,
      patientName: existingPatient.fullName,
      patientPhone: mobileNumber || '',
      patientEmail: email || existingPatient.email || '',
      patientAge: age || existingPatient.age,
      ageType: ageType || existingPatient.ageType,
      doctorId: resolvedDoctorId,
      doctorName: resolvedDoctorName,
      specialty: department || docObj?.specialization || 'General',
      date,
      time,
      symptoms: symptoms || '',
      notes: notes || administrativeNotes || '',
      visitType: 'WALK_IN',
      status: req.body?.status || 'confirmed',
      calendarStatusKey: req.body?.calendarStatusKey || '',
      amount: amount,
      paymentStatus: isPaid ? 'paid' : 'pending'
    });

    await appointment.save();
    void syncAppointmentToGoogleCalendar(appointment);

    const walkInNoteToSync = notes || administrativeNotes;
    if (walkInNoteToSync && typeof walkInNoteToSync === 'string' && walkInNoteToSync.trim() !== '') {
      await saveAppointmentPatientNote({
        organizationId,
        patientId: existingPatient?._id,
        doctorId: docObj ? docObj._id : (mongoose.Types.ObjectId.isValid(doctorId) ? doctorId : undefined),
        appointmentId: appointment._id,
        patientName: appointment.patientName,
        patientPhone: appointment.patientPhone || '',
        doctorName: resolvedDoctorName,
        date: date || '',
        time: time || '',
        title: req.body.noteTitle || 'Appointment Note',
        note: walkInNoteToSync.trim(),
        noteType: req.body.noteType || 'appointment',
        priority: req.body.notePriority || 'medium',
        userId: req.user?._id || existingPatient?._id,
        userRole: req.user?.role || 'doctor'
      });
    }

    // 5. Create Billing Record
    let billId = null;
    if (!skipBilling) {
      try {
        const billCounter = await Counter.findOneAndUpdate(
          { name: `billId_${organizationId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        billId = `BIL${String(billCounter.value).padStart(6, '0')}`;
        
        const newBill = new Billing({
          billId,
          organizationId,
          patientId: appointment.patientId,
          patientName: appointment.patientName,
          patientPhone: mobileNumber || '',
          doctorId: appointment.doctorId || '',
          doctorName: appointment.doctorName || '',
          amount: amount,
          paidAmount: isPaid ? amount : 0,
          dueAmount: isPaid ? 0 : amount,
          appointmentId: appointment._id.toString(),
          appointmentDate: date,
          appointmentTime: time,
          items: [{ description: 'Consultation Fee', cost: amount, unitPrice: amount, subtotal: amount, qty: 1 }],
          status: isPaid ? 'Paid' : 'Pending',
          notes: `Walk-in Visit on ${date}`,
          paymentMethod: isPaid ? (paymentMode || 'Cash') : 'N/A'
        });
        await newBill.save();
      } catch (billingError) {
        console.error('[Walk-in] Billing creation failed:', billingError);
      }
    }

    // 6. Handle WhatsApp (Optional)
    let waWarning = null;

    if (sendWhatsApp && mobileNumber) {
      try {
        const organization = await Organization.findById(organizationId);
        const clinicName = organization?.name || 'our clinic';
        const sanitizedMobile = sanitizePhone(mobileNumber);
        
        const confirmationTemplate = process.env.WHATSAPP_APPOINTMENT_CONFIRMATION_TEMPLATE || 'appointment_confirmation';
        const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

        await sendWhatsAppTemplate(
          sanitizedMobile,
          confirmationTemplate,
          templateLang,
          [
            appointment.patientName || 'Patient',
            appointment.doctorName || 'Doctor',
            clinicName,
            formatDateDDMMYYYY(date, 'Not Specified'),
            time || 'Not Specified'
          ],
          [],
          {
            organizationId,
            chargeCredit: true,
            messageType: 'WALK_IN_CONFIRMATION',
            relatedEntityType: 'Appointment',
            relatedEntityId: appointment._id,
            createdBy: req.user?._id,
            io: req.app.get('io')
          }
        );
      } catch (waError) {
        console.error('[Walk-in] WhatsApp failed:', waError.message);
        waWarning = `Walk-in patient added, but WhatsApp message was not sent: ${waError.message}`;
      }
    }

    res.status(201).json({
      success: true,
      message: 'Walk-in patient added successfully',
      warning: waWarning,
      appointment,
      billId
    });

  } catch (error) {
    console.error('Error adding walk-in patient:', error);
    res.status(500).json({ message: error.message });
  }
};


