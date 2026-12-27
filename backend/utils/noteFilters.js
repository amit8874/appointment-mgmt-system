/**
 * Pure query filters & classification helpers to keep Clinical Notes
 * strictly separated from Simple Patient / Registration / Rebook / Reschedule notes,
 * including legacy records already stored in PatientClinicalNote before separation.
 */

/**
 * MongoDB filter matching only true Clinical Notes inside PatientClinicalNote:
 * - Explicitly tagged noteCategory: 'clinical', OR
 * - Legacy pre-separation notes without noteCategory: 'patient' that have neither
 *   noteType === 'appointment' nor a non-null appointmentId.
 */
export const CLINICAL_ONLY_FILTER = {
  $or: [
    { noteCategory: 'clinical' },
    {
      noteCategory: { $nin: ['patient'] },
      $and: [
        { noteType: { $ne: 'appointment' } },
        { $or: [{ appointmentId: null }, { appointmentId: { $exists: false } }] },
      ],
    },
  ],
};

/**
 * Inverse MongoDB filter matching legacy Registration / Rebook / Reschedule / Appointment notes
 * that were stored inside PatientClinicalNote before PatientNote separation.
 */
export const LEGACY_PATIENT_NOTE_FILTER = {
  noteCategory: { $ne: 'clinical' },
  $or: [
    { noteCategory: 'patient' },
    { noteType: 'appointment' },
    { appointmentId: { $exists: true, $ne: null } },
  ],
};

/**
 * Pure in-memory predicate matching the exact semantics of CLINICAL_ONLY_FILTER
 * for unit verification and post-fetch sanity checks.
 */
export const isClinicalNoteRecord = (note) => {
  if (!note || typeof note !== 'object') return false;
  if (note.noteCategory === 'clinical') return true;
  if (note.noteCategory === 'patient') return false;
  if (note.noteType === 'appointment') return false;
  if (note.appointmentId !== null && note.appointmentId !== undefined && note.appointmentId !== '') {
    return false;
  }
  return true;
};

/**
 * Pure in-memory predicate matching legacy non-clinical patient/appointment notes
 * stored inside PatientClinicalNote prior to separation.
 */
export const isLegacyPatientNoteRecord = (note) => {
  if (!note || typeof note !== 'object') return false;
  return !isClinicalNoteRecord(note);
};

/**
 * Append a clause to a Mongoose query object using $and without clobbering existing $or/$and keys.
 */
export const appendAndCondition = (query, condition) => {
  if (!condition) return query;
  const next = { ...query };
  next.$and = [...(Array.isArray(next.$and) ? next.$and : []), condition];
  return next;
};
