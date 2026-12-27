import Notification from '../models/Notification.js';

const IGNORED_PATH_PREFIXES = [
  '/api/auth',
  '/api/notifications',
  '/api/translate',
  '/api/analytics',
  '/api/chatbot',
  '/api/ai',
  '/api/webhook',
  '/api/contact',
  '/api/dev',
  '/api/consultation-visits',
  '/api/calendar-tasks',
  '/api/trash',
];

const formatActorLabel = (user) => {
  if (!user) return 'Clinic Staff';
  const rawName = (user.name || [user.firstName, user.lastName].filter(Boolean).join(' ') || '').trim();
  const roleLabel = user.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'Staff';
  return rawName ? `${roleLabel} ${rawName}` : roleLabel;
};

const pickPatientLabel = (body = {}, resData = {}) => {
  const src = resData?.patient || resData?.data || resData || {};
  const b = body || {};
  const fullName =
    src.fullName ||
    src.name ||
    src.patientName ||
    [src.firstName, src.lastName].filter(Boolean).join(' ').trim() ||
    b.fullName ||
    b.name ||
    b.patientName ||
    [b.firstName, b.lastName].filter(Boolean).join(' ').trim() ||
    '';

  const age = src.age ?? b.age;
  const ageType = src.ageType || b.ageType || 'yrs';
  const gender = src.gender || b.gender;
  const parts = [];
  if (age !== undefined && age !== null && age !== '') parts.push(`${age} ${ageType}`);
  if (gender) parts.push(gender);

  return {
    name: fullName || 'Patient',
    details: parts.length ? ` (${parts.join(', ')})` : '',
  };
};

