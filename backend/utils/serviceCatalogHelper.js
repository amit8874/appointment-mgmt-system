import GlobalServiceCatalog from '../models/GlobalServiceCatalog.js';
import DentalProcedureMaster from '../models/DentalProcedureMaster.js';
import Organization from '../models/Organization.js';
import Doctor from '../models/Doctor.js';

export const CONSULTATION_FEE_SERVICE_NAME = 'Consultation Fee';
export const CONSULTATION_FEE_DEFAULT_COLOR = '#68B45D'; // Light Green

// 36 distinct multi-hue palette colors (matching ServiceColorPicker swatches, excluding Consultation Fee green #68B45D)
export const DEFAULT_SERVICE_COLOR_PALETTE = [
  '#2F9CE8', '#EC5628', '#7547E5', '#0DA98C', '#D64589', '#E89D32',
  '#3452A6', '#ED534E', '#118B9C', '#AA2BB7', '#9FB033', '#875CC0',
  '#0676E8', '#D92E00', '#078E7B', '#CB5B7D', '#E87609', '#5B12CA',
  '#10448A', '#A72C33', '#076E5F', '#BE2B66', '#D7B04C', '#7F1597',
  '#2187D1', '#B32F0D', '#0C5F72', '#8D1552', '#96933E', '#6B82C0',
  '#57B8EB', '#EC8668', '#13BFA3', '#BA76C8', '#EFB24A', '#528A30',
];

let catalogBackfilled = false;
let backfillPromise = null;

const escapeRegex = (str) => str.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

export const normalizeServiceName = (name) => String(name || '').trim().toLowerCase();

export const isConsultationFeeName = (name) => {
  const norm = normalizeServiceName(name);
  return norm === 'consultation fee' || norm === 'consultant fee';
};

