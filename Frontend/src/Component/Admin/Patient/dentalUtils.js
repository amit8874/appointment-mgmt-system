// ============================================================================
// DENTAL UTILITIES & CONFIGURATIONS (32 Permanent Teeth Mapping System)
// ============================================================================

// The 32 permanent teeth defined with FDI, Universal, and Palmer notations.
// FDI: Two-digit notation (e.g. 11-18 for Upper Right quadrant)
// Universal: US standard (1-32 clockwise starting from upper right wisdom tooth)
// Palmer: Quadrant symbol + number 1-8 from midline
export const TEETH_DEFS = [
  // ================= UPPER RIGHT QUADRANT (FDI 18 - 11) =================
  { id: '18', fdi: '18', universal: '1', palmer: 'UR8', name: 'Maxillary Right Third Molar (Wisdom)', shortName: 'UR 3rd Molar', quadrant: 'UR', type: 'molar', arch: 'Upper' },
  { id: '17', fdi: '17', universal: '2', palmer: 'UR7', name: 'Maxillary Right Second Molar', shortName: 'UR 2nd Molar', quadrant: 'UR', type: 'molar', arch: 'Upper' },
  { id: '16', fdi: '16', universal: '3', palmer: 'UR6', name: 'Maxillary Right First Molar', shortName: 'UR 1st Molar', quadrant: 'UR', type: 'molar', arch: 'Upper' },
  { id: '15', fdi: '15', universal: '4', palmer: 'UR5', name: 'Maxillary Right Second Premolar', shortName: 'UR 2nd Premolar', quadrant: 'UR', type: 'premolar', arch: 'Upper' },
  { id: '14', fdi: '14', universal: '5', palmer: 'UR4', name: 'Maxillary Right First Premolar', shortName: 'UR 1st Premolar', quadrant: 'UR', type: 'premolar', arch: 'Upper' },
  { id: '13', fdi: '13', universal: '6', palmer: 'UR3', name: 'Maxillary Right Canine', shortName: 'UR Canine', quadrant: 'UR', type: 'canine', arch: 'Upper' },
  { id: '12', fdi: '12', universal: '7', palmer: 'UR2', name: 'Maxillary Right Lateral Incisor', shortName: 'UR Lateral Incisor', quadrant: 'UR', type: 'incisor', arch: 'Upper' },
  { id: '11', fdi: '11', universal: '8', palmer: 'UR1', name: 'Maxillary Right Central Incisor', shortName: 'UR Central Incisor', quadrant: 'UR', type: 'incisor', arch: 'Upper' },

  // ================= UPPER LEFT QUADRANT (FDI 21 - 28) =================
  { id: '21', fdi: '21', universal: '9', palmer: 'UL1', name: 'Maxillary Left Central Incisor', shortName: 'UL Central Incisor', quadrant: 'UL', type: 'incisor', arch: 'Upper' },
  { id: '22', fdi: '22', universal: '10', palmer: 'UL2', name: 'Maxillary Left Lateral Incisor', shortName: 'UL Lateral Incisor', quadrant: 'UL', type: 'incisor', arch: 'Upper' },
  { id: '23', fdi: '23', universal: '11', palmer: 'UL3', name: 'Maxillary Left Canine', shortName: 'UL Canine', quadrant: 'UL', type: 'canine', arch: 'Upper' },
  { id: '24', fdi: '24', universal: '12', palmer: 'UL4', name: 'Maxillary Left First Premolar', shortName: 'UL 1st Premolar', quadrant: 'UL', type: 'premolar', arch: 'Upper' },
  { id: '25', fdi: '25', universal: '13', palmer: 'UL5', name: 'Maxillary Left Second Premolar', shortName: 'UL 2nd Premolar', quadrant: 'UL', type: 'premolar', arch: 'Upper' },
  { id: '26', fdi: '26', universal: '14', palmer: 'UL6', name: 'Maxillary Left First Molar', shortName: 'UL 1st Molar', quadrant: 'UL', type: 'molar', arch: 'Upper' },
  { id: '27', fdi: '27', universal: '15', palmer: 'UL7', name: 'Maxillary Left Second Molar', shortName: 'UL 2nd Molar', quadrant: 'UL', type: 'molar', arch: 'Upper' },
  { id: '28', fdi: '28', universal: '16', palmer: 'UL8', name: 'Maxillary Left Third Molar (Wisdom)', shortName: 'UL 3rd Molar', quadrant: 'UL', type: 'molar', arch: 'Upper' },

  // ================= LOWER LEFT QUADRANT (FDI 31 - 38) =================
  { id: '31', fdi: '31', universal: '24', palmer: 'LL1', name: 'Mandibular Left Central Incisor', shortName: 'LL Central Incisor', quadrant: 'LL', type: 'incisor', arch: 'Lower' },
  { id: '32', fdi: '32', universal: '23', palmer: 'LL2', name: 'Mandibular Left Lateral Incisor', shortName: 'LL Lateral Incisor', quadrant: 'LL', type: 'incisor', arch: 'Lower' },
  { id: '33', fdi: '33', universal: '22', palmer: 'LL3', name: 'Mandibular Left Canine', shortName: 'LL Canine', quadrant: 'LL', type: 'canine', arch: 'Lower' },
  { id: '34', fdi: '34', universal: '21', palmer: 'LL4', name: 'Mandibular Left First Premolar', shortName: 'LL 1st Premolar', quadrant: 'LL', type: 'premolar', arch: 'Lower' },
  { id: '35', fdi: '35', universal: '20', palmer: 'LL5', name: 'Mandibular Left Second Premolar', shortName: 'LL 2nd Premolar', quadrant: 'LL', type: 'premolar', arch: 'Lower' },
  { id: '36', fdi: '36', universal: '19', palmer: 'LL6', name: 'Mandibular Left First Molar', shortName: 'LL 1st Molar', quadrant: 'LL', type: 'molar', arch: 'Lower' },
  { id: '37', fdi: '37', universal: '18', palmer: 'LL7', name: 'Mandibular Left Second Molar', shortName: 'LL 2nd Molar', quadrant: 'LL', type: 'molar', arch: 'Lower' },
  { id: '38', fdi: '38', universal: '17', palmer: 'LL8', name: 'Mandibular Left Third Molar (Wisdom)', shortName: 'LL 3rd Molar', quadrant: 'LL', type: 'molar', arch: 'Lower' },

  // ================= LOWER RIGHT QUADRANT (FDI 48 - 41) =================
  { id: '48', fdi: '48', universal: '32', palmer: 'LR8', name: 'Mandibular Right Third Molar (Wisdom)', shortName: 'LR 3rd Molar', quadrant: 'LR', type: 'molar', arch: 'Lower' },
  { id: '47', fdi: '47', universal: '31', palmer: 'LR7', name: 'Mandibular Right Second Molar', shortName: 'LR 2nd Molar', quadrant: 'LR', type: 'molar', arch: 'Lower' },
  { id: '46', fdi: '46', universal: '30', palmer: 'LR6', name: 'Mandibular Right First Molar', shortName: 'LR 1st Molar', quadrant: 'LR', type: 'molar', arch: 'Lower' },
  { id: '45', fdi: '45', universal: '29', palmer: 'LR5', name: 'Mandibular Right Second Premolar', shortName: 'LR 2nd Premolar', quadrant: 'LR', type: 'premolar', arch: 'Lower' },
  { id: '44', fdi: '44', universal: '28', palmer: 'LR4', name: 'Mandibular Right First Premolar', shortName: 'LR 1st Premolar', quadrant: 'LR', type: 'premolar', arch: 'Lower' },
  { id: '43', fdi: '43', universal: '27', palmer: 'LR3', name: 'Mandibular Right Canine', shortName: 'LR Canine', quadrant: 'LR', type: 'canine', arch: 'Lower' },
  { id: '42', fdi: '42', universal: '26', palmer: 'LR2', name: 'Mandibular Right Lateral Incisor', shortName: 'LR Lateral Incisor', quadrant: 'LR', type: 'incisor', arch: 'Lower' },
  { id: '41', fdi: '41', universal: '25', palmer: 'LR1', name: 'Mandibular Right Central Incisor', shortName: 'LR Central Incisor', quadrant: 'LR', type: 'incisor', arch: 'Lower' },

  // ================= PRIMARY TEETH (Children) =================
  // Upper Right Primary (FDI 55 - 51)
  { id: '55', fdi: '55', universal: 'A', palmer: 'UR E', name: 'Primary Maxillary Right Second Molar', shortName: 'UR Prim 2nd Molar', quadrant: 'UR', type: 'molar', arch: 'Upper', primary: true },
  { id: '54', fdi: '54', universal: 'B', palmer: 'UR D', name: 'Primary Maxillary Right First Molar', shortName: 'UR Prim 1st Molar', quadrant: 'UR', type: 'molar', arch: 'Upper', primary: true },
  { id: '53', fdi: '53', universal: 'C', palmer: 'UR C', name: 'Primary Maxillary Right Canine', shortName: 'UR Prim Canine', quadrant: 'UR', type: 'canine', arch: 'Upper', primary: true },
  { id: '52', fdi: '52', universal: 'D', palmer: 'UR B', name: 'Primary Maxillary Right Lateral Incisor', shortName: 'UR Prim Lat Incisor', quadrant: 'UR', type: 'incisor', arch: 'Upper', primary: true },
  { id: '51', fdi: '51', universal: 'E', palmer: 'UR A', name: 'Primary Maxillary Right Central Incisor', shortName: 'UR Prim Cent Incisor', quadrant: 'UR', type: 'incisor', arch: 'Upper', primary: true },

  // Upper Left Primary (FDI 61 - 65)
  { id: '61', fdi: '61', universal: 'F', palmer: 'UL A', name: 'Primary Maxillary Left Central Incisor', shortName: 'UL Prim Cent Incisor', quadrant: 'UL', type: 'incisor', arch: 'Upper', primary: true },
  { id: '62', fdi: '62', universal: 'G', palmer: 'UL B', name: 'Primary Maxillary Left Lateral Incisor', shortName: 'UL Prim Lat Incisor', quadrant: 'UL', type: 'incisor', arch: 'Upper', primary: true },
  { id: '63', fdi: '63', universal: 'H', palmer: 'UL C', name: 'Primary Maxillary Left Canine', shortName: 'UL Prim Canine', quadrant: 'UL', type: 'canine', arch: 'Upper', primary: true },
  { id: '64', fdi: '64', universal: 'I', palmer: 'UL D', name: 'Primary Maxillary Left First Molar', shortName: 'UL Prim 1st Molar', quadrant: 'UL', type: 'molar', arch: 'Upper', primary: true },
  { id: '65', fdi: '65', universal: 'J', palmer: 'UL E', name: 'Primary Maxillary Left Second Molar', shortName: 'UL Prim 2nd Molar', quadrant: 'UL', type: 'molar', arch: 'Upper', primary: true },

  // Lower Left Primary (FDI 71 - 75)
  { id: '71', fdi: '71', universal: 'O', palmer: 'LL A', name: 'Primary Mandibular Left Central Incisor', shortName: 'LL Prim Cent Incisor', quadrant: 'LL', type: 'incisor', arch: 'Lower', primary: true },
  { id: '72', fdi: '72', universal: 'N', palmer: 'LL B', name: 'Primary Mandibular Left Lateral Incisor', shortName: 'LL Prim Lat Incisor', quadrant: 'LL', type: 'incisor', arch: 'Lower', primary: true },
  { id: '73', fdi: '73', universal: 'M', palmer: 'LL C', name: 'Primary Mandibular Left Canine', shortName: 'LL Prim Canine', quadrant: 'LL', type: 'canine', arch: 'Lower', primary: true },
  { id: '74', fdi: '74', universal: 'L', palmer: 'LL D', name: 'Primary Mandibular Left First Molar', shortName: 'LL Prim 1st Molar', quadrant: 'LL', type: 'molar', arch: 'Lower', primary: true },
  { id: '75', fdi: '75', universal: 'K', palmer: 'LL E', name: 'Primary Mandibular Left Second Molar', shortName: 'LL Prim 2nd Molar', quadrant: 'LL', type: 'molar', arch: 'Lower', primary: true },

  // Lower Right Primary (FDI 85 - 81)
  { id: '85', fdi: '85', universal: 'T', palmer: 'LR E', name: 'Primary Mandibular Right Second Molar', shortName: 'LR Prim 2nd Molar', quadrant: 'LR', type: 'molar', arch: 'Lower', primary: true },
  { id: '84', fdi: '84', universal: 'S', palmer: 'LR D', name: 'Primary Mandibular Right First Molar', shortName: 'LR Prim 1st Molar', quadrant: 'LR', type: 'molar', arch: 'Lower', primary: true },
  { id: '83', fdi: '83', universal: 'R', palmer: 'LR C', name: 'Primary Mandibular Right Canine', shortName: 'LR Prim Canine', quadrant: 'LR', type: 'canine', arch: 'Lower', primary: true },
  { id: '82', fdi: '82', universal: 'Q', palmer: 'LR B', name: 'Primary Mandibular Right Lateral Incisor', shortName: 'LR Prim Lat Incisor', quadrant: 'LR', type: 'incisor', arch: 'Lower', primary: true },
  { id: '81', fdi: '81', universal: 'P', palmer: 'LR A', name: 'Primary Mandibular Right Central Incisor', shortName: 'LR Prim Cent Incisor', quadrant: 'LR', type: 'incisor', arch: 'Lower', primary: true }
];