const buildMutationSummary = (req, resData) => {
  const path = (req.originalUrl || req.url || '').split('?')[0].toLowerCase();
  const method = req.method.toUpperCase();
  const body = req.body || {};
  const dataObj = resData?.data && typeof resData.data === 'object' ? resData.data : resData || {};
  const actor = formatActorLabel(req.user);

  const actionVerb = method === 'POST' ? 'created' : method === 'DELETE' ? 'deleted' : 'updated';

  // 1. Patients (registration / update / delete / progress)
  if (path.startsWith('/api/patients')) {
    if (path.includes('clinical-notes') || path.includes('notes')) {
      const noteTitle = body.title || dataObj.title || 'Clinical Note';
      return {
        category: 'clinical_note',
        type: method === 'DELETE' ? 'warning' : 'info',
        title: `Clinical Note ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
        message: `${noteTitle} ${actionVerb} by ${actor}.`,
      };
    }
    const { name, details } = pickPatientLabel(body, resData);
    if (method === 'POST') {
      return {
        category: 'user_registration',
        type: 'success',
        title: 'New Patient Registered',
        message: `${name}${details} has been registered by ${actor}.`,
      };
    }
    if (method === 'DELETE') {
      return {
        category: 'patient_update',
        type: 'warning',
        title: 'Patient Deleted',
        message: `Patient ${name} record was deleted by ${actor}.`,
      };
    }
    return {
      category: 'patient_update',
      type: 'info',
      title: 'Patient Profile Updated',
      message: `${name}${details} details updated by ${actor}.`,
    };
  }

  // 2. Billing & Payments
  if (path.startsWith('/api/billing')) {
    const patientName = dataObj.patientName || body.patientName || 'Patient';
    const amount = dataObj.amount ?? dataObj.grandTotal ?? body.amount ?? body.grandTotal;
    const status = dataObj.status || body.status || '';
    const amountText = amount !== undefined && amount !== null ? `₹${amount}` : 'bill';
    const statusText = status ? ` (${status})` : '';
    return {
      category: 'billing',
      type: method === 'DELETE' ? 'warning' : 'success',
      title:
        method === 'POST'
          ? 'New Bill Created'
          : method === 'DELETE'
          ? 'Bill Deleted'
          : 'Billing Updated',
      message: `${amountText}${statusText} for ${patientName} ${actionVerb} by ${actor}.`,
    };
  }

  // 3. Appointments
  if (path.startsWith('/api/appointments')) {
    const patientName = dataObj.patientName || body.patientName || 'Patient';
    const doctorName = dataObj.doctorName || body.doctorName || '';
    const apptDate = dataObj.date || dataObj.appointmentDate || body.date || body.appointmentDate || '';
    const status = dataObj.status || body.status || '';
    const extra = [doctorName ? `with ${doctorName}` : '', apptDate ? `on ${apptDate}` : '', status ? `(${status})` : '']
      .filter(Boolean)
      .join(' ');
    return {
      category: method === 'POST' ? 'appointment_booking' : 'appointment_update',
      type: method === 'DELETE' || status === 'cancelled' ? 'warning' : 'info',
      title:
        method === 'POST'
          ? 'New Appointment Booked'
          : method === 'DELETE'
          ? 'Appointment Removed'
          : 'Appointment Updated',
      message: `Appointment for ${patientName}${extra ? ` ${extra}` : ''} ${actionVerb} by ${actor}.`,
    };
  }

  // 4. Clinic Expenses
  if (path.startsWith('/api/expenses')) {
    const itemName =
      dataObj.equipmentName ||
      dataObj.productName ||
      dataObj.labName ||
      dataObj.expenseName ||
      body.equipmentName ||
      body.productName ||
      body.labName ||
      body.expenseName ||
      'Expense';
    const total = dataObj.totalAmount ?? body.totalAmount ?? body.amount;
    const amtPart = total !== undefined && total !== null ? ` (₹${total})` : '';
    return {
      category: 'expense',
      type: method === 'DELETE' ? 'warning' : 'info',
      title: method === 'POST' ? 'Expense Added' : method === 'DELETE' ? 'Expense Deleted' : 'Expense Updated',
      message: `${itemName}${amtPart} ${actionVerb} by ${actor}.`,
    };
  }

  // 5. Clinical Notes, Patient Notes & Progress Notes
  if (path.startsWith('/api/patient-notes')) {
    const titleText = dataObj.title || body.title || 'Patient Note';
    return {
      category: 'patient_note',
      type: method === 'DELETE' ? 'warning' : 'info',
      title: `Patient Note ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${titleText} ${actionVerb} by ${actor}.`,
    };
  }

  if (path.startsWith('/api/clinical-notes') || path.startsWith('/api/progress-notes')) {
    const titleText = dataObj.title || body.title || 'Clinical Note';
    return {
      category: 'clinical_note',
      type: method === 'DELETE' ? 'warning' : 'info',
      title: `Clinical Note ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${titleText} ${actionVerb} by ${actor}.`,
    };
  }

  // 6. Prescriptions & Medical Records
  if (
    path.startsWith('/api/medical-records') ||
    path.startsWith('/api/prescription') ||
    path.startsWith('/api/clinic/prescription-template')
  ) {
    const titleText = dataObj.title || body.title || 'Prescription / Medical Record';
    return {
      category: 'prescription',
      type: method === 'DELETE' ? 'warning' : 'success',
      title: `Prescription / Record ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${titleText} ${actionVerb} by ${actor}.`,
    };
  }

  // 7. Follow-Up Reminders
  if (path.startsWith('/api/follow-up-reminders')) {
    const titleText = dataObj.title || body.title || 'Follow-Up Reminder';
    return {
      category: 'follow_up',
      type: 'info',
      title: `Follow-Up Reminder ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${titleText} ${actionVerb} by ${actor}.`,
    };
  }

  // 8. Dental Treatments & Lab Work
  if (path.startsWith('/api/dentist') || path.startsWith('/api/dental-labs')) {
    const item = dataObj.procedure || dataObj.toothType || body.procedure || body.toothType || 'Dental / Lab item';
    return {
      category: 'dental_lab',
      type: 'info',
      title: `Dental / Lab ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${item} ${actionVerb} by ${actor}.`,
    };
  }

  // 9. Pharmacy & Medicines
  if (path.startsWith('/api/internal-pharmacy') || path.startsWith('/api/pharmacy') || path.startsWith('/api/medicines')) {
    const item = dataObj.name || dataObj.medicineName || body.name || body.medicineName || 'Pharmacy record';
    return {
      category: 'pharmacy',
      type: 'info',
      title: `Pharmacy ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${item} ${actionVerb} by ${actor}.`,
    };
  }

  // 10. Doctors / Staff / Users
  if (path.startsWith('/api/doctors') || path.startsWith('/api/receptionists') || path.startsWith('/api/users')) {
    const person = dataObj.name || body.name || 'Team member';
    return {
      category: 'doctor',
      type: 'info',
      title: `Staff / Doctor ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
      message: `${person} ${actionVerb} by ${actor}.`,
    };
  }

  // Generic clinic software mutation fallback
  const moduleSlug = (path.split('/')[2] || 'clinic').replace(/-/g, ' ');
  const moduleName = moduleSlug.charAt(0).toUpperCase() + moduleSlug.slice(1);
  return {
    category: 'clinic_activity',
    type: 'info',
    title: `${moduleName} ${actionVerb.charAt(0).toUpperCase() + actionVerb.slice(1)}`,
    message: `${moduleName} record ${actionVerb} by ${actor}.`,
  };
};

/**
 * Persists a Notification document and broadcasts `clinic-activity-notification`
 * over Socket.IO to the clinic's tenant room (`organizationId`).
 */
export const emitClinicActivityNotification = async ({
  io,
  organizationId,
  category = 'clinic_activity',
  title = 'Clinic Update',
  message,
  type = 'info',
  actorName = '',
  appointmentId = null,
}) => {
  if (!organizationId || !message) return null;
  const orgIdStr = organizationId.toString();

  let saved = null;
  try {
    saved = await Notification.create({
      organizationId,
      title,
      message,
      type,
      category,
      actorName,
      appointmentId: appointmentId || undefined,
      isRead: false,
    });
  } catch (err) {
    console.warn('[ClinicActivityNotifier] Failed to save Notification:', err.message);
  }

  if (io) {
    io.to(orgIdStr).emit('clinic-activity-notification', {
      _id: saved?._id?.toString() || `rt_${Date.now()}_${Math.random()}`,
      title,
      message,
      category,
      type,
      actorName,
      createdAt: saved?.createdAt || new Date().toISOString(),
    });
  }

  return saved;
};

/**
 * Express middleware that automatically broadcasts notifications whenever
 * authenticated staff create, update, or delete records across the software.
 */
export const clinicActivityMiddleware = (req, res, next) => {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return next();
  }

  const path = (req.originalUrl || req.url || '').split('?')[0].toLowerCase();
  if (IGNORED_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return next();
  }

  let capturedJson = null;
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    capturedJson = body;
    return originalJson(body);
  };

  res.on('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 300) return;

    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    if (!orgId) return;

    const io = req.app?.get('io');
    const summary = buildMutationSummary(req, capturedJson);
    const actorName = formatActorLabel(req.user);

    emitClinicActivityNotification({
      io,
      organizationId: orgId,
      category: summary.category,
      title: summary.title,
      message: summary.message,
      type: summary.type,
      actorName,
    }).catch(() => {});
  });

  next();
};
