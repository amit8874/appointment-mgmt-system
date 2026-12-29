/**
 * Shared backend helpers for classifying clinic specialty types (Dental vs Skin/Dermatology)
 * and synchronizing specialty feature flags consistently across organizations.
 */

const normalizeText = (value) => String(value || '').trim().toLowerCase();

const listSpecializations = (org) => {
  if (!org) return [];
  const specs = Array.isArray(org.specializations) ? org.specializations : [];
  return [org.specialist, org.specialization, ...specs]
    .map(normalizeText)
    .filter(Boolean);
};

/**
 * Returns true if the organization represents a Dental clinic.
 */
export const isDentistOrganization = (org) => {
  if (!org) return false;
  const clinicType = normalizeText(org.clinicType);
  if (org.enabledModules?.dentist === true) return true;
  if (clinicType === 'dental' || clinicType === 'dentist') return true;
  return listSpecializations(org).some((s) => s.includes('dentist') || s === 'dental');
};

/**
 * Returns true if the organization represents a Dermatology / Skin clinic.
 */
export const isDermatologyOrganization = (org) => {
  if (!org) return false;
  const clinicType = normalizeText(org.clinicType);
  if (org.enabledModules?.dermatologist === true) return true;
  if (clinicType === 'skin' || clinicType === 'dermatology' || clinicType === 'dermatologist') {
    return true;
  }
  return listSpecializations(org).some((s) => s.includes('dermat') || s.includes('skin'));
};

/**
 * Synchronizes `enabledModules` flags on an organization document based on `clinicType` and `specialist`.
 * When `previousClinicType` indicates an explicit change away from Dental or Skin, clears stale module flags
 * unless explicit `enabledModules` overrides were provided.
 */
export const syncSpecialtyModulesOnOrg = (org, { previousClinicType = null, explicitEnabledModules = false } = {}) => {
  if (!org) return org;
  if (!org.enabledModules) {
    org.enabledModules = {};
  }

  const nextType = normalizeText(org.clinicType);
  const prevType = normalizeText(previousClinicType);
  const specs = listSpecializations(org);

  if (prevType && prevType !== nextType && !explicitEnabledModules) {
    if (prevType === 'dental' && nextType !== 'dental') {
      org.enabledModules.dentist = false;
    }
    if ((prevType === 'skin' || prevType === 'dermatology') && nextType !== 'skin' && nextType !== 'dermatology') {
      org.enabledModules.dermatologist = false;
    }
  }

  if (nextType === 'dental' || nextType === 'dentist' || specs.some((s) => s === 'dentist' || s === 'dental')) {
    org.enabledModules.dentist = true;
  }

  if (
    nextType === 'skin' ||
    nextType === 'dermatology' ||
    nextType === 'dermatologist' ||
    specs.some((s) => s.includes('dermat') || s.includes('skin'))
  ) {
    org.enabledModules.dermatologist = true;
  }

  return org;
};