// Helper to look up a tooth object by its stored FDI ID
export const getToothById = (toothId) => {
  if (!toothId) return null;
  const idStr = String(toothId);
  // Match by FDI or Universal code just in case
  return TEETH_DEFS.find(t => t.id === idStr || t.fdi === idStr || t.universal === idStr);
};

// Formats the tooth label dynamically depending on selected system: 'FDI', 'Universal', or 'Palmer'
export const getToothLabel = (toothId, system = 'FDI') => {
  const tooth = getToothById(toothId);
  if (!tooth) return String(toothId);

  switch (system.toUpperCase()) {
    case 'UNIVERSAL':
      return `#${tooth.universal}`;
    case 'PALMER':
      return tooth.palmer;
    case 'FDI':
    default:
      return tooth.fdi;
  }
};

// Formats a rich display name, e.g. "Tooth #18 [FDI]" or "Tooth #1 [Universal]"
export const getToothDisplayName = (toothId, system = 'FDI') => {
  const tooth = getToothById(toothId);
  if (!tooth) return `Tooth ${toothId}`;

  const label = getToothLabel(toothId, system);
  return `${tooth.name} (${label})`;
};

// Layout mappings to ensure exact render orientation (Upper and Lower arches)
export const getUpperArchTeeth = (chartType = 'adult') => {
  const isPrimary = chartType === 'child';
  const teeth = TEETH_DEFS.filter(t => !!t.primary === isPrimary);
  const rightQuadrant = teeth.filter(t => t.quadrant === 'UR');
  const leftQuadrant = teeth.filter(t => t.quadrant === 'UL');
  return [...rightQuadrant, ...leftQuadrant];
};

