import mongoose from 'mongoose';
import Organization from '../models/Organization.js';
import Doctor from '../models/Doctor.js';
import Receptionist from '../models/Receptionist.js';

export const DEFAULT_TEAM_PERMISSIONS = {
  patients: { view: true, create: true, edit: true, delete: false },
  notes: { view: true, create: true, edit: true, delete: false },
  billing: { view: true, create: true, edit: true, delete: false },
  calendar: { view: true, create: true, edit: true, delete: false },
  followup: { view: true, create: true, edit: true, delete: false },
  doctors: { view: true, create: true, edit: true, delete: false },
  expenses: { view: false, create: false, edit: false, delete: false },
  analytics: { view: false },
  getStarted: { view: false },
  labWork: { view: false, create: false, edit: false, delete: false },
  trash: { view: false, restore: false, delete: false },
  workspace: { view: false, edit: false },
};

export const FULL_ADMIN_PERMISSIONS = {
  patients: { view: true, create: true, edit: true, delete: true },
  notes: { view: true, create: true, edit: true, delete: true },
  billing: { view: true, create: true, edit: true, delete: true },
  calendar: { view: true, create: true, edit: true, delete: true },
  followup: { view: true, create: true, edit: true, delete: true },
  doctors: { view: true, create: true, edit: true, delete: true },
  expenses: { view: true, create: true, edit: true, delete: true },
  analytics: { view: true },
  getStarted: { view: true },
  labWork: { view: true, create: true, edit: true, delete: true },
  trash: { view: true, restore: true, delete: true },
  workspace: { view: true, edit: true },
};

export const NO_STAFF_PERMISSIONS = {
  patients: { view: false, create: false, edit: false, delete: false },
  notes: { view: false, create: false, edit: false, delete: false },
  billing: { view: false, create: false, edit: false, delete: false },
  calendar: { view: false, create: false, edit: false, delete: false },
  followup: { view: false, create: false, edit: false, delete: false },
  doctors: { view: false, create: false, edit: false, delete: false },
  expenses: { view: false, create: false, edit: false, delete: false },
  analytics: { view: false },
  getStarted: { view: false },
  labWork: { view: false, create: false, edit: false, delete: false },
  trash: { view: false, restore: false, delete: false },
  workspace: { view: false, edit: false },
};

const STAFF_MEMBER_ROLES = new Set(['doctor', 'receptionist']);

const normalizeMobileLast10 = (val) => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

/**
 * Deep merge team permission layers against DEFAULT_TEAM_PERMISSIONS.
 */
export const mergeTeamPermissions = (...layers) => {
  const result = {};
  for (const [modKey, defaultActions] of Object.entries(DEFAULT_TEAM_PERMISSIONS)) {
    result[modKey] = { ...defaultActions };
  }
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    for (const [modKey, defaultActions] of Object.entries(DEFAULT_TEAM_PERMISSIONS)) {
      const incomingMod = layer[modKey];
      if (!incomingMod || typeof incomingMod !== 'object') continue;
      for (const actionKey of Object.keys(defaultActions)) {
        if (typeof incomingMod[actionKey] === 'boolean') {
          result[modKey][actionKey] = incomingMod[actionKey];
        }
      }
    }
  }
  return result;
};

/**
 * Resolve effective permissions + service access for an authenticated user in an org.
 */
