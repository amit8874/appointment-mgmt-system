/**
 * Pure helper utilities to filter patient-facing WhatsApp messages, map standard
 * Meta template formats + sent parameters into readable previews, and enforce
 * the 30-day retention window.
 */

export const WHATSAPP_RETENTION_DAYS = 30;
export const WHATSAPP_RETENTION_MS = WHATSAPP_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const getMessageRetentionCutoff = (nowMs = Date.now()) =>
  new Date(nowMs - WHATSAPP_RETENTION_MS);

const NON_PATIENT_MESSAGE_TYPES = new Set([
  'DOCTOR_APPOINTMENT_ALERT',
  'DOCTOR_OVIAAN_BOOKING_ALERT',
  'DAILY_ADMIN_SUMMARY',
]);

const NON_PATIENT_TEMPLATES = new Set([
  'registration_otp',
  'welcome_clinic',
  'admin_plan_upgrade_notification',
  'doctor_appointment_notification',
  'doctor_oviaan_booking_alert',
  'daily_appointment_summary',
]);

/**
 * Determines whether an outgoing WhatsApp call should be logged in Admin Profile's
 * Patient WhatsApp Messages section (excludes OTPs, doctor alerts, and admin summaries).
 */
export const shouldLogPatientWhatsAppMessage = ({
  organizationId,
  chargeCredit = false,
  messageType = '',
  templateName = '',
} = {}) => {
  if (!organizationId || !chargeCredit) return false;
  if (messageType && NON_PATIENT_MESSAGE_TYPES.has(messageType)) return false;
  const tpl = String(templateName || '').toLowerCase();
  if (tpl && NON_PATIENT_TEMPLATES.has(tpl)) return false;
  return true;
};