export const getLowerArchTeeth = (chartType = 'adult') => {
  const isPrimary = chartType === 'child';
  const teeth = TEETH_DEFS.filter(t => !!t.primary === isPrimary);
  const rightQuadrant = teeth.filter(t => t.quadrant === 'LR');
  const leftQuadrant = teeth.filter(t => t.quadrant === 'LL');
  return [...rightQuadrant, ...leftQuadrant];
};
export const CONSULTATION_FEE_DEFAULT_COLOR = '#68B45D'; // Light Green

export const DEFAULT_SERVICE_COLOR_PALETTE = [
  '#2F9CE8', '#EC5628', '#7547E5', '#0DA98C', '#D64589', '#E89D32',
  '#3452A6', '#ED534E', '#118B9C', '#AA2BB7', '#9FB033', '#875CC0',
  '#0676E8', '#D92E00', '#078E7B', '#CB5B7D', '#E87609', '#5B12CA',
  '#10448A', '#A72C33', '#076E5F', '#BE2B66', '#D7B04C', '#7F1597',
  '#2187D1', '#B32F0D', '#0C5F72', '#8D1552', '#96933E', '#6B82C0',
  '#57B8EB', '#EC8668', '#13BFA3', '#BA76C8', '#EFB24A', '#528A30',
];

