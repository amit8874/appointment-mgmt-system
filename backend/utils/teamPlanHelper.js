import Subscription from '../models/Subscription.js';
import Organization from '../models/Organization.js';
import Doctor from '../models/Doctor.js';
import Receptionist from '../models/Receptionist.js';
import User from '../models/User.js';

const TEAM_TIER_CONFIG = {
  free: { planKey: 'free', planLabel: 'Free Trial', doctorLimit: 1, receptionistLimit: 1 },
  basic: { planKey: 'basic', planLabel: 'Basic Plan', doctorLimit: 1, receptionistLimit: 1 },
  pro: { planKey: 'pro', planLabel: 'Standard Plan', doctorLimit: 3, receptionistLimit: 3 },
  standard: { planKey: 'pro', planLabel: 'Standard Plan', doctorLimit: 3, receptionistLimit: 3 },
  enterprise: { planKey: 'enterprise', planLabel: 'Premium Plan', doctorLimit: -1, receptionistLimit: -1 },
  premium: { planKey: 'enterprise', planLabel: 'Premium Plan', doctorLimit: -1, receptionistLimit: -1 },
};

export const normalizePersonName = (val) =>
  String(val || '')
    .replace(/^(dr\.?\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export const normalizePhone10 = (val) => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

/**
 * Determine whether a Doctor profile belongs to the clinic Owner (Admin),
 * so the owner's own doctor profile is not counted against paid staff slots.
 */
export const isDoctorSameAsOwner = (doctor, owner) => {
  if (!doctor || !owner) return false;

  const ownerName = normalizePersonName(owner.name);
  const docName = normalizePersonName(doctor.name);
  if (ownerName && docName && ownerName === docName) return true;

  const ownerEmail = String(owner.email || '').trim().toLowerCase();
  const docEmail = String(doctor.email || '').trim().toLowerCase();
  if (ownerEmail && docEmail && ownerEmail === docEmail) return true;

  const ownerPhone = normalizePhone10(owner.mobile || owner.phone);
  const docPhone = normalizePhone10(doctor.phone);
  if (ownerPhone.length >= 10 && docPhone.length >= 10 && ownerPhone === docPhone) return true;

  return false;
};

/**
 * Resolve organization subscription eligibility and role-specific staff quotas.
 * Owner/Admin is never counted as staff. Doctors and Receptionists have separate limits:
 * Free Trial / Basic = 1 Doctor + 1 Receptionist, Standard = 3 Doctors + 3 Receptionists, Premium = Unlimited.
 * An upgrade prompt for adding staff only triggers once all slots (or the requested role's slot) are filled.
 */
export const getTeamPlanAllowance = async (organizationId, existingData = null) => {
  if (!organizationId) {
    return {
      hasPlan: false,
      planKey: 'none',
      planLabel: 'No Active Plan',
      status: 'none',
      limit: 0,
      doctorLimit: 0,
      receptionistLimit: 0,
      used: 0,
      doctorsCount: 0,
      totalDoctorsCount: 0,
      receptionistsCount: 0,
      remaining: 0,
      remainingDoctors: 0,
      remainingReceptionists: 0,
      canAddDoctor: false,
      canAddReceptionist: false,
      canAddMember: false,
      reason: 'NO_PLAN',
      upgradeMessage:
        'Your clinic does not have an active plan. Please upgrade to Basic (1 Doctor + 1 Receptionist), Standard (3 Doctors + 3 Receptionists), or Premium (Unlimited) to add team members.',
      doctorUpgradeMessage:
        'Your clinic does not have an active plan. Please upgrade to add doctors.',
      receptionistUpgradeMessage:
        'Your clinic does not have an active plan. Please upgrade to add receptionists.',
    };
  }

  const org = existingData?.org
    ? existingData.org
    : await Organization.findById(organizationId)
        .select('planType status subscriptionId ownerId trialEndDate phone')
        .lean();

  const [subscription, doctorsList, receptionistsCount, ownerDoc] = await Promise.all([
    existingData?.subscription !== undefined
      ? Promise.resolve(existingData.subscription)
      : Subscription.findOne({ organizationId }).lean(),
    Array.isArray(existingData?.doctorsList)
      ? Promise.resolve(existingData.doctorsList)
      : Doctor.find({ organizationId }).select('name email phone').lean().catch(() => []),
    typeof existingData?.receptionistsCount === 'number'
      ? Promise.resolve(existingData.receptionistsCount)
      : Receptionist.countDocuments({ organizationId }).catch(() => 0),
    existingData?.ownerDoc !== undefined
      ? Promise.resolve(existingData.ownerDoc)
      : org?.ownerId
      ? User.findById(org.ownerId).select('name email mobile').lean().catch(() => null)
      : Promise.resolve(null),
  ]);

  const totalDoctorsCount = Array.isArray(doctorsList) ? doctorsList.length : 0;
  const staffDoctorsCount = Array.isArray(doctorsList)
    ? doctorsList.filter((doc) => !isDoctorSameAsOwner(doc, ownerDoc)).length
    : Number(existingData?.doctorsCount || 0);
  const recCount = Number(receptionistsCount || 0);
  const used = staffDoctorsCount + recCount;

  const rawPlan = String(subscription?.plan || 'free').toLowerCase().trim();
  const subStatus = String(subscription?.status || '').toLowerCase().trim();

  const isExpiredPaid =
    Boolean(subscription?.endDate) &&
    subStatus === 'active' &&
    !subscription?.isManualOverride &&
    new Date(subscription.endDate) < new Date();

  const trialEnd = subscription?.trialEndDate || org?.trialEndDate;
  const isExpiredTrial =
    (rawPlan === 'free' || subStatus === 'trial') &&
    subStatus !== 'active' &&
    !subscription?.isManualOverride &&
    Boolean(trialEnd) &&
    new Date(trialEnd) < new Date();

  const isInactiveStatus =
    !subscription ||
    ['expired', 'cancelled', 'past_due', 'inactive'].includes(subStatus) ||
    org?.status === 'inactive' ||
    org?.status === 'suspended' ||
    isExpiredPaid ||
    isExpiredTrial;

  const tier = TEAM_TIER_CONFIG[rawPlan];
  const hasPlan = Boolean(!isInactiveStatus && tier);

  let doctorLimit = 0;
  let receptionistLimit = 0;
  let planKey = rawPlan || 'none';
  let planLabel = subscription?.planName || (rawPlan === 'free' ? 'Free Trial' : 'No Active Plan');

  if (hasPlan) {
    planKey = tier.planKey;
    planLabel = subscription?.planName || tier.planLabel;
    doctorLimit = tier.doctorLimit;
    receptionistLimit = tier.receptionistLimit;

    if (subscription?.isManualOverride) {
      if (typeof subscription?.limits?.doctors === 'number') {
        doctorLimit = subscription.limits.doctors;
      }
      if (typeof subscription?.limits?.receptionists === 'number') {
        receptionistLimit = subscription.limits.receptionists;
      }
    }
  }

  const canAddDoctor = hasPlan && (doctorLimit === -1 || staffDoctorsCount < doctorLimit);
  const canAddReceptionist =
    hasPlan && (receptionistLimit === -1 || recCount < receptionistLimit);
  const canAddMember = canAddDoctor || canAddReceptionist;

  const remainingDoctors = !hasPlan
    ? 0
    : doctorLimit === -1
    ? null
    : Math.max(0, doctorLimit - staffDoctorsCount);
  const remainingReceptionists = !hasPlan
    ? 0
    : receptionistLimit === -1
    ? null
    : Math.max(0, receptionistLimit - recCount);

  const limit = !hasPlan
    ? 0
    : doctorLimit === -1 || receptionistLimit === -1
    ? -1
    : doctorLimit + receptionistLimit;
  const remaining = !hasPlan ? 0 : limit === -1 ? null : Math.max(0, limit - used);
  const reason = !hasPlan ? 'NO_PLAN' : !canAddMember ? 'LIMIT_REACHED' : null;

  let upgradeMessage = '';
  let doctorUpgradeMessage = '';
  let receptionistUpgradeMessage = '';

  if (!hasPlan) {
    upgradeMessage =
      'Please upgrade to an active plan (Basic: 1 Doctor + 1 Receptionist, Standard: 3 Doctors + 3 Receptionists, or Premium: Unlimited) to add team members.';
    doctorUpgradeMessage = upgradeMessage;
    receptionistUpgradeMessage = upgradeMessage;
  } else {
    if (!canAddDoctor) {
      doctorUpgradeMessage = `You have reached the Doctor limit (${staffDoctorsCount}/${doctorLimit}) for your ${planLabel}.${
        canAddReceptionist
          ? ' You can still add a Receptionist, or upgrade your plan to add more doctors.'
          : ' Please upgrade your plan to add more doctors.'
      }`;
    }
    if (!canAddReceptionist) {
      receptionistUpgradeMessage = `You have reached the Receptionist limit (${recCount}/${receptionistLimit}) for your ${planLabel}.${
        canAddDoctor
          ? ' You can still add a Doctor, or upgrade your plan to add more receptionists.'
          : ' Please upgrade your plan to add more receptionists.'
      }`;
    }
    if (!canAddMember) {
      upgradeMessage = `You have reached the team limit (${staffDoctorsCount}/${doctorLimit} Doctor, ${recCount}/${receptionistLimit} Receptionist) for your ${planLabel}. Please upgrade your plan to add more team members.`;
    }
  }

  return {
    hasPlan,
    planKey,
    planLabel,
    status: subStatus || 'none',
    limit,
    doctorLimit,
    receptionistLimit,
    used,
    doctorsCount: staffDoctorsCount,
    totalDoctorsCount,
    receptionistsCount: recCount,
    remaining,
    remainingDoctors,
    remainingReceptionists,
    canAddDoctor,
    canAddReceptionist,
    canAddMember,
    reason,
    upgradeMessage,
    doctorUpgradeMessage,
    receptionistUpgradeMessage,
  };
};
