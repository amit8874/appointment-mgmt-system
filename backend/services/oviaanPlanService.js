import Organization from '../models/Organization.js';
import Subscription from '../models/Subscription.js';
import { getIstDateYMD } from '../utils/dateUtils.js';

export const getISTDateYMD = getIstDateYMD;

export const OVIAAN_AI_PLANS = {
  trial: {
    key: 'trial',
    name: '14-Day AI Trial',
    badge: 'Trial Demo',
    capabilityTier: 'ai_basic',
    price: { monthly: 0, yearly: 0 },
    monthlyMinutes: 15,
    dailyCapMinutes: 5,
  },
  ai_basic: {
    key: 'ai_basic',
    name: 'Oviaan AI Basic',
    badge: 'AI Basic',
    capabilityTier: 'ai_basic',
    price: { monthly: 199, yearly: 1999 },
    monthlyMinutes: 45,
    dailyCapMinutes: 5,
  },
  ai_standard: {
    key: 'ai_standard',
    name: 'Oviaan AI Standard',
    badge: 'AI Standard',
    capabilityTier: 'ai_standard',
    price: { monthly: 499, yearly: 4999 },
    monthlyMinutes: 150,
    dailyCapMinutes: 12,
  },
  ai_premium: {
    key: 'ai_premium',
    name: 'Oviaan AI Premium',
    badge: 'AI Premium',
    capabilityTier: 'ai_premium',
    price: { monthly: 999, yearly: 9999 },
    monthlyMinutes: 450,
    dailyCapMinutes: 30,
  },
};

export const OVIAAN_AI_TOPUPS = {
  topup_100: {
    key: 'topup_100',
    label: '+100 Voice Mins',
    minutes: 100,
    price: 299,
  },
  topup_300: {
    key: 'topup_300',
    label: '+300 Voice Mins',
    minutes: 300,
    price: 799,
  },
  topup_600: {
    key: 'topup_600',
    label: '+600 Voice Mins',
    minutes: 600,
    price: 1499,
  },
};

const BASIC_TOOLS = new Set([
  'search_patients',
  'select_active_patient',
  'search_doctors',
  'get_available_slots',
  'prepare_patient_registration',
  'confirm_patient_registration',
  'cancel_pending_draft',
  'navigate_app',
  'end_voice_session',
]);

const STANDARD_TOOLS = new Set([
  ...BASIC_TOOLS,
  'get_today_appointments',
  'get_appointments_calendar',
  'get_patient_billing_summary',
  'prepare_bill',
  'confirm_create_bill',
  'prepare_update_bill',
  'confirm_update_bill',
  'search_medicines',
  'get_patient_prescriptions',
  'prepare_prescription',
  'confirm_prescription',
  'get_patient_notes',
  'prepare_clinical_note',
  'confirm_clinical_note',
  'get_patient_full_profile',
  'get_followup_reminders',
]);

const BASIC_NAV_TARGETS = new Set([
  'back',
  'dashboard',
  'patients',
  'new_appointment',
  'patient_profile',
]);

const STANDARD_BLOCKED_NAV_TARGETS = new Set([
  'analytics',
  'expense_dashboard',
  'expense_reports',
  'expense_analytics',
  'equipment_expenses',
  'consumer_expenses',
  'lab_expenses',
  'more_expenses',
  'dentist_dashboard',
  'lab_work',
  'pharmacy_dashboard',
  'pharmacy_inventory',
  'pharmacy_billing',
  'pharmacy_expiry_low_stock',
  'pharmacy_suppliers',
  'pharmacy_reports',
]);

const STANDARD_REQUIRED_TOOLS = new Set([
  'get_today_appointments',
  'get_appointments_calendar',
  'get_patient_billing_summary',
  'prepare_bill',
  'confirm_create_bill',
  'prepare_update_bill',
  'confirm_update_bill',
  'search_medicines',
  'get_patient_prescriptions',
  'prepare_prescription',
  'confirm_prescription',
  'get_patient_notes',
  'prepare_clinical_note',
  'confirm_clinical_note',
  'get_patient_full_profile',
  'get_followup_reminders',
]);

/**
 * Checks whether a given Oviaan tool call (or navigate_app target) is permitted for the clinic's AI tier.
 */