const isConsultationServiceName = (name) => {
  const norm = String(name || '').trim().toLowerCase();
  return norm === 'consultation fee' || norm === 'consultant fee';
};

const hashServiceKey = (name) => {
  const norm = String(name || '').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < norm.length; i += 1) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

/**
 * Deterministic fallback color for any service name (never empty).
 */
export const getDeterministicServiceColor = (name) => {
  if (isConsultationServiceName(name)) return CONSULTATION_FEE_DEFAULT_COLOR;
  const norm = String(name || '').trim().toLowerCase();
  if (!norm) return DEFAULT_SERVICE_COLOR_PALETTE[0];
  return DEFAULT_SERVICE_COLOR_PALETTE[hashServiceKey(norm) % DEFAULT_SERVICE_COLOR_PALETTE.length];
};

/**
 * Picks a distinct color not yet present in `usedColorsUpper`, starting from name hash.
 */
export const pickDistinctServiceColor = (name, usedColorsUpper = new Set()) => {
  if (isConsultationServiceName(name)) {
    usedColorsUpper.add(CONSULTATION_FEE_DEFAULT_COLOR.toUpperCase());
    return CONSULTATION_FEE_DEFAULT_COLOR;
  }
  const len = DEFAULT_SERVICE_COLOR_PALETTE.length;
  const startIdx = hashServiceKey(name) % len;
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
 * Picks an unused color for a brand-new clinic service based on the current services list.
 */
export const pickNextUnusedServiceColor = (existingServices = [], candidateName = '') => {
  const used = new Set(
    (Array.isArray(existingServices) ? existingServices : [])
      .map((s) => String(s?.color || '').trim().toUpperCase())
      .filter(Boolean)
  );
  if (candidateName && String(candidateName).trim()) {
    return pickDistinctServiceColor(candidateName, used);
  }
  const unused = DEFAULT_SERVICE_COLOR_PALETTE.find((hex) => !used.has(hex.toUpperCase()));
  if (unused) return unused;
  return DEFAULT_SERVICE_COLOR_PALETTE[(existingServices?.length || 0) % DEFAULT_SERVICE_COLOR_PALETTE.length];
};

// Key dental clinical procedures for quick dropdown selection
export const RCT_SUB_OPTIONS = [
  { name: 'Full RCT', fullName: 'Root Canal Treatment (RCT) - Full RCT', defaultCost: 5000, color: '#2F9CE8' },
  { name: 'BMP - With Medication', fullName: 'Root Canal Treatment (RCT) - BMP - With Medication', defaultCost: 5000, color: '#0DA98C' },
  { name: 'BMP - With Ca. draning', fullName: 'Root Canal Treatment (RCT) - BMP - With Ca. draning', defaultCost: 5000, color: '#E89D32' },
  { name: 'Obturation', fullName: 'Root Canal Treatment (RCT) - Obturation', defaultCost: 5000, color: '#7547E5' },
  { name: 'Post-Obturation', fullName: 'Root Canal Treatment (RCT) - Post-Obturation', defaultCost: 5000, color: '#D64589' }
];

export const STANDARD_DENTAL_PROCEDURES = [
  { name: 'Root Canal Treatment (RCT)', defaultCost: 5000, category: 'Endodontics', color: '#7547E5' },
  { name: 'RCT - Full RCT', defaultCost: 5000, category: 'Endodontics', color: '#2F9CE8' },
  { name: 'RCT - BMP - With Medication', defaultCost: 5000, category: 'Endodontics', color: '#0DA98C' },
  { name: 'RCT - BMP - With Ca. draning', defaultCost: 5000, category: 'Endodontics', color: '#E89D32' },
  { name: 'RCT - Obturation', defaultCost: 5000, category: 'Endodontics', color: '#3452A6' },
  { name: 'RCT - Post-Obturation', defaultCost: 5000, category: 'Endodontics', color: '#D64589' },
  { name: 'Composite Dental Filling', defaultCost: 1500, category: 'Restorative', color: '#EC5628' },
  { name: 'Tooth Extraction (Simple)', defaultCost: 1200, category: 'Surgery', color: '#ED534E' },
  { name: 'Surgical Tooth Extraction', defaultCost: 3500, category: 'Surgery', color: '#B32F0D' },
  { name: 'Dental Scaling & Polishing', defaultCost: 2000, category: 'Preventive', color: '#118B9C' },
  { name: 'Ceramic Crown Placement', defaultCost: 8000, category: 'Prosthodontics', color: '#AA2BB7' },
  { name: 'Zirconia Crown Placement', defaultCost: 12000, category: 'Prosthodontics', color: '#0676E8' },
  { name: 'Orthodontic Braces Treatment', defaultCost: 45000, category: 'Orthodontics', color: '#E87609' },
  { name: 'Dental Implant Surgery', defaultCost: 35000, category: 'Implantology', color: '#5B12CA' },
  { name: 'Fluoride Treatment', defaultCost: 800, category: 'Preventive', color: '#9FB033' },
  { name: 'Dental Veneer (Porcelain)', defaultCost: 15000, category: 'Cosmetic', color: '#CB5B7D' },
  { name: 'Deep Periodontal Cleaning', defaultCost: 3000, category: 'Periodontics', color: '#078E7B' }
];

/**
 * Sanitizes numeric billing inputs so clearing with Backspace keeps ''
 * and typing digits after a zero (e.g. "05000") strips leading zeros.
 */
export const sanitizeNumericInput = (rawValue, { max } = {}) => {
  if (rawValue === '' || rawValue === null || rawValue === undefined) return '';
  const cleaned = String(rawValue).replace(/^0+(?=\d)/, '');
  const num = parseFloat(cleaned);
  if (!isNaN(num)) {
    if (num < 0) return '0';
    if (max !== undefined && num > max) return String(max);
  }
  return cleaned;
};

/**
 * Merges base presets with server-returned global + organization-specific services.
 * Organization overrides win over global defaults and base presets, and every service
 * is guaranteed a distinct non-empty color.
 */
export const mergeServiceSuggestions = (basePresets = [], serverServices = []) => {
  const map = new Map();
  (basePresets || []).forEach((item) => {
    const name = String(item?.name || item || '').trim();
    if (!name) return;
    map.set(name.toLowerCase(), {
      name,
      defaultCost: Number(item?.defaultCost) || 0,
      category: item?.category || 'General',
      color: item?.color || '',
      description: item?.description || '',
      isServerService: false,
      isDefaultColor: true,
    });
  });

  (serverServices || []).forEach((srv) => {
    const name = String(srv?.name || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    const existing = map.get(key);
    const serverCost = Number(srv?.defaultCost);
    const srvColor = srv?.color && String(srv.color).trim() ? String(srv.color).trim() : '';
    map.set(key, {
      _id: srv?._id,
      name,
      defaultCost: !isNaN(serverCost) && serverCost >= 0 ? serverCost : (existing?.defaultCost || 0),
      category: srv?.category || existing?.category || 'General',
      color: srvColor || existing?.color || '',
      description: srv?.description || existing?.description || '',
      isOrgCustomPrice: Boolean(srv?.isOrgCustomPrice),
      isOrgCustomized: Boolean(srv?.isOrgCustomized),
      isDefaultColor: srv?.isDefaultColor !== undefined ? Boolean(srv.isDefaultColor) : !Boolean(srvColor),
      isConsultationFee: Boolean(srv?.isConsultationFee || isConsultationServiceName(name)),
      isServerService: true,
    });
  });

  const merged = Array.from(map.values()).sort((a, b) => {
    if (a.isConsultationFee && !b.isConsultationFee) return -1;
    if (!a.isConsultationFee && b.isConsultationFee) return 1;
    if (a.isServerService && !b.isServerService) return -1;
    if (!a.isServerService && b.isServerService) return 1;
    return a.name.localeCompare(b.name);
  });

  const usedColorsUpper = new Set();
  merged.forEach((item) => {
    if (item.color && String(item.color).trim()) {
      usedColorsUpper.add(String(item.color).trim().toUpperCase());
    }
  });
  merged.forEach((item) => {
    if (!item.color || !String(item.color).trim()) {
      item.color = pickDistinctServiceColor(item.name, usedColorsUpper);
    }
  });

  return merged;
};
