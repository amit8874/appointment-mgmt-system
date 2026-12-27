const TITLE_ONLY_REGEX = /^(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?$/i;
const TITLE_PREFIX_REGEX = /^(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?\s+/i;

const stripLeadingTitles = (raw = '') => {
  let str = String(raw || '').trim();
  let extractedTitle = '';
  while (TITLE_PREFIX_REGEX.test(str)) {
    const match = str.match(TITLE_PREFIX_REGEX);
    if (match && !extractedTitle) {
      extractedTitle = match[1].toUpperCase();
    }
    str = str.replace(TITLE_PREFIX_REGEX, '').trim();
  }
  if (TITLE_ONLY_REGEX.test(str)) {
    if (!extractedTitle) extractedTitle = str.replace(/\./g, '').toUpperCase();
    str = '';
  }
  return { cleanName: str, extractedTitle };
};

/**
 * Splits a full name by spaces after stripping any leading title/designation:
 * - 1 word  ("Amit")              -> { firstName: "Amit", middleName: "", lastName: "" }
 * - 2 words ("Amit Maurya")       -> { firstName: "Amit", middleName: "", lastName: "Maurya" }
 * - 3 words ("Amit Kumar Maurya") -> { firstName: "Amit", middleName: "Kumar", lastName: "Maurya" }
 */
export const splitPatientFullName = (rawName = '') => {
  const { cleanName, extractedTitle } = stripLeadingTitles(rawName);
  const parts = cleanName ? cleanName.split(/\s+/).filter(Boolean) : [];

  let firstName = '';
  let middleName = '';
  let lastName = '';

  if (parts.length === 1) {
    firstName = parts[0];
  } else if (parts.length === 2) {
    firstName = parts[0];
    lastName = parts[1];
  } else if (parts.length >= 3) {
    firstName = parts[0];
    middleName = parts.slice(1, -1).join(' ');
    lastName = parts[parts.length - 1];
  }

  return {
    firstName,
    middleName,
    lastName,
    cleanFullName: [firstName, middleName, lastName].filter(Boolean).join(' '),
    extractedTitle,
  };
};

/**
 * Utility to parse, clean and extract pure patient full name and designation.
 * Prevents titles from appearing inside the 'fullName' text input
 * and prevents duplicate designations (e.g. "MR. MR. Amit Maurya").
 */
export const extractCleanNameAndDesignation = (patient = {}) => {
  if (!patient) return { cleanFullName: '', designation: 'MR.' };

  let rawName = '';
  let designation = '';
  let gender = '';

  if (typeof patient === 'string') {
    rawName = patient.trim();
  } else if (typeof patient === 'object') {
    rawName = String(
      patient.fullName ||
      [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(' ') ||
      patient.patientName ||
      patient.name ||
      ''
    ).trim();
    designation = String(patient.designation || '').trim();
    gender = String(patient.gender || '').trim();
  }

  let { cleanName, extractedTitle } = stripLeadingTitles(rawName);

  // Fallback to explicit firstName/middleName/lastName if fullName only had a title
  if (!cleanName && typeof patient === 'object') {
    const fallbackRaw = [patient.firstName, patient.middleName, patient.lastName]
      .filter(Boolean)
      .join(' ');
    const cleaned = stripLeadingTitles(fallbackRaw);
    cleanName = cleaned.cleanName;
    if (!extractedTitle) extractedTitle = cleaned.extractedTitle;
  }

  const effectiveTitle = (designation || extractedTitle || '').toUpperCase().replace(/\./g, '');

  let finalDesignation = 'MR.';
  if (effectiveTitle === 'MISS') {
    finalDesignation = 'MISS';
  } else if (['MS', 'MRS', 'SHRI', 'SMT'].includes(effectiveTitle)) {
    finalDesignation = `${effectiveTitle}.`;
  } else if (effectiveTitle === 'DR' || effectiveTitle === 'PROF' || effectiveTitle === 'MR') {
    finalDesignation = 'MR.';
  } else if (gender) {
    const g = gender.toLowerCase();
    if (g === 'female') finalDesignation = 'MS.';
  }

  return {
    cleanFullName: cleanName,
    designation: finalDesignation,
  };
};

/**
 * Resolves clean firstName, middleName, lastName, and designation for displaying or editing
 * a patient record (safely cleans legacy DB rows where firstName was saved as "MR.").
 */
export const resolveDisplayPatientNames = (patient = {}) => {
  if (!patient) {
    return { designation: '', firstName: '', middleName: '', lastName: '', cleanFullName: '' };
  }

  const rawFirst = String(patient.firstName || '').trim();
  const rawMiddle = String(patient.middleName || '').trim();
  const rawLast = String(patient.lastName || '').trim();
  const rawDes = String(patient.designation || '').trim();

  // If DB firstName was corrupted with a title (e.g. "MR." or "MR. Amit") or missing,
  // re-split cleanly from the full name string
  const firstIsCorrupted = !rawFirst || TITLE_ONLY_REGEX.test(rawFirst) || TITLE_PREFIX_REGEX.test(rawFirst);

  if (firstIsCorrupted) {
    const combinedRaw =
      [rawFirst, rawMiddle, rawLast].filter(Boolean).join(' ') || patient.fullName || '';
    const strippedFromFields = stripLeadingTitles(combinedRaw);
    const sourceForSplit = strippedFromFields.cleanName
      ? combinedRaw
      : patient.fullName || '';
    const split = splitPatientFullName(sourceForSplit);
    const desTitle = rawDes || (split.extractedTitle ? `${split.extractedTitle}.` : '');
    return {
      designation: desTitle === 'MISS.' ? 'MISS' : desTitle,
      firstName: split.firstName,
      middleName: split.middleName,
      lastName: split.lastName,
      cleanFullName: split.cleanFullName,
    };
  }

  const cleanMiddle = stripLeadingTitles(rawMiddle).cleanName;
  const cleanLast = stripLeadingTitles(rawLast).cleanName;

  return {
    designation: rawDes,
    firstName: rawFirst,
    middleName: cleanMiddle,
    lastName: cleanLast,
    cleanFullName: [rawFirst, cleanMiddle, cleanLast].filter(Boolean).join(' '),
  };
};

/**
 * Normalizes a rebook, initialData, or existing patient object into unified
 * form fields, active extra-field flags, and a resolved existing patient ID.
 */
export const buildPatientPrefillPatch = (raw = {}) => {
  if (!raw || typeof raw !== 'object') {
    return { resolvedPatientId: '', patientFields: {}, appointmentFields: {}, activeExtras: {} };
  }

  const nestedPatient = raw.patient && typeof raw.patient === 'object' ? raw.patient : null;
  const src = nestedPatient ? { ...nestedPatient, ...raw } : raw;
  const { cleanFullName, designation } = extractCleanNameAndDesignation(src);

  const rawPatientId = src.patientId || nestedPatient?.patientId || nestedPatient?._id || (!src.id && src._id) || '';
  const resolvedPatientId =
    rawPatientId && String(rawPatientId).trim() !== 'Loading...'
      ? String(rawPatientId).trim()
      : '';

  const rawGender = String(src.gender || '').trim();
  const gender = rawGender
    ? rawGender.charAt(0).toUpperCase() + rawGender.slice(1).toLowerCase()
    : 'Male';

  const phone = src.phone || src.patientPhone || src.mobile || src.contactNumber || src.contact || '';
  const email = src.email || src.patientEmail || '';
  const address = src.address || src.streetAddress || '';
  const city = src.city || '';
  const state = src.state || '';
  const zip = src.zip || src.postalCode || '';
  const bloodGroup = src.bloodGroup || '';
  const religion = src.religion || '';
  const alternateMobile = src.alternateMobile || src.alternatePhone || '';
  const emergencyContact = src.emergencyContact || '';
  const emergencyPhone = src.emergencyPhone || '';
  const allergies = src.allergies || '';
  const pastMedicalHistory = src.pastMedicalHistory || '';

  const patientFields = {
    ...(resolvedPatientId ? { patientId: resolvedPatientId } : {}),
    designation: designation || src.designation || 'MR.',
    fullName: cleanFullName,
    age: src.age ?? src.patientAge ?? '',
    ageType: src.ageType || 'Year',
    gender,
    phone,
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
    pastMedicalHistory,
  };

  const appointmentFields = {};
  const dept = src.department || src.specialty || src.specialization;
  if (dept) appointmentFields.department = dept;
  const doc = src.doctor || src.doctorId;
  if (doc) appointmentFields.doctor = doc;
  const apptDate = src.appointmentDate || src.date;
  if (apptDate) appointmentFields.appointmentDate = apptDate;
  if (src.appointmentTime !== undefined || src.time !== undefined) {
    appointmentFields.appointmentTime = src.appointmentTime ?? src.time ?? '';
  }
  const symptoms = src.symptoms || src.reason || src.procedure;
  if (symptoms) appointmentFields.symptoms = symptoms;
  if (src.notes !== undefined) appointmentFields.notes = src.notes || '';

  const activeExtras = {
    email: Boolean(email),
    bloodGroup: Boolean(bloodGroup),
    religion: Boolean(religion),
    address: Boolean(address || city || state || zip),
    alternateMobile: Boolean(alternateMobile),
    emergencyContact: Boolean(emergencyContact || emergencyPhone),
    medicalHistory: Boolean(pastMedicalHistory || allergies),
  };

  return { resolvedPatientId, patientFields, appointmentFields, activeExtras };
};

/**
 * Decides how phone lookup (/patients/by-mobile/:phone) should handle returned
 * patient(s) without overwriting a user-typed new patient name or breaking family switching.
 */
export const resolvePhoneLookupAction = ({
  patients = [],
  currentFullName = '',
  currentSelectedId = null,
  suppressedPhone = null,
  phone = '',
} = {}) => {
  if (!Array.isArray(patients) || patients.length === 0) {
    return { action: 'none', existingPatients: [], matchedPatient: null };
  }

  if (currentSelectedId || (suppressedPhone && suppressedPhone === phone)) {
    return { action: 'list_only', existingPatients: patients, matchedPatient: null };
  }

  const typedName = String(currentFullName || '').trim().toLowerCase();
  const exactOrPartialMatch = typedName
    ? patients.find((p) => {
        const { cleanFullName } = extractCleanNameAndDesignation(p);
        const pName = cleanFullName.trim().toLowerCase();
        return pName && (pName === typedName || pName.includes(typedName) || typedName.includes(pName));
      })
    : null;

  if (exactOrPartialMatch) {
    return { action: 'select', existingPatients: patients, matchedPatient: exactOrPartialMatch };
  }

  // Respect an already-entered distinct name (e.g., registering Patient B with Patient A's phone)
  if (typedName) {
    return { action: 'list_only', existingPatients: patients, matchedPatient: null };
  }

  // Single patient on this number: auto-fill for speed while keeping switcher + "New Patient" option visible.
  // Multiple patients (A, B, ...): prompt the user to explicitly choose which patient or register a new one.
  if (patients.length === 1) {
    return { action: 'select', existingPatients: patients, matchedPatient: patients[0] };
  }

  return { action: 'prompt', existingPatients: patients, matchedPatient: null };
};