export const resolveMemberAndPermissions = async (user, organizationId = null) => {
  const role = String(user?.role || '').toLowerCase().trim();
  if (['superadmin', 'orgadmin', 'admin'].includes(role)) {
    return {
      permissions: mergeTeamPermissions(FULL_ADMIN_PERMISSIONS),
      serviceAccess: { mode: 'all', services: [] },
      memberRecord: null,
      memberType: 'owner',
    };
  }

  if (!STAFF_MEMBER_ROLES.has(role)) {
    return {
      permissions: JSON.parse(JSON.stringify(NO_STAFF_PERMISSIONS)),
      serviceAccess: { mode: 'none', services: [] },
      memberRecord: null,
      memberType: role || 'guest',
    };
  }

  const orgId =
    organizationId ||
    user?.organizationId?._id ||
    user?.organizationId ||
    null;

  if (!orgId) {
    return {
      permissions: JSON.parse(JSON.stringify(NO_STAFF_PERMISSIONS)),
      serviceAccess: { mode: 'none', services: [] },
      memberRecord: null,
      memberType: role,
    };
  }

  const org = await Organization.findById(orgId).select('teamSettings ownerId').lean().catch(() => null);
  const orgDefaultPerms = org?.teamSettings?.defaultPermissions || null;
  const orgServiceMode = org?.teamSettings?.serviceAccessMode === 'specific' ? 'specific' : 'all';
  const orgAllowedServices = Array.isArray(org?.teamSettings?.allowedServices)
    ? org.teamSettings.allowedServices
    : [];

  let memberRecord = null;
  let memberType = role === 'doctor' ? 'doctor' : 'receptionist';

  const matchOr = [];
  if (user?._id) matchOr.push({ userId: user._id });
  if (user?.email) matchOr.push({ email: String(user.email).trim().toLowerCase() });
  const userLast10 = normalizeMobileLast10(user?.mobile || user?.phone);
  if (userLast10.length === 10) {
    matchOr.push({ phone: { $regex: `${userLast10}$` } });
  }

  if (matchOr.length > 0 && mongoose.Types.ObjectId.isValid(String(orgId))) {
    if (role === 'doctor') {
      memberRecord = await Doctor.findOne({ organizationId: orgId, $or: matchOr }).lean().catch(() => null);
    } else if (role === 'receptionist') {
      memberRecord = await Receptionist.findOne({ organizationId: orgId, $or: matchOr }).lean().catch(() => null);
    }
    if (!memberRecord) {
      memberRecord =
        (await Receptionist.findOne({ organizationId: orgId, $or: matchOr }).lean().catch(() => null)) ||
        (await Doctor.findOne({ organizationId: orgId, $or: matchOr }).lean().catch(() => null));
    }
  }

  const memberOverridePerms = memberRecord?.permissions || null;
  const permissions = mergeTeamPermissions(orgDefaultPerms, memberOverridePerms);

  let serviceMode = orgServiceMode;
  let allowedServices = orgAllowedServices;

  if (memberRecord?.serviceAccessMode && memberRecord.serviceAccessMode !== 'inherit') {
    serviceMode = memberRecord.serviceAccessMode === 'specific' ? 'specific' : 'all';
    allowedServices = Array.isArray(memberRecord.allowedServices) ? memberRecord.allowedServices : [];
  }

  return {
    permissions,
    serviceAccess: {
      mode: serviceMode,
      services: serviceMode === 'specific' ? allowedServices : [],
    },
    memberRecord,
    memberType,
  };
};

/**
 * Express middleware enforcing granular team permissions for non-admin staff roles.
 */
export const requireTeamPermission = (moduleKey, action = 'view') => {
  return async (req, res, next) => {
    try {
      const role = String(req.user?.role || '').toLowerCase().trim();
      if (['superadmin', 'orgadmin', 'admin'].includes(role)) {
        return next();
      }
      if (!STAFF_MEMBER_ROLES.has(role)) {
        return res.status(403).json({
          message: 'Access denied: clinic staff privileges required.',
          code: 'STAFF_ROLE_REQUIRED',
          module: moduleKey,
          action,
        });
      }
      if (!req.effectivePermissions) {
        const resolved = await resolveMemberAndPermissions(req.user, req.tenantId);
        req.effectivePermissions = resolved.permissions;
        req.teamServiceAccess = resolved.serviceAccess;
      }

      const allowed = Boolean(req.effectivePermissions?.[moduleKey]?.[action]);
      if (!allowed) {
        return res.status(403).json({
          message: `Access denied: you do not have permission to ${action} ${moduleKey}. Please ask your clinic admin to grant access.`,
          code: 'PERMISSION_DENIED',
          module: moduleKey,
          action,
        });
      }

      return next();
    } catch (error) {
      console.error('[Permission Middleware] Error checking permission:', error);
      return res.status(500).json({ message: 'Failed to verify permissions' });
    }
  };
};