export const checkToolPermissionForTier = (capabilityTier, toolName, args = {}) => {
  const tier = capabilityTier || 'ai_basic';
  if (tier === 'ai_premium') {
    return { allowed: true };
  }

  if (tier === 'ai_basic' || tier === 'trial') {
    if (!BASIC_TOOLS.has(toolName)) {
      const needsStandard = STANDARD_REQUIRED_TOOLS.has(toolName);
      const requiredPlan = needsStandard ? 'Oviaan AI Standard' : 'Oviaan AI Premium';
      return {
        allowed: false,
        requiredPlan,
        message: `Doctor, this capability is locked on Oviaan AI Basic. Please upgrade to ${requiredPlan} in Billing & Subscription to unlock it.`,
      };
    }

    if (toolName === 'navigate_app') {
      const target = String(args.target || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (target && !BASIC_NAV_TARGETS.has(target)) {
        const requiredPlan = STANDARD_BLOCKED_NAV_TARGETS.has(target) ? 'Oviaan AI Premium' : 'Oviaan AI Standard';
        return {
          allowed: false,
          requiredPlan,
          message: `Doctor, voice navigation to that section requires ${requiredPlan}. On Oviaan AI Basic, I can open Patient Directory and New Appointment.`,
        };
      }
    }
    return { allowed: true };
  }

  if (tier === 'ai_standard') {
    if (!STANDARD_TOOLS.has(toolName)) {
      return {
        allowed: false,
        requiredPlan: 'Oviaan AI Premium',
        message: 'Doctor, Expenses, Business Analytics, Dental Lab, and Pharmacy AI are exclusive to Oviaan AI Premium. Please upgrade in Billing & Subscription.',
      };
    }

    if (toolName === 'navigate_app') {
      const target = String(args.target || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (STANDARD_BLOCKED_NAV_TARGETS.has(target)) {
        return {
          allowed: false,
          requiredPlan: 'Oviaan AI Premium',
          message: 'Doctor, navigating to Expenses, Analytics, Lab, or Pharmacy by voice requires Oviaan AI Premium.',
        };
      }
    }
    return { allowed: true };
  }

  return {
    allowed: false,
    requiredPlan: 'Oviaan AI Basic',
    message: 'Oviaan Voice AI is not active for this clinic. Please activate an AI plan in Billing & Subscription.',
  };
};

/**
 * Filters Gemini function declarations so the live model only sees tools allowed on the active AI tier.
 */
export const filterDeclarationsForTier = (declarations = [], capabilityTier = 'ai_basic') => {
  if (capabilityTier === 'ai_premium') return declarations;
  return declarations.filter((decl) => {
    if (decl.name === 'navigate_app') return true; // Enforced per target in checkToolPermissionForTier
    return checkToolPermissionForTier(capabilityTier, decl.name, {}).allowed;
  });
};

const syncDailyAndMonthlyResets = async (org, subscription = null) => {
  const ai = org.oviaanAi || {};
  const todayYMD = getISTDateYMD();
  let dirty = false;

  const isPaidSoftwareOnly = org.planType === 'PAID' || subscription?.status === 'active';
  const hasPurchasedTopups = Math.max(0, Number(ai.purchasedTopupSeconds) || 0) > 0;

  if (!ai.plan) {
    if (isPaidSoftwareOnly) {
      ai.plan = 'none';
      ai.status = 'inactive';
      ai.totalSecondsAvailable = 0;
      ai.monthlyIncludedSeconds = 0;
      ai.usedSecondsThisMonth = 0;
      ai.purchasedTopupSeconds = 0;
      ai.usedSecondsToday = 0;
      ai.usageDateYMD = todayYMD;
      ai.lastResetAt = new Date();
    } else {
      ai.plan = 'trial';
      ai.status = 'trial';
      ai.totalSecondsAvailable = 900;
      ai.monthlyIncludedSeconds = 900;
      ai.usedSecondsThisMonth = 0;
      ai.purchasedTopupSeconds = 0;
      ai.usedSecondsToday = 0;
      ai.usageDateYMD = todayYMD;
      ai.activatedAt = new Date();
      ai.lastResetAt = new Date();
    }
    dirty = true;
  } else if (
    isPaidSoftwareOnly &&
    ai.plan === 'trial' &&
    !ai.provisionedByAdmin &&
    !hasPurchasedTopups
  ) {
    // Clinic upgraded only Software Plan without buying an AI Add-On -> AI remains off until purchased or granted by SuperAdmin
    ai.plan = 'none';
    ai.status = 'inactive';
    ai.totalSecondsAvailable = 0;
    ai.monthlyIncludedSeconds = 0;
    dirty = true;
  }

  if (ai.usageDateYMD !== todayYMD) {
    ai.usageDateYMD = todayYMD;
    ai.usedSecondsToday = 0;
    dirty = true;
  }

  const now = new Date();
  if (ai.plan !== 'trial' && ai.plan !== 'none' && ai.status === 'active') {
    if (ai.expiresAt && new Date(ai.expiresAt) < now) {
      ai.status = 'expired';
      dirty = true;
    } else if (ai.lastResetAt) {
      const daysSinceReset = (now.getTime() - new Date(ai.lastResetAt).getTime()) / 86400000;
      if (daysSinceReset >= 30) {
        const planMeta = OVIAAN_AI_PLANS[ai.plan] || OVIAAN_AI_PLANS.ai_basic;
        const freshMonthlySecs = planMeta.monthlyMinutes * 60;
        ai.monthlyIncludedSeconds = freshMonthlySecs;
        ai.usedSecondsThisMonth = 0;
        ai.totalSecondsAvailable = freshMonthlySecs + Math.max(0, Number(ai.purchasedTopupSeconds) || 0);
        ai.lastResetAt = now;
        dirty = true;
      }
    }
  }

  if (dirty) {
    org.oviaanAi = ai;
    await org.save();
  }

  return org.oviaanAi;
};

/**
 * Computes current Oviaan AI status, minute balance, daily cap, and session eligibility for a clinic.
 */
export const getOviaanAiStatusForOrg = async (organizationId, userRole = 'doctor') => {
  const [org, subscription] = await Promise.all([
    Organization.findById(organizationId),
    Subscription.findOne({ organizationId }).lean(),
  ]);

  if (!org) {
    return {
      eligible: false,
      plan: 'none',
      planName: 'No Plan',
      capabilityTier: 'none',
      reasonCode: 'ORG_NOT_FOUND',
      message: 'Clinic organization not found.',
    };
  }

  const ai = await syncDailyAndMonthlyResets(org, subscription);
  const planKey = ai.plan || 'none';
  const planMeta = OVIAAN_AI_PLANS[planKey] || {
    key: 'none',
    name: 'No AI Plan Active',
    badge: 'No AI',
    capabilityTier: 'none',
    monthlyMinutes: 0,
    dailyCapMinutes: 0,
  };

  const remainingSeconds = Math.max(0, Number(ai.totalSecondsAvailable) || 0);
  const topupSecondsAvailable = Math.max(0, Number(ai.purchasedTopupSeconds) || 0);
  const usedSecondsToday = Math.max(0, Number(ai.usedSecondsToday) || 0);
  const dailyCapSeconds = (planMeta.dailyCapMinutes || 0) * 60;
  const dailyRemainingSeconds = dailyCapSeconds > 0 ? Math.max(0, dailyCapSeconds - usedSecondsToday) : 0;

  // Superadmin testing bypasses quota blocks with full AI Premium capabilities
  if (String(userRole).toLowerCase() === 'superadmin') {
    return {
      eligible: true,
      plan: 'ai_premium',
      planName: 'SuperAdmin Preview (AI Premium)',
      badge: 'AI Premium',
      capabilityTier: 'ai_premium',
      status: 'active',
      remainingSeconds: Math.max(remainingSeconds, 27000),
      remainingMinutes: Math.max(Math.ceil(remainingSeconds / 60), 450),
      monthlyIncludedMinutes: planMeta.monthlyMinutes,
      usedMinutesThisMonth: Math.floor((ai.usedSecondsThisMonth || 0) / 60),
      usedTodaySeconds: usedSecondsToday,
      dailyCapSeconds,
      dailyCapMinutes: planMeta.dailyCapMinutes,
      provisionedByAdmin: Boolean(ai.provisionedByAdmin),
      expiresAt: ai.expiresAt || subscription?.trialEndDate || null,
    };
  }

  // Check if trial subscription expired
  if (planKey === 'trial' && !ai.provisionedByAdmin && subscription?.status === 'trial' && subscription?.trialEndDate) {
    if (new Date(subscription.trialEndDate) < new Date()) {
      return {
        eligible: false,
        plan: 'trial',
        planName: planMeta.name,
        badge: planMeta.badge,
        capabilityTier: planMeta.capabilityTier,
        status: 'expired',
        reasonCode: 'TRIAL_EXPIRED',
        message: 'Your 14-day Free Trial has ended. Please activate an Oviaan AI Add-On plan in Billing & Subscription.',
        remainingSeconds: 0,
        remainingMinutes: 0,
        usedTodaySeconds: usedSecondsToday,
        dailyCapSeconds,
        dailyCapMinutes: planMeta.dailyCapMinutes,
        provisionedByAdmin: Boolean(ai.provisionedByAdmin),
      };
    }
  }

  if (ai.isBlockedByAdmin || planKey === 'none' || ai.status === 'inactive' || ai.status === 'expired') {
    const isBlocked = Boolean(ai.isBlockedByAdmin);
    return {
      eligible: false,
      plan: isBlocked ? 'none' : planKey,
      planName: isBlocked ? 'Blocked by Admin' : planMeta.name,
      badge: isBlocked ? 'Blocked' : planMeta.badge,
      capabilityTier: 'none',
      status: isBlocked ? 'inactive' : (ai.status || 'inactive'),
      isBlockedByAdmin: isBlocked,
      reasonCode: isBlocked ? 'AI_BLOCKED_BY_ADMIN' : (ai.status === 'expired' ? 'AI_PLAN_EXPIRED' : 'AI_PLAN_INACTIVE'),
      message: isBlocked
        ? 'Oviaan AI Agent access has been disabled by the Platform Administrator.'
        : ai.status === 'expired'
          ? `Your ${planMeta.name} plan has expired. Please renew in Billing & Subscription to continue using Oviaan Voice.`
          : 'Oviaan Voice AI is not activated yet. Activate AI Basic (₹199/mo), Standard (₹499/mo), or Premium (₹999/mo) in Billing & Subscription.',
      remainingSeconds: isBlocked ? 0 : remainingSeconds,
      remainingMinutes: isBlocked ? 0 : Math.ceil(remainingSeconds / 60),
      usedTodaySeconds: usedSecondsToday,
      dailyCapSeconds,
      dailyCapMinutes: planMeta.dailyCapMinutes,
      provisionedByAdmin: Boolean(ai.provisionedByAdmin),
    };
  }

  if (remainingSeconds <= 5) {
    return {
      eligible: false,
      plan: planKey,
      planName: planMeta.name,
      badge: planMeta.badge,
      capabilityTier: planMeta.capabilityTier,
      status: ai.status,
      reasonCode: 'AI_MINUTES_EXHAUSTED',
      message: `Your ${planMeta.name} voice minutes are exhausted. Buy a Top-Up pack (₹299+) or request extra AI minutes / upgrade in Billing & Subscription.`,
      remainingSeconds: 0,
      remainingMinutes: 0,
      usedTodaySeconds: usedSecondsToday,
      dailyCapSeconds,
      dailyCapMinutes: planMeta.dailyCapMinutes,
      provisionedByAdmin: Boolean(ai.provisionedByAdmin),
    };
  }

  if (dailyCapSeconds > 0 && dailyRemainingSeconds <= 5 && topupSecondsAvailable <= 5) {
    return {
      eligible: false,
      plan: planKey,
      planName: planMeta.name,
      badge: planMeta.badge,
      capabilityTier: planMeta.capabilityTier,
      status: ai.status,
      reasonCode: 'DAILY_CAP_REACHED',
      message: `Daily fair-use limit (${planMeta.dailyCapMinutes} mins/day) reached on ${planMeta.name}. Upgrade to a higher AI tier for longer daily usage.`,
      remainingSeconds,
      remainingMinutes: Math.ceil(remainingSeconds / 60),
      usedTodaySeconds: usedSecondsToday,
      dailyCapSeconds,
      dailyCapMinutes: planMeta.dailyCapMinutes,
      provisionedByAdmin: Boolean(ai.provisionedByAdmin),
    };
  }

  return {
    eligible: true,
    plan: planKey,
    planName: planMeta.name,
    badge: planMeta.badge,
    capabilityTier: planMeta.capabilityTier,
    status: ai.status || 'active',
    billingCycle: ai.billingCycle || 'monthly',
    remainingSeconds,
    remainingMinutes: Math.ceil(remainingSeconds / 60),
    monthlyIncludedMinutes: Math.round((ai.monthlyIncludedSeconds || planMeta.monthlyMinutes * 60) / 60),
    usedMinutesThisMonth: Math.floor((ai.usedSecondsThisMonth || 0) / 60),
    purchasedTopupMinutes: Math.round((ai.purchasedTopupSeconds || 0) / 60),
    usedTodaySeconds: usedSecondsToday,
    dailyCapSeconds,
    dailyCapMinutes: planMeta.dailyCapMinutes,
    provisionedByAdmin: Boolean(ai.provisionedByAdmin),
    expiresAt: ai.expiresAt || null,
  };
};

/**
 * Atomically deducts spoken/connected voice session seconds and checks remaining quota.
 */
export const consumeOviaanVoiceSeconds = async (organizationId, secondsDelta, userRole = 'doctor') => {
  const delta = Math.max(0, Math.round(Number(secondsDelta) || 0));
  if (delta <= 0 || String(userRole).toLowerCase() === 'superadmin') {
    return getOviaanAiStatusForOrg(organizationId, userRole);
  }

  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const org = await Organization.findById(organizationId);
    if (!org) return { eligible: false, reasonCode: 'ORG_NOT_FOUND', remainingSeconds: 0 };

    await syncDailyAndMonthlyResets(org);

    const curAvail = Math.max(0, Number(org.oviaanAi?.totalSecondsAvailable) || 0);
    const curTopup = Math.max(0, Number(org.oviaanAi?.purchasedTopupSeconds) || 0);
    const usedBefore = Math.max(0, Number(org.oviaanAi?.usedSecondsThisMonth) || 0);
    const monthlyIncluded = Math.max(0, Number(org.oviaanAi?.monthlyIncludedSeconds) || 0);
    const deducted = Math.min(curAvail, delta);

    if (deducted <= 0) {
      return getOviaanAiStatusForOrg(organizationId, userRole);
    }

    // Consume monthly included seconds first; deduct ONLY exact new overflow from topup pool
    const prevOverflow = Math.max(0, usedBefore - monthlyIncluded);
    const newOverflow = Math.max(0, usedBefore + deducted - monthlyIncluded);
    const deltaOverflow = Math.max(0, Math.min(curTopup, newOverflow - prevOverflow));

    const updated = await Organization.findOneAndUpdate(
      {
        _id: organizationId,
        'oviaanAi.totalSecondsAvailable': { $gte: deducted },
        'oviaanAi.usedSecondsThisMonth': usedBefore,
        'oviaanAi.purchasedTopupSeconds': curTopup,
      },
      {
        $inc: {
          'oviaanAi.totalSecondsAvailable': -deducted,
          'oviaanAi.usedSecondsThisMonth': deducted,
          'oviaanAi.usedSecondsToday': deducted,
          ...(deltaOverflow > 0 ? { 'oviaanAi.purchasedTopupSeconds': -deltaOverflow } : {}),
        },
      },
      { new: true }
    );

    if (updated) {
      return getOviaanAiStatusForOrg(organizationId, userRole);
    }
  }

  return getOviaanAiStatusForOrg(organizationId, userRole);
};

/**
 * Activates or upgrades an Organization's Option B Oviaan AI Add-On plan.
 */
export const activateOviaanAiPlan = async ({
  organizationId,
  aiPlan,
  billingCycle = 'monthly',
  durationYears = null,
  startDate = null,
  provisionedByAdmin = false,
  paymentId = null,
  orderId = null,
}) => {
  const planMeta = OVIAAN_AI_PLANS[aiPlan];
  if (!planMeta || aiPlan === 'trial') {
    throw new Error('Invalid Oviaan AI plan selected.');
  }

  const org = await Organization.findById(organizationId);
  if (!org) throw new Error('Organization not found.');

  const monthlySecs = planMeta.monthlyMinutes * 60;
  const carryTopup = Math.max(0, Number(org.oviaanAi?.purchasedTopupSeconds) || 0);
  const now = new Date();
  const baseStart = startDate && !isNaN(new Date(startDate).getTime()) ? new Date(startDate) : new Date(now);
  const expiresAt = new Date(baseStart);
  const parsedYears = Number(durationYears);
  const effectiveCycle = parsedYears >= 1 ? 'yearly' : billingCycle;
  if (parsedYears >= 1) {
    expiresAt.setFullYear(expiresAt.getFullYear() + parsedYears);
  } else if (effectiveCycle === 'yearly') {
    expiresAt.setDate(expiresAt.getDate() + 365);
  } else {
    expiresAt.setDate(expiresAt.getDate() + 30);
  }

  org.oviaanAi = {
    ...(org.oviaanAi?.toObject ? org.oviaanAi.toObject() : org.oviaanAi || {}),
    plan: aiPlan,
    billingCycle: effectiveCycle,
    status: 'active',
    monthlyIncludedSeconds: monthlySecs,
    totalSecondsAvailable: monthlySecs + carryTopup,
    usedSecondsThisMonth: 0,
    usedSecondsToday: 0,
    usageDateYMD: getISTDateYMD(),
    activatedAt: now,
    expiresAt,
    lastResetAt: now,
    provisionedByAdmin: Boolean(provisionedByAdmin),
    isBlockedByAdmin: false,
    blockedAt: null,
    paymentId: paymentId || org.oviaanAi?.paymentId,
    orderId: orderId || org.oviaanAi?.orderId,
  };

  await org.save();
  return getOviaanAiStatusForOrg(organizationId, 'admin');
};

/**
 * Disables / takes back Oviaan Voice AI access for an Organization (SuperAdmin revert & block).
 */
export const disableOviaanAiPlan = async (organizationId, { clearTopup = true, blockByAdmin = true } = {}) => {
  const org = await Organization.findById(organizationId);
  if (!org) throw new Error('Organization not found.');

  const existing = org.oviaanAi?.toObject ? org.oviaanAi.toObject() : org.oviaanAi || {};
  org.oviaanAi = {
    ...existing,
    plan: 'none',
    status: 'inactive',
    monthlyIncludedSeconds: 0,
    totalSecondsAvailable: 0,
    usedSecondsThisMonth: 0,
    usedSecondsToday: 0,
    purchasedTopupSeconds: clearTopup ? 0 : Math.max(0, Number(existing.purchasedTopupSeconds) || 0),
    provisionedByAdmin: false,
    isBlockedByAdmin: Boolean(blockByAdmin),
    blockedAt: blockByAdmin ? new Date() : null,
  };

  await org.save();
  return getOviaanAiStatusForOrg(organizationId, 'admin');
};

/**
 * Adds Top-Up or SuperAdmin Extra Voice Minutes to an Organization's AI balance anytime.
 */
export const addOviaanTopupMinutes = async ({
  organizationId,
  topupPackId,
  minutesOverride = null,
  provisionedByAdmin = false,
  paymentId = null,
  orderId = null,
}) => {
  const pack = OVIAAN_AI_TOPUPS[topupPackId];
  const mins = minutesOverride !== null ? Number(minutesOverride) : pack?.minutes;
  if (!mins || mins <= 0) {
    throw new Error('Invalid AI Top-Up / Extra minutes.');
  }

  const [org, subscription] = await Promise.all([
    Organization.findById(organizationId),
    Subscription.findOne({ organizationId }).lean(),
  ]);
  if (!org) throw new Error('Organization not found.');

  await syncDailyAndMonthlyResets(org, subscription);
  const addSeconds = Math.round(mins * 60);

  org.oviaanAi.totalSecondsAvailable = (Number(org.oviaanAi.totalSecondsAvailable) || 0) + addSeconds;
  org.oviaanAi.purchasedTopupSeconds = (Number(org.oviaanAi.purchasedTopupSeconds) || 0) + addSeconds;
  if (paymentId) org.oviaanAi.paymentId = paymentId;
  if (orderId) org.oviaanAi.orderId = orderId;
  if (provisionedByAdmin) {
    org.oviaanAi.provisionedByAdmin = true;
    org.oviaanAi.isBlockedByAdmin = false;
    org.oviaanAi.blockedAt = null;
  }

  if (org.oviaanAi.plan === 'none' || org.oviaanAi.status === 'inactive') {
    org.oviaanAi.plan = 'ai_basic';
    org.oviaanAi.status = 'active';
  } else if (provisionedByAdmin && org.oviaanAi.status === 'expired') {
    // Allow clinic to use granted extra minutes immediately even if prior AI period had ended
    org.oviaanAi.status = 'active';
    const d = new Date();
    d.setDate(d.getDate() + 30);
    if (!org.oviaanAi.expiresAt || new Date(org.oviaanAi.expiresAt) < new Date()) {
      org.oviaanAi.expiresAt = d;
    }
  }

  if (!org.oviaanAi.expiresAt && org.oviaanAi.plan !== 'trial') {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    org.oviaanAi.expiresAt = d;
  }

  await org.save();
  return getOviaanAiStatusForOrg(organizationId, 'admin');
};