export const unwrapTemplateParam = (val) => {
  if (val === undefined || val === null) return '';
  if (typeof val === 'object' && val.text !== undefined) {
    return String(val.text ?? '').trim();
  }
  return String(val).replace(/[\r\t\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
};

const TEMPLATE_SPECS = {
  APPOINTMENT_CONFIRMATION: {
    category: 'appointment',
    categoryLabel: 'Appointment / Registration',
    format:
      'Hello {{1}}, your appointment with {{2}} at {{3}} is confirmed for {{4}} at {{5}}.',
    render: ([p, d, c, dt, tm]) =>
      `Hello ${p || 'Patient'}, your appointment with ${d || 'Doctor'} at ${c || 'Our Clinic'} is confirmed for ${dt || 'Not Specified'} at ${tm || 'Not Specified'}.`,
  },
  WALK_IN_CONFIRMATION: {
    category: 'appointment',
    categoryLabel: 'Walk-in Appointment',
    format:
      'Hello {{1}}, your walk-in appointment with {{2}} at {{3}} is confirmed for {{4}} at {{5}}.',
    render: ([p, d, c, dt, tm]) =>
      `Hello ${p || 'Patient'}, your walk-in appointment with ${d || 'Doctor'} at ${c || 'Our Clinic'} is confirmed for ${dt || 'Not Specified'} at ${tm || 'Not Specified'}.`,
  },
  APPOINTMENT_RESCHEDULED: {
    category: 'reschedule',
    categoryLabel: 'Appointment Rescheduled',
    format:
      'Hello {{1}}, your appointment with {{2}} at {{3}} has been rescheduled to {{4}} at {{5}}.',
    render: ([p, d, c, dt, tm]) =>
      `Hello ${p || 'Patient'}, your appointment with ${d || 'Doctor'} at ${c || 'Our Clinic'} has been rescheduled to ${dt || 'Not Specified'} at ${tm || 'Not Specified'}.`,
  },
  APPOINTMENT_CANCELLED: {
    category: 'cancellation',
    categoryLabel: 'Appointment Cancelled',
    format:
      'Hello {{1}}, your appointment with {{2}} at {{3}} scheduled for {{4}} at {{5}} has been cancelled.',
    render: ([p, d, c, dt, tm]) =>
      `Hello ${p || 'Patient'}, your appointment with ${d || 'Doctor'} at ${c || 'Our Clinic'} scheduled for ${dt || 'Not Specified'} at ${tm || 'Not Specified'} has been cancelled.`,
  },
  APPOINTMENT_MORNING_REMINDER: {
    category: 'morning_reminder',
    categoryLabel: '8:30 AM Same-Day Reminder',
    format:
      'Good morning {{1}}, this is a reminder for your appointment today at {{2}} with {{3}} at {{4}} ({{5}}).',
    render: ([p, tm, d, c, addr]) =>
      `Good morning ${p || 'Patient'}, this is a reminder for your appointment today at ${tm || 'Scheduled Time'} with ${d || 'Doctor'} at ${c || 'Our Clinic'}${addr ? ` (${addr})` : ''}.`,
  },
  INVOICE_SENT: {
    category: 'billing',
    categoryLabel: 'Billing Invoice PDF',
    format:
      '[Document: {{filename}}] Hello {{1}}, please find your billing invoice from {{2}} attached.',
    render: ([p, c], { mediaFilename }) =>
      `${mediaFilename ? `[Document: ${mediaFilename}] ` : ''}Hello ${p || 'Valued Patient'}, please find your billing invoice from ${c || 'Our Clinic'} attached.`,
  },
  STATEMENT_SENT: {
    category: 'billing',
    categoryLabel: 'Billing Statement PDF',
    format:
      '[Document: {{filename}}] Hello {{1}}, please find your billing statement covering {{2}} bill(s) attached.',
    render: ([p, count], { mediaFilename }) =>
      `${mediaFilename ? `[Document: ${mediaFilename}] ` : ''}Hello ${p || 'Patient'}, please find your billing statement covering ${count || 'your'} bill(s) attached.`,
  },
  QUOTATION_SENT: {
    category: 'quotation',
    categoryLabel: 'Treatment Estimate / Quotation',
    format:
      '[Document: {{filename}}] Hello {{1}}, please find your treatment estimate from {{2}} attached.',
    render: ([p, c], { mediaFilename, messageText }) =>
      messageText
        ? messageText
        : `${mediaFilename ? `[Document: ${mediaFilename}] ` : ''}Hello ${p || 'Valued Patient'}, please find your treatment estimate from ${c || 'Our Clinic'} attached.`,
  },
  PRESCRIPTION_SENT: {
    category: 'prescription',
    categoryLabel: 'Prescription',
    format:
      'Hi {{1}}, your prescription from {{2}} is ready. Details: {{3}}.',
    render: ([p, c, notes], { hasMedia, mediaFilename }) =>
      hasMedia || (!notes && mediaFilename)
        ? `${mediaFilename ? `[Document: ${mediaFilename}] ` : ''}Hello ${p || 'Valued Patient'}, please find your prescription from ${c || 'Our Clinic'} attached.`
        : `Hi ${p || 'Patient'}, your prescription from ${c || 'Our Clinic'} is ready. Details: ${notes || 'Attached'}.`,
  },
  BROADCAST_SENT: {
    category: 'broadcast',
    categoryLabel: 'Clinic Broadcast / Update',
    format:
      'Hello {{1}}, here is an update from the doctor: {{2}} Thank you, {{3}} team.',
    render: ([p, msg, c]) =>
      `Hello ${p || 'Patient'}, here is an update from the doctor: ${msg || ''} Thank you, ${c || 'Clinic'} team.`.replace(/\s+/g, ' ').trim(),
  },
  MANUAL_MESSAGE: {
    category: 'manual',
    categoryLabel: 'Direct WhatsApp Message',
    format: 'Direct message template to patient: {{1}}',
    render: (_params, { messageText }) => messageText || 'Custom WhatsApp message sent to patient.',
  },
};

/**
 * Renders readable template metadata & preview text for any sent patient WhatsApp call.
 */
export const renderPatientWhatsAppTemplate = ({
  messageType = '',
  templateName = '',
  bodyParameters = [],
  messageText = '',
  hasMedia = false,
  mediaType = '',
  mediaFilename = '',
  metadata = {},
} = {}) => {
  const params = Array.isArray(bodyParameters) ? bodyParameters.map(unwrapTemplateParam) : [];

  let resolvedType = String(messageType || '').trim();
  if (!resolvedType) {
    const tpl = String(templateName || '').toLowerCase();
    if (tpl.includes('reschedule')) resolvedType = 'APPOINTMENT_RESCHEDULED';
    else if (tpl.includes('cancellation')) resolvedType = 'APPOINTMENT_CANCELLED';
    else if (tpl.includes('morning')) resolvedType = 'APPOINTMENT_MORNING_REMINDER';
    else if (tpl.includes('statement')) resolvedType = 'STATEMENT_SENT';
    else if (tpl.includes('invoice_generic')) resolvedType = 'QUOTATION_SENT';
    else if (tpl.includes('invoice')) resolvedType = 'INVOICE_SENT';
    else if (tpl.includes('prescription')) resolvedType = 'PRESCRIPTION_SENT';
    else if (tpl.includes('broadcast')) resolvedType = 'BROADCAST_SENT';
    else if (tpl.includes('appointment')) resolvedType = 'APPOINTMENT_CONFIRMATION';
    else resolvedType = 'MANUAL_MESSAGE';
  }

  const spec = TEMPLATE_SPECS[resolvedType];
  const resolvedMediaName = mediaFilename || metadata?.filename || '';

  const templateFormat = spec
    ? resolvedType === 'PRESCRIPTION_SENT' && hasMedia
      ? '[Document: {{filename}}] Hello {{1}}, please find your prescription from {{2}} attached.'
      : spec.format
    : templateName
      ? `Template (${templateName}): ${params.map((_, i) => `{{${i + 1}}}`).join(', ')}`
      : 'Direct WhatsApp message';

  const templatePreview = spec
    ? spec.render(params, { hasMedia, mediaType, mediaFilename: resolvedMediaName, messageText })
    : messageText || (params.length ? params.join(' • ') : `Template '${templateName || resolvedType}' sent to patient.`);

  const patientName =
    unwrapTemplateParam(metadata?.patientName) ||
    params[0] ||
    'Patient';

  return {
    messageCategory: spec?.category || 'other',
    categoryLabel: spec?.categoryLabel || resolvedType.replace(/_/g, ' ') || 'WhatsApp Message',
    messageType: resolvedType,
    templateFormat,
    templatePreview,
    templateParams: params,
    patientName,
  };
};