const hashServiceName = (name) => {
  const norm = normalizeServiceName(name);
  let hash = 2166136261;
  for (let i = 0; i < norm.length; i += 1) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

/**
 * Deterministic fallback color for a service name (never empty).
 */
export const getDeterministicServiceColor = (name) => {
  if (isConsultationFeeName(name)) return CONSULTATION_FEE_DEFAULT_COLOR;
  const norm = normalizeServiceName(name);
  if (!norm) return DEFAULT_SERVICE_COLOR_PALETTE[0];
  return DEFAULT_SERVICE_COLOR_PALETTE[hashServiceName(norm) % DEFAULT_SERVICE_COLOR_PALETTE.length];
};

/**
 * Assigns a distinct unused palette color starting from the service name's hash slot,
 * ensuring every service receives a different default color where palette capacity allows.
 */
export const pickDistinctServiceColor = (name, usedColorsUpper = new Set()) => {
  if (isConsultationFeeName(name)) {
    usedColorsUpper.add(CONSULTATION_FEE_DEFAULT_COLOR.toUpperCase());
    return CONSULTATION_FEE_DEFAULT_COLOR;
  }
  const len = DEFAULT_SERVICE_COLOR_PALETTE.length;
  const startIdx = hashServiceName(name) % len;
  for (let offset = 0; offset < len; offset += 1) {
    const candidate = DEFAULT_SERVICE_COLOR_PALETTE[(startIdx + offset) % len];
    if (!usedColorsUpper.has(candidate.toUpperCase())) {
      usedColorsUpper.add(candidate.toUpperCase());
      return candidate;
    }
  }
  const fallback = DEFAULT_SERVICE_COLOR_PALETTE[startIdx];
  usedColorsUpper.add(fallback.toUpperCase());
  return fallback;
};

/**
 * Sync Consultation Fee price change back to Organization.consultationFee and clinic Doctors.
 */
export const syncConsultationFeeToOrganizationAndDoctors = async (
  organizationId,
  newFee,
  previousFee = null
) => {
  if (!organizationId || newFee === undefined || newFee === null || isNaN(Number(newFee))) return;
  const numericFee = Math.max(0, Number(newFee));

  try {
    await Organization.findByIdAndUpdate(organizationId, {
      $set: { consultationFee: numericFee },
    });

    const doctors = await Doctor.find({ organizationId });
    if (doctors.length === 1) {
      doctors[0].fee = numericFee;
      await doctors[0].save();
    } else if (doctors.length > 1) {
      for (const doc of doctors) {
        const docFee = Number(doc.fee || 0);
        const matchesPrevious = previousFee !== null && docFee === Number(previousFee);
        if (docFee === 0 || matchesPrevious) {
          doc.fee = numericFee;
          await doc.save();
        }
      }
    }
  } catch (err) {
    console.warn('Could not sync Consultation Fee to Organization/Doctors:', err.message);
  }
};

/**
 * Update the Consultation Fee service cost when Organization.consultationFee changes externally.
 */
export const syncConsultationFeeServicePrice = async (organizationId, fee) => {
  if (!organizationId || fee === undefined || fee === null || isNaN(Number(fee))) return null;
  const numericFee = Math.max(0, Number(fee));

  await ensureConsultationFeeServiceForOrg(organizationId);

  return DentalProcedureMaster.findOneAndUpdate(
    {
      organizationId,
      doctorId: null,
      name: new RegExp(`^consultation\\s*fee$`, 'i'),
    },
    {
      $set: {
        defaultCost: numericFee,
        isConsultationFee: true,
        isSystemProtected: true,
        isActive: true,
      },
    },
    { new: true }
  ).lean();
};

/**
 * Ensure every organization has a default protected "Consultation Fee" service
 * with default Light Green color (#68B45D) and fee seeded from registration / clinic / doctor.
 */
export const ensureConsultationFeeServiceForOrg = async (organizationId) => {
  if (!organizationId) return null;

  try {
    const consultRegex = /^consultation\s*fee$/i;
    let existing = await DentalProcedureMaster.findOne({
      organizationId,
      doctorId: null,
      name: consultRegex,
    });

    const [orgDoc, primaryDoc] = await Promise.all([
      Organization.findById(organizationId).select('consultationFee').lean().catch(() => null),
      Doctor.findOne({ organizationId }).sort({ createdAt: 1 }).select('fee').lean().catch(() => null),
    ]);

    const registeredFee =
      Number(orgDoc?.consultationFee) > 0
        ? Number(orgDoc.consultationFee)
        : Number(primaryDoc?.fee) > 0
        ? Number(primaryDoc.fee)
        : 0;

    if (existing) {
      let dirty = false;
      if (existing.name !== CONSULTATION_FEE_SERVICE_NAME) {
        existing.name = CONSULTATION_FEE_SERVICE_NAME;
        dirty = true;
      }
      if (!existing.isConsultationFee) {
        existing.isConsultationFee = true;
        dirty = true;
      }
      if (!existing.isSystemProtected) {
        existing.isSystemProtected = true;
        dirty = true;
      }
      if (existing.isActive === false) {
        existing.isActive = true;
        dirty = true;
      }
      if (!existing.color || !String(existing.color).trim()) {
        existing.color = CONSULTATION_FEE_DEFAULT_COLOR;
        dirty = true;
      }
      if ((Number(existing.defaultCost) || 0) === 0 && registeredFee > 0) {
        existing.defaultCost = registeredFee;
        dirty = true;
      }
      if (dirty) {
        await existing.save();
      }
      return existing;
    }

    // Ensure "Consultation Fee" exists in GlobalServiceCatalog without forcing color globally
    await GlobalServiceCatalog.findOneAndUpdate(
      { normalizedName: 'consultation fee' },
      {
        $setOnInsert: {
          name: CONSULTATION_FEE_SERVICE_NAME,
          normalizedName: 'consultation fee',
          defaultCost: registeredFee,
          category: 'Consultation',
          isActive: true,
        },
      },
      { upsert: true, new: true }
    ).catch(() => {});

    return await DentalProcedureMaster.findOneAndUpdate(
      {
        organizationId,
        doctorId: null,
        name: consultRegex,
      },
      {
        $setOnInsert: {
          organizationId,
          doctorId: null,
          name: CONSULTATION_FEE_SERVICE_NAME,
          defaultCost: registeredFee,
          color: CONSULTATION_FEE_DEFAULT_COLOR,
          description: 'Doctor consultation fee',
          isConsultationFee: true,
          isSystemProtected: true,
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    if (err.code !== 11000) {
      console.warn('ensureConsultationFeeServiceForOrg warning:', err.message);
    }
    return null;
  }
};

/**
 * One-time per process: backfill any pre-existing DentalProcedureMaster entries
 * into GlobalServiceCatalog so previously created services are visible globally
 * without exposing organization-private details.
 */
export const ensureCatalogBackfilled = async () => {
  if (catalogBackfilled) return;
  if (backfillPromise) return backfillPromise;

  backfillPromise = (async () => {
    try {
      const existingOrgEntries = await DentalProcedureMaster.find({ isActive: true })
        .sort({ createdAt: 1 })
        .select('name defaultCost organizationId')
        .lean();

      if (existingOrgEntries.length > 0) {
        const opsMap = new Map();
        for (const entry of existingOrgEntries) {
          const trimmed = String(entry.name || '').trim();
          const normalized = normalizeServiceName(trimmed);
          if (!normalized) continue;
          const cost = Number(entry.defaultCost) || 0;

          if (!opsMap.has(normalized)) {
            opsMap.set(normalized, {
              name: trimmed,
              normalizedName: normalized,
              defaultCost: cost,
              createdByOrganizationId: entry.organizationId || undefined,
            });
          } else if (opsMap.get(normalized).defaultCost === 0 && cost > 0) {
            opsMap.get(normalized).defaultCost = cost;
          }
        }

        const ops = Array.from(opsMap.values()).map((doc) => ({
          updateOne: {
            filter: { normalizedName: doc.normalizedName },
            update: {
              $setOnInsert: {
                name: doc.name,
                normalizedName: doc.normalizedName,
                defaultCost: doc.defaultCost,
                createdByOrganizationId: doc.createdByOrganizationId,
                isActive: true,
              },
            },
            upsert: true,
          },
        }));

        if (ops.length > 0) {
          await GlobalServiceCatalog.bulkWrite(ops, { ordered: false }).catch((err) => {
            if (err.code !== 11000) {
              console.warn('GlobalServiceCatalog backfill warning:', err.message);
            }
          });
        }
      }
      catalogBackfilled = true;
    } catch (err) {
      console.warn('Error during GlobalServiceCatalog backfill:', err.message);
    } finally {
      backfillPromise = null;
    }
  })();

  return backfillPromise;
};

/**
 * Upsert a service into the GlobalServiceCatalog (visible across all organizations)
 * and save/update the current organization's own price override in DentalProcedureMaster.
 *
 * - Brand-new service: added to GlobalServiceCatalog with initial defaultCost AND saved for current organization.
 * - Existing global service with org price change: ONLY updates current organization's DentalProcedureMaster;
 *   GlobalServiceCatalog and other organizations' prices remain untouched.
 */
export const upsertServiceAndOrgPrice = async (
  organizationId,
  serviceName,
  cost,
  { allowZeroOverwrite = false, color, description } = {}
) => {
  const trimmed = String(serviceName || '').trim();
  const normalized = normalizeServiceName(trimmed);
  if (!normalized) return null;

  const hasExplicitCost = cost !== undefined && cost !== null && cost !== '' && !isNaN(Number(cost));
  const numericCost = hasExplicitCost ? Math.max(0, Number(cost)) : null;
  const hasColorField = typeof color === 'string';
  const hasDescriptionField = typeof description === 'string';

  // 1. Ensure service exists in the cross-organization GlobalServiceCatalog (NEVER store org color/description globally)
  try {
    const existingGlobal = await GlobalServiceCatalog.findOne({ normalizedName: normalized });
    if (!existingGlobal) {
      await GlobalServiceCatalog.findOneAndUpdate(
        { normalizedName: normalized },
        {
          $setOnInsert: {
            name: trimmed,
            normalizedName: normalized,
            defaultCost: numericCost !== null ? numericCost : 0,
            createdByOrganizationId: organizationId || undefined,
            isActive: true,
          },
        },
        { upsert: true, new: true }
      );
    } else if ((existingGlobal.defaultCost === 0 || !existingGlobal.defaultCost) && numericCost !== null && numericCost > 0) {
      // Only fill initial reference price if global entry had 0 price
      existingGlobal.defaultCost = numericCost;
      existingGlobal.isActive = true;
      await existingGlobal.save();
    } else if (!existingGlobal.isActive) {
      existingGlobal.isActive = true;
      await existingGlobal.save();
    }
  } catch (err) {
    if (err.code !== 11000) {
      console.warn('Could not upsert GlobalServiceCatalog entry:', err.message);
    }
  }

  if (!organizationId) return null;

  // 2. Save or update this organization's own price, color, and description override
  const shouldSaveOrgPrice =
    numericCost !== null && (numericCost > 0 || allowZeroOverwrite);
  const shouldSaveOrgMeta = hasColorField || hasDescriptionField;

  if (!shouldSaveOrgPrice && !shouldSaveOrgMeta) {
    return null;
  }

  const isConsult = isConsultationFeeName(trimmed);
  const effectiveName = isConsult ? CONSULTATION_FEE_SERVICE_NAME : trimmed;
  const effectiveColor =
    hasColorField
      ? (color.trim() || (isConsult ? CONSULTATION_FEE_DEFAULT_COLOR : ''))
      : isConsult
      ? CONSULTATION_FEE_DEFAULT_COLOR
      : undefined;

  const nameRegex = new RegExp(`^${escapeRegex(effectiveName)}$`, 'i');

  try {
    let orgDoc = await DentalProcedureMaster.findOne({
      organizationId,
      doctorId: null,
      name: nameRegex,
    });

    if (orgDoc) {
      const previousCost = Number(orgDoc.defaultCost || 0);
      orgDoc.name = effectiveName;
      if (shouldSaveOrgPrice) orgDoc.defaultCost = numericCost;
      if (effectiveColor !== undefined) orgDoc.color = effectiveColor;
      if (hasDescriptionField) orgDoc.description = description.trim();
      if (isConsult) {
        orgDoc.isConsultationFee = true;
        orgDoc.isSystemProtected = true;
      }
      orgDoc.isActive = true;
      const savedDoc = await orgDoc.save();

      if (isConsult && shouldSaveOrgPrice) {
        await syncConsultationFeeToOrganizationAndDoctors(
          organizationId,
          savedDoc.defaultCost,
          previousCost
        );
      }
      return savedDoc;
    }

    const createPayload = {
      organizationId,
      doctorId: null,
      name: effectiveName,
      defaultCost: numericCost !== null ? numericCost : 0,
      color: effectiveColor !== undefined ? effectiveColor : '',
      description: hasDescriptionField ? description.trim() : '',
      isConsultationFee: isConsult,
      isSystemProtected: isConsult,
      isActive: true,
    };

    const upserted = await DentalProcedureMaster.findOneAndUpdate(
      {
        organizationId,
        doctorId: null,
        name: nameRegex,
      },
      createPayload,
      { upsert: true, new: true }
    );

    if (isConsult && shouldSaveOrgPrice) {
      await syncConsultationFeeToOrganizationAndDoctors(organizationId, upserted.defaultCost, null);
    }

    return upserted;
  } catch (err) {
    if (err.code === 11000) {
      try {
        const fallbackUpdate = { name: effectiveName, isActive: true };
        if (isConsult) {
          fallbackUpdate.isConsultationFee = true;
          fallbackUpdate.isSystemProtected = true;
        }
        if (shouldSaveOrgPrice) fallbackUpdate.defaultCost = numericCost;
        if (effectiveColor !== undefined) fallbackUpdate.color = effectiveColor;
        if (hasDescriptionField) fallbackUpdate.description = description.trim();
        const fallbackSaved = await DentalProcedureMaster.findOneAndUpdate(
          { organizationId, name: nameRegex },
          fallbackUpdate,
          { new: true }
        );
        if (isConsult && shouldSaveOrgPrice && fallbackSaved) {
          await syncConsultationFeeToOrganizationAndDoctors(
            organizationId,
            fallbackSaved.defaultCost,
            null
          );
        }
        return fallbackSaved;
      } catch (innerErr) {
        console.warn('Could not update org procedure master after duplicate key:', innerErr.message);
      }
    } else {
      console.warn('Could not upsert org procedure master:', err.message);
    }
  }

  return null;
};

/**
 * Bulk helper to sync multiple { name, defaultCost } items for an organization.
 */
export const upsertServicesBulk = async (organizationId, items = []) => {
  if (!Array.isArray(items) || items.length === 0) return [];
  const results = [];
  for (const item of items) {
    if (!item) continue;
    const svcName = item.name || item.procedure || item.procedureName || item.description;
    const svcCost = item.defaultCost !== undefined ? item.defaultCost : (item.unitCost ?? item.unitPrice ?? item.cost ?? item.price);
    if (svcName && String(svcName).trim()) {
      const saved = await upsertServiceAndOrgPrice(organizationId, svcName, svcCost);
      if (saved) results.push(saved);
    }
  }
  return results;
};

/**
 * Fetch all globally available services merged with the current organization's custom prices.
 * Never exposes organization-specific data from other organizations.
 */
export const getMergedServicesForOrganization = async (organizationId) => {
  await ensureCatalogBackfilled();
  if (organizationId) {
    await ensureConsultationFeeServiceForOrg(organizationId);
  }

  const [globalServices, orgOverrides] = await Promise.all([
    GlobalServiceCatalog.find({ isActive: true })
      .select('_id name normalizedName defaultCost category createdAt updatedAt')
      .sort({ name: 1 })
      .lean(),
    organizationId
      ? DentalProcedureMaster.find({ organizationId })
          .select('_id name defaultCost color description isConsultationFee isSystemProtected isActive doctorId updatedAt')
          .sort({ updatedAt: 1 })
          .lean()
      : [],
  ]);

  const hiddenNames = new Set();
  const activeOrgOverrides = [];
  for (const ov of orgOverrides) {
    const key = normalizeServiceName(ov.name);
    if (!key) continue;
    if (ov.isActive === false && !ov.isConsultationFee && !isConsultationFeeName(ov.name)) {
      hiddenNames.add(key);
    } else {
      hiddenNames.delete(key);
      activeOrgOverrides.push(ov);
    }
  }

  const mergedMap = new Map();

  // 1. Seed with global cross-organization services (name + creator's initial defaultCost, NO org color)
  for (const gs of globalServices) {
    const key = gs.normalizedName || normalizeServiceName(gs.name);
    if (!key || hiddenNames.has(key)) continue;
    const isConsult = isConsultationFeeName(gs.name);
    mergedMap.set(key, {
      _id: gs._id,
      globalId: gs._id,
      name: isConsult ? CONSULTATION_FEE_SERVICE_NAME : gs.name,
      defaultCost: Number(gs.defaultCost) || 0,
      category: gs.category || (isConsult ? 'Consultation' : 'General'),
      color: isConsult ? CONSULTATION_FEE_DEFAULT_COLOR : '',
      description: '',
      isOrgCustomPrice: false,
      isOrgCustomized: isConsult,
      isConsultationFee: isConsult,
      canDelete: !isConsult,
    });
  }

  // 2. Overlay current organization's prices, color & description; org-wide (doctorId == null) takes precedence
  const sortedOrgOverrides = [...activeOrgOverrides].sort((a, b) => {
    const aIsOrgWide = !a.doctorId ? 1 : 0;
    const bIsOrgWide = !b.doctorId ? 1 : 0;
    if (aIsOrgWide !== bIsOrgWide) return aIsOrgWide - bIsOrgWide;
    return new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0);
  });

  for (const ov of sortedOrgOverrides) {
    const key = normalizeServiceName(ov.name);
    if (!key) continue;
    const existing = mergedMap.get(key);
    const isConsult = Boolean(ov.isConsultationFee || isConsultationFeeName(ov.name));
    mergedMap.set(key, {
      _id: ov._id,
      globalId: existing?.globalId || existing?._id || null,
      name: isConsult ? CONSULTATION_FEE_SERVICE_NAME : (ov.name || existing?.name),
      defaultCost: Number(ov.defaultCost) || 0,
      category: existing?.category || (isConsult ? 'Consultation' : 'General'),
      color: ov.color && String(ov.color).trim()
        ? String(ov.color).trim()
        : isConsult
        ? CONSULTATION_FEE_DEFAULT_COLOR
        : '',
      description: ov.description || '',
      isOrgCustomPrice: true,
      isOrgCustomized: Boolean((ov.color && String(ov.color).trim()) || ov.description),
      isDefaultColor: !Boolean(ov.color && String(ov.color).trim()) && !isConsult,
      isConsultationFee: isConsult,
      canDelete: !isConsult && !ov.isSystemProtected,
    });
  }

  const sortedMerged = Array.from(mergedMap.values()).sort((a, b) => {
    if (a.isConsultationFee && !b.isConsultationFee) return -1;
    if (!a.isConsultationFee && b.isConsultationFee) return 1;
    return a.name.localeCompare(b.name);
  });

  // Assign a distinct non-empty default color to every service that has no explicit org color yet,
  // preserving every Admin-customized color and Consultation Fee's green.
  const usedColorsUpper = new Set();
  for (const item of sortedMerged) {
    if (item.color && String(item.color).trim()) {
      usedColorsUpper.add(String(item.color).trim().toUpperCase());
    }
  }
  for (const item of sortedMerged) {
    if (!item.color || !String(item.color).trim()) {
      item.color = pickDistinctServiceColor(item.name, usedColorsUpper);
      item.isDefaultColor = !item.isConsultationFee;
    } else if (item.isConsultationFee && !item.isOrgCustomized) {
      item.isDefaultColor = true;
    }
  }

  return sortedMerged;
};

/**
 * Update a service for the current organization (price, color, description, and optional rename).
 */
export const updateOrganizationService = async (
  organizationId,
  serviceId,
  { name, defaultCost, color, description, previousName } = {}
) => {
  if (!organizationId) return null;

  let existingOrgDoc = null;
  if (serviceId) {
    existingOrgDoc = await DentalProcedureMaster.findOne({ _id: serviceId, organizationId });
  }

  const isConsult = Boolean(
    existingOrgDoc?.isConsultationFee ||
      isConsultationFeeName(name) ||
      isConsultationFeeName(previousName) ||
      isConsultationFeeName(existingOrgDoc?.name)
  );

  const trimmedName = isConsult
    ? CONSULTATION_FEE_SERVICE_NAME
    : String(name || previousName || existingOrgDoc?.name || '').trim();
  if (!trimmedName) return null;

  const numericCost =
    defaultCost !== undefined && defaultCost !== null && defaultCost !== '' && !isNaN(Number(defaultCost))
      ? Math.max(0, Number(defaultCost))
      : existingOrgDoc?.defaultCost ?? 0;

  // Ensure any new/renamed name is in GlobalServiceCatalog without touching global color/description
  await upsertServiceAndOrgPrice(organizationId, trimmedName, numericCost, {
    allowZeroOverwrite: true,
    color:
      typeof color === 'string'
        ? color || (isConsult ? CONSULTATION_FEE_DEFAULT_COLOR : '')
        : existingOrgDoc?.color || (isConsult ? CONSULTATION_FEE_DEFAULT_COLOR : ''),
    description: typeof description === 'string' ? description : existingOrgDoc?.description || '',
  });

  // If renamed from an older non-protected org entry under a different name, deactivate the old org entry
  if (
    !isConsult &&
    existingOrgDoc &&
    normalizeServiceName(existingOrgDoc.name) !== normalizeServiceName(trimmedName)
  ) {
    existingOrgDoc.isActive = false;
    await existingOrgDoc.save();
  }

  const updated = await DentalProcedureMaster.findOne({
    organizationId,
    doctorId: null,
    name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i'),
  }).lean();

  return updated;
};

/**
 * Hide/delete a service strictly for the current organization (leaves GlobalServiceCatalog & other orgs intact).
 * Protected services such as Consultation Fee cannot be deleted.
 */
export const deleteOrganizationService = async (organizationId, serviceId, serviceName = '') => {
  if (!organizationId) return { deleted: false, protected: false };

  // 1. Check if serviceId matches an org-level DentalProcedureMaster record
  let orgDoc = null;
  if (serviceId && serviceId !== 'by-name') {
    orgDoc = await DentalProcedureMaster.findOne({ _id: serviceId, organizationId });
  }

  let resolvedName = orgDoc?.name || serviceName;
  if (!resolvedName && serviceId && serviceId !== 'by-name') {
    const globalDoc = await GlobalServiceCatalog.findById(serviceId).select('name').lean();
    if (globalDoc?.name) resolvedName = globalDoc.name;
  }

  if (orgDoc?.isConsultationFee || orgDoc?.isSystemProtected || isConsultationFeeName(resolvedName)) {
    return {
      deleted: false,
      protected: true,
      message: 'Consultation Fee is a default service and cannot be deleted.',
    };
  }

  if (!resolvedName || !String(resolvedName).trim()) {
    return { deleted: false, protected: false };
  }

  const trimmedName = String(resolvedName).trim();
  const nameRegex = new RegExp(`^${escapeRegex(trimmedName)}$`, 'i');

  const existingRecords = await DentalProcedureMaster.find({ organizationId, name: nameRegex });
  if (existingRecords.length > 0) {
    await DentalProcedureMaster.updateMany(
      { organizationId, name: nameRegex },
      { $set: { isActive: false } }
    );
    return { deleted: true, protected: false };
  }

  // No org record existed yet (pure global service) -> create org tombstone record so it stays hidden for this clinic only
  await DentalProcedureMaster.findOneAndUpdate(
    { organizationId, doctorId: null, name: nameRegex },
    {
      organizationId,
      doctorId: null,
      name: trimmedName,
      defaultCost: 0,
      isActive: false,
    },
    { upsert: true, new: true }
  );

  return { deleted: true, protected: false };
};
