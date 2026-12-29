/**
 * Frontend helpers to classify the active organization's specialty cleanly across
 * clinic admins, doctors, and receptionists of the same organization.
 */

const norm = (value) => String(value || '').trim().toLowerCase();

const collectOrgSpecializations = (org) => {
  if (!org) return [];
  const orgSpecs = Array.isArray(org.specializations) ? org.specializations : [];
  return [org.specialist, org.specialization, ...orgSpecs]
    .map(norm)
    .filter(Boolean);
};

/**
 * Returns true if the active organization is a Dental clinic.
 */
export const checkIsDentistClinic = (user) => {
  const org = user?.organization || user?.organizationId;
  if (!org || typeof org !== 'object') return false;
  const clinicType = norm(org.clinicType);
  if (org.enabledModules?.dentist === true) return true;
  if (clinicType === 'dental' || clinicType === 'dentist') return true;
  return collectOrgSpecializations(org).some((s) => s === 'dentist' || s === 'dental' || s.includes('dentist'));
};

/**
 * Returns true if the active organization is a Skin / Dermatology clinic.
 */
export const checkIsDermatologyClinic = (user) => {
  const org = user?.organization || user?.organizationId;
  if (!org || typeof org !== 'object') return false;
  const clinicType = norm(org.clinicType);
  if (org.enabledModules?.dermatologist === true) return true;
  if (clinicType === 'skin' || clinicType === 'dermatology' || clinicType === 'dermatologist') {
    return true;
  }
  return collectOrgSpecializations(org).some((s) => s.includes('dermat') || s.includes('skin'));
};
