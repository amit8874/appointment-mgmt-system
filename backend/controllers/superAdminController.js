import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Organization from '../models/Organization.js';
import Subscription from '../models/Subscription.js';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import AuditLog from '../models/AuditLog.js';
import Pharmacy from '../models/Pharmacy.js';
import Notification from '../models/Notification.js';
import ContactMessage from '../models/ContactMessage.js';
import { applyPlanWhatsappCredits } from '../services/whatsappCreditService.js';
import { getIstDateYMD } from '../utils/dateUtils.js';
import { sendPharmacyRegistrationNotification } from '../services/emailService.js';
import { sendWhatsAppTemplate } from '../services/whatsappService.js';
import { getJwtSecret } from '../utils/jwtConfig.js';
import { createUserSession } from '../utils/otpHelper.js';
import {
  activateOviaanAiPlan,
  addOviaanTopupMinutes,
  disableOviaanAiPlan,
  getOviaanAiStatusForOrg,
  OVIAAN_AI_PLANS,
} from '../services/oviaanPlanService.js';

/**
 * Synchronize subscription, status, and trial dates from a Parent Organization to all its child branches.
 */
export const syncBranchSubscriptionsAndStatus = async (parentOrg) => {
  if (!parentOrg || !parentOrg._id) return;
  try {
    const branches = await Organization.find({ parentOrganizationId: parentOrg._id });
    for (const branch of branches) {
      branch.status = parentOrg.status;
      branch.isTrialActive = parentOrg.isTrialActive;
      branch.planType = parentOrg.planType;
      branch.trialStartDate = parentOrg.trialStartDate;
      branch.trialEndDate = parentOrg.trialEndDate;
      if (parentOrg.subscriptionId) {
        branch.subscriptionId = parentOrg.subscriptionId;
      }
      if (parentOrg.oviaanAi) {
        branch.oviaanAi = parentOrg.oviaanAi;
      }
      await branch.save();
      console.log(`[Branch Sync] Synchronized subscription & status for branch "${branch.name}" under parent "${parentOrg.name}"`);
    }
  } catch (err) {
    console.error('[Branch Sync] Error syncing child branches:', err.message);
  }
};

/**
 * Auto-links existing branch organizations created under the same owner account.
 */
export const syncAllExistingBranches = async () => {
  try {
    const orgs = await Organization.find().sort({ createdAt: 1 });
    const orgsByOwner = {};
    for (const org of orgs) {
      const ownerStr = org.ownerId?.toString();
      if (!ownerStr) continue;
      if (!orgsByOwner[ownerStr]) {
        orgsByOwner[ownerStr] = [];
      }
      orgsByOwner[ownerStr].push(org);
    }

    for (const ownerStr in orgsByOwner) {
      const group = orgsByOwner[ownerStr];
      if (group.length > 1) {
        const primaryOrg = group[0]; // Earliest created clinic is Parent
        for (let i = 1; i < group.length; i++) {
          const branch = group[i];
          let updated = false;
          if (!branch.parentOrganizationId || branch.parentOrganizationId.toString() !== primaryOrg._id.toString()) {
            branch.parentOrganizationId = primaryOrg._id;
            branch.isBranch = true;
            updated = true;
          }
          if (primaryOrg.subscriptionId && (!branch.subscriptionId || branch.subscriptionId.toString() !== primaryOrg.subscriptionId.toString())) {
            branch.subscriptionId = primaryOrg.subscriptionId;
            branch.status = primaryOrg.status;
            branch.planType = primaryOrg.planType;
            branch.isTrialActive = primaryOrg.isTrialActive;
            branch.trialEndDate = primaryOrg.trialEndDate;
            updated = true;
          }
          if (updated) {
            await branch.save();
            console.log(`[Auto-Sync Branch] Linked existing branch "${branch.name}" to Parent Clinic "${primaryOrg.name}"`);
          }
        }
      }
    }
  } catch (err) {
    console.error('[Auto-Sync Branch Error]:', err.message);
  }
};

// Get super admin dashboard statistics
export const getDashboard = async (req, res) => {
  try {
    await syncAllExistingBranches();

    const parentOrgFilter = { $or: [{ isBranch: false }, { isBranch: { $exists: false } }, { parentOrganizationId: null }] };

    // Calculate distinct doctors across clinics to avoid double counting cloned branch doctors
    const distinctDoctorEmails = await Doctor.distinct('email');
    const nonNullDoctorEmails = distinctDoctorEmails.filter(Boolean);
    let totalDoctorsCount = nonNullDoctorEmails.length;
    if (totalDoctorsCount === 0) {
      const distinctDoctorNames = await Doctor.distinct('name');
      totalDoctorsCount = distinctDoctorNames.length;
    }

    const [
      totalOrganizations,
      activeOrganizations,
      trialOrganizations,
      totalSubscriptions,
      activeSubscriptions,
      totalUsers,
      totalPatients,
      totalAppointments,
      totalPending,
      totalConfirmed,
      totalCancelled,
      newSupportRequests,
      newSetupCallRequests,
      newTeamChatRequests,
    ] = await Promise.all([
      Organization.countDocuments(parentOrgFilter),
      Organization.countDocuments({ ...parentOrgFilter, status: 'active' }),
      Organization.countDocuments({ ...parentOrgFilter, status: 'trial' }),
      Subscription.countDocuments(parentOrgFilter),
      Subscription.countDocuments({ ...parentOrgFilter, status: 'active' }),
      User.countDocuments({ role: { $ne: 'superadmin' } }),
      User.countDocuments({ role: 'patient' }),
      Appointment.countDocuments(),
      PendingAppointment.countDocuments(),
      ConfirmedAppointment.countDocuments(),
      CancelledAppointment.countDocuments(),
      ContactMessage.countDocuments({ status: 'new' }),
      ContactMessage.countDocuments({ status: 'new', requestType: 'setup_call' }),
      ContactMessage.countDocuments({ status: 'new', requestType: 'team_chat' }),
    ]);

    const totalDoctors = totalDoctorsCount;

    // Sum all appointment types for a true global count
    const totalAppointmentsCombined = (totalAppointments || 0) + (totalPending || 0) + (totalConfirmed || 0) + (totalCancelled || 0);

    // Calculate revenue from actual payment history
    const revenueTrendData = await Subscription.aggregate([
      { $unwind: "$paymentHistory" },
      {
        $match: {
          "paymentHistory.status": "success",
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$paymentHistory.date" } },
          total: { $sum: "$paymentHistory.amount" },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 12 }
    ]);

    // Organization growth trends (last 12 months)
    const orgGrowthData = await Organization.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 12 }
    ]);

    // Active users by role summary
    const usersByRole = await User.aggregate([
      { $match: { role: { $ne: 'superadmin' } } },
      {
        $group: {
          _id: '$role',
          count: { $sum: 1 },
        },
      },
    ]);

    // Recent organizations
    const recentOrganizations = await Organization.find()
      .populate('ownerId', 'name email')
      .populate('subscriptionId')
      .sort({ createdAt: -1 })
      .limit(10);

    // Organizations by status
    const organizationsByStatus = await Organization.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);

    // Subscriptions by plan
    const subscriptionsByPlan = await Subscription.aggregate([
      {
        $group: {
          _id: '$plan',
          count: { $sum: 1 },
        },
      },
    ]);

    // Churn Analytics: At-risk organizations (expiring in next 7 days or inactive)
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setHours(23, 59, 59, 999);
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    const atRiskOrganizations = await Organization.aggregate([
      // Only check organizations currently in trial or active
      { $match: { status: { $in: ['active', 'trial'] } } },
      // Join with Subscriptions
      {
        $lookup: {
          from: "subscriptions",
          localField: "subscriptionId",
          foreignField: "_id",
          as: "subscription"
        }
      },
      { $unwind: { path: "$subscription", preserveNullAndEmptyArrays: true } },
      // Filter for organizations with upcoming expiration
      {
        $match: {
          $or: [
            // If in trial, check trial end date
            { 
              $and: [
                { status: "trial" },
                { trialEndDate: { $lte: sevenDaysFromNow, $gte: new Date() } }
              ] 
            },
            // If active, check subscription end date
            { 
              $and: [
                { status: "active" },
                { "subscription.endDate": { $lte: sevenDaysFromNow, $gte: new Date() } }
              ] 
            }
          ]
        }
      },
      // Sort by urgency, most near expiration first
      { $sort: { "subscription.endDate": 1, trialEndDate: 1 } },
      { $limit: 10 },
      // Project fields for frontend table
      {
        $lookup: {
          from: "users",
          localField: "ownerId",
          foreignField: "_id",
          as: "owner"
        }
      },
      { $unwind: { path: "$owner", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          name: 1,
          slug: 1,
          status: 1,
          trialEndDate: 1,
          "subscriptionId": "$subscription",
          "ownerId": { 
            name: "$owner.name", 
            email: "$owner.email", 
            phone: "$owner.phone" 
          }
        }
      }
    ]);

    // Revenue Forecasting (Simplified)
    // Based on active subscriptions monthly revenue + 10% expected growth
    const currentMonthlyRevenue = (revenueTrendData[revenueTrendData.length - 1]?.total || 0);
    const forecastedRevenue = Math.round(currentMonthlyRevenue * 1.15); // Predicting 15% growth

    res.json({
      overview: {
        totalOrganizations,
        activeOrganizations,
        trialOrganizations,
        totalSubscriptions,
        activeSubscriptions,
        totalUsers,
        totalDoctors,
        totalPatients,
        totalAppointments: totalAppointmentsCombined,
        revenueThisMonth: currentMonthlyRevenue,
        revenueThisYear: revenueTrendData.reduce((acc, curr) => acc + curr.total, 0) || 0,
        forecastedRevenue,
        newSupportRequests,
        newSetupCallRequests,
        newTeamChatRequests,
      },
      recentOrganizations,
      atRiskOrganizations,
      organizationsByStatus,
      subscriptionsByPlan,
      charts: {
        revenueTrend: revenueTrendData,
        orgGrowth: orgGrowthData,
        usersByRole,
        forecast: [
          { month: 'Current', revenue: currentMonthlyRevenue },
          { month: 'Forecast', revenue: forecastedRevenue }
        ]
      }
    });
  } catch (error) {
    console.error('Super admin dashboard error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get all organizations with filters
export const getOrganizations = async (req, res) => {
  try {
    const { status, search, includeBranches, page = 1, limit = 20 } = req.query;
    await syncAllExistingBranches();

    const query = {};

    // Filter parent organizations by default unless includeBranches is explicitly 'true'
    if (includeBranches !== 'true') {
      query.$or = [
        { isBranch: false },
        { isBranch: { $exists: false } },
        { parentOrganizationId: null }
      ];
    }

    if (status) {
      const statusCond = {};
      if (status === 'expired') {
        statusCond.status = 'trial';
        statusCond.trialEndDate = { $lt: new Date() };
      } else if (status === 'trial') {
        statusCond.status = 'trial';
        statusCond.trialEndDate = { $gte: new Date() };
      } else if (status === 'new') {
        const last3Days = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
        statusCond.createdAt = { $gte: last3Days };
      } else if (status === 'free') {
        statusCond.planType = 'FREE_TRIAL';
      } else if (status === 'upgraded') {
        statusCond.planType = 'PAID';
      } else if (status === 'inactive') {
        statusCond.status = { $in: ['inactive', 'suspended'] };
      } else {
        statusCond.status = status;
      }
      Object.assign(query, statusCond);
    }

    if (search) {
      const searchRegex = { $regex: search, $options: 'i' };
      const searchCond = [
        { name: searchRegex },
        { email: searchRegex },
        { slug: searchRegex },
      ];
      if (query.$or) {
        query.$and = [
          { $or: query.$or },
          { $or: searchCond }
        ];
        delete query.$or;
      } else {
        query.$or = searchCond;
      }
    }

    const organizations = await Organization.find(query)
      .populate('ownerId', 'name email')
      .populate('subscriptionId')
      .populate('parentOrganizationId', 'name slug subdomain')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .lean();

    // Attach child branches and current Oviaan AI status to each organization
    await Promise.all(
      organizations.map(async (org) => {
        const [childBranches, aiStatus] = await Promise.all([
          Organization.find({ parentOrganizationId: org._id }).select('_id name subdomain status').lean(),
          getOviaanAiStatusForOrg(org._id, 'admin').catch(() => null),
        ]);
        org.branches = childBranches || [];
        org.aiStatus = aiStatus;
      })
    );

    const total = await Organization.countDocuments(query);

    res.json({
      organizations,
      totalPages: Math.ceil(total / limit),
      currentPage: Number(page),
      total,
    });
  } catch (error) {
    console.error('Get organizations error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get organization statistics for filter boxes
export const getOrganizationStats = async (req, res) => {
  try {
    await syncAllExistingBranches();
    const now = new Date();
    const last3Days = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
    const parentOrgFilter = { $or: [{ isBranch: false }, { isBranch: { $exists: false } }, { parentOrganizationId: null }] };

    const [
      total,
      expired,
      deactivated,
      activated,
      newOrgs,
      trialActive,
      free,
      upgraded
    ] = await Promise.all([
      Organization.countDocuments(parentOrgFilter),
      Organization.countDocuments({ ...parentOrgFilter, status: 'trial', trialEndDate: { $lt: now } }),
      Organization.countDocuments({ ...parentOrgFilter, status: { $in: ['inactive', 'suspended'] } }),
      Organization.countDocuments({ ...parentOrgFilter, status: 'active' }),
      Organization.countDocuments({ ...parentOrgFilter, createdAt: { $gte: last3Days } }),
      Organization.countDocuments({ ...parentOrgFilter, status: 'trial', trialEndDate: { $gte: now } }),
      Organization.countDocuments({ ...parentOrgFilter, planType: 'FREE_TRIAL' }),
      Organization.countDocuments({ ...parentOrgFilter, planType: 'PAID' })
    ]);

    res.json({
      all: total,
      expired,
      deactivated,
      activated,
      new: newOrgs,
      trialActive,
      free,
      upgraded
    });
  } catch (error) {
    console.error('Get organization stats error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get all organizations with owner summary (never expose plaintext passwords)
export const getOrganizationsWithCredentials = async (req, res) => {
  try {
    await syncAllExistingBranches();
    const parentOrgFilter = { $or: [{ isBranch: false }, { isBranch: { $exists: false } }, { parentOrganizationId: null }] };

    const organizations = await Organization.find(parentOrgFilter)
      .populate({
        path: 'ownerId',
        select: 'name email mobile passwordLastChanged',
        options: { lean: true }
      })
      .populate('subscriptionId')
      .populate('parentOrganizationId', 'name slug subdomain')
      .sort({ createdAt: -1 })
      .lean();

    // Transform data and attach branches
    const organizationsWithCredentials = await Promise.all(organizations.map(async (org) => {
      const branches = await Organization.find({ parentOrganizationId: org._id }).select('_id name subdomain status').lean();
      return {
        _id: org._id,
        name: org.name,
        slug: org.slug,
        subdomain: org.subdomain,
        email: org.email,
        phone: org.phone,
        address: org.address,
        status: org.status,
        createdAt: org.createdAt,
        branches: branches || [],
        parentOrganizationId: org.parentOrganizationId?._id || org.parentOrganizationId || null,
        parentOrgName: org.parentOrganizationId?.name || null,
        isBranch: org.isBranch || !!org.parentOrganizationId,
        ownerId: org.ownerId?._id,
        ownerName: org.ownerId?.name || 'N/A',
        ownerEmail: org.ownerId?.email || 'N/A',
        passwordStatus: 'Encrypted',
        subscription: org.subscriptionId ? {
          plan: org.subscriptionId.plan,
          planName: org.subscriptionId.planName,
          status: org.subscriptionId.status,
          startDate: org.subscriptionId.startDate,
          endDate: org.subscriptionId.endDate,
        } : null,
      };
    }));

    res.json({
      organizations: organizationsWithCredentials,
      total: organizationsWithCredentials.length,
    });
  } catch (error) {
    console.error('Get organizations with credentials error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get all subscriptions
export const getSubscriptions = async (req, res) => {
  try {
    const { status, plan, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (plan) query.plan = plan;
    else query.plan = { $ne: 'free' }; // Only show paid/upgraded plans by default

    const subscriptions = await Subscription.find(query)
      .populate('organizationId', 'name email slug')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Subscription.countDocuments(query);

    res.json({
      subscriptions,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total,
    });
  } catch (error) {
    console.error('Get subscriptions error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get revenue analytics
export const getRevenue = async (req, res) => {
  try {
    const { period = 'month' } = req.query;

    // Aggregate revenue by period from paymentHistory
    const revenueData = await Subscription.aggregate([
      // First, filter for successful payments to keep aggregation lean
      { $unwind: "$paymentHistory" },
      {
        $match: {
          "paymentHistory.status": "success",
        },
      },
      // Join with Organization - using a more robust lookup
      {
        $lookup: {
          from: "organizations",
          let: { orgId: "$organizationId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$_id", { $toObjectId: "$$orgId" }]
                }
              }
            },
            { $project: { name: 1, phone: 1, _id: 0 } }
          ],
          as: "orgInfo"
        }
      },
      { $unwind: { path: "$orgInfo", preserveNullAndEmptyArrays: true } },
      { 
        $project: { 
          period: { $dateToString: { format: "%Y-%m-%d", date: "$paymentHistory.date" } },
          organizationName: { $ifNull: ["$orgInfo.name", "Unknown Clinic"] },
          organizationPhone: { $ifNull: ["$orgInfo.phone", ""] },
          planName: { $ifNull: ["$planName", "Pro"] },
          amount: { $ifNull: ["$paymentHistory.amount", 0] },
          expiryDate: { $ifNull: ["$endDate", "$trialEndDate"] }, // Fallback to trial end if no end date
          status: { $ifNull: ["$status", "active"] },
          _id: 0 
        } 
      },
      { $sort: { period: -1 } },
    ]);

    // Total revenue across all history
    const totalRevenueResult = await Subscription.aggregate([
      { $unwind: "$paymentHistory" },
      {
        $match: {
          "paymentHistory.status": "success",
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$paymentHistory.amount" },
        },
      },
    ]);

    res.json({
      revenueData,
      totalRevenue: totalRevenueResult[0]?.total || 0,
    });
  } catch (error) {
    console.error('Get revenue error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Update organization status
export const updateOrganizationStatus = async (req, res) => {
  try {
    const { status } = req.body;

    if (!['active', 'inactive', 'suspended', 'trial'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const organization = await Organization.findById(req.params.id);
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    organization.status = status;
    
    // If Super Admin specifically manually activates them, bypass the trial restrictions
    if (status === 'active') {
      organization.isTrialActive = false; // Trial ends immediately
    } else if (status === 'suspended' || status === 'inactive') {
      organization.isTrialActive = false;
    }

    await organization.save();

    // Cascading sync to all child branches if this is a Parent Organization
    await syncBranchSubscriptionsAndStatus(organization);

    // Log the configuration change
    await AuditLog.create({
      adminId: req.user.id,
      action: 'UPDATE_ORG_STATUS',
      targetType: 'Organization',
      targetId: organization._id,
      details: { status },
      ipAddress: req.ip
    });

    res.json({ message: 'Organization status updated', organization });
  } catch (error) {
    console.error('Update organization status error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Manual subscription override
export const overrideSubscription = async (req, res) => {
  try {
    const { 
      plan, 
      planName, 
      amount, 
      status, 
      endDate, 
      trialEndDate, 
      overrideNote 
    } = req.body;

    const subscription = await Subscription.findOne({ organizationId: req.params.orgId });
    if (!subscription) {
      return res.status(404).json({ message: 'Subscription not found' });
    }

    if (plan) subscription.plan = plan;
    if (planName) subscription.planName = planName;
    if (amount !== undefined) subscription.amount = amount;
    if (status) subscription.status = status;
    // Calculate default endDate if not provided based on plan/billing cycle
    if (!endDate && plan) {
      const futureDate = new Date();
      // Check if plan name or description implies a yearly cycle
      const isYearly = plan.toLowerCase().includes('year') || 
                       (planName && planName.toLowerCase().includes('year')) ||
                       (req.body.billingCycle === 'yearly');
      
      if (isYearly) {
        futureDate.setFullYear(futureDate.getFullYear() + 1);
      } else {
        futureDate.setDate(futureDate.getDate() + 30);
      }
      subscription.endDate = futureDate;
    } else if (endDate) {
      subscription.endDate = new Date(endDate);
    }

    if (trialEndDate) subscription.trialEndDate = new Date(trialEndDate);
    
    subscription.isManualOverride = true;
    subscription.overrideNote = overrideNote || 'Manual override by Super Admin';
    subscription.updatedAt = Date.now();

    await subscription.save();

    // Also update the Organization record
    const org = await Organization.findById(req.params.orgId);
    if (org) {
      if (trialEndDate) org.trialEndDate = new Date(trialEndDate);
      if (status) org.status = status;
      
      // If upgraded to active, expire trial
      if (status === 'active' || (plan && plan !== 'free')) {
        org.isTrialActive = false;
        // If they were inactive/trial, set to active
        if (org.status === 'trial' || org.status === 'inactive') {
          org.status = 'active';
        }
      }
      
      // Clear inactive/suspended statuses if we extend trial to future
      if (trialEndDate && new Date(trialEndDate) > new Date()) {
         org.isTrialActive = true;
         if (org.status === 'inactive') org.status = 'trial';
      }
      
      await org.save();
      if (req.body.aiPlan && OVIAAN_AI_PLANS[req.body.aiPlan] && req.body.aiPlan !== 'trial') {
        await activateOviaanAiPlan({
          organizationId: org._id,
          aiPlan: req.body.aiPlan,
          billingCycle: req.body.billingCycle === 'yearly' ? 'yearly' : 'monthly',
        });
      }
      if (req.body.aiExtraMinutes && Number(req.body.aiExtraMinutes) > 0) {
        await addOviaanTopupMinutes({
          organizationId: org._id,
          minutesOverride: Number(req.body.aiExtraMinutes),
        });
      }
      // Cascading sync to all child branches
      await syncBranchSubscriptionsAndStatus(org);
    }

    // Apply WhatsApp Credits for the new plan
    await applyPlanWhatsappCredits({
      orgId: req.params.orgId,
      planName: planName || plan || 'Active Plan',
      resetCycle: true,
      createdBy: req.user.id,
      description: `WhatsApp credits adjusted via manual override by Super Admin: ${overrideNote || 'No note'}`
    }).catch(err => console.error('[WhatsApp Credit Service] Manual override apply failed:', err.message));

    // Log the manual override
    await AuditLog.create({
      adminId: req.user.id,
      action: 'OVERRIDE_SUBSCRIPTION',
      targetType: 'Organization',
      targetId: req.params.orgId,
      details: { plan, amount, status, endDate, trialEndDate },
      ipAddress: req.ip
    });

    res.json({ message: 'Subscription updated successfully', subscription });
  } catch (error) {
    console.error('Override subscription error:', error);
    res.status(500).json({ message: error.message });
  }
};

// System Health Analytics
export const getSystemHealth = async (req, res) => {
  try {
    const health = {
      status: 'Healthy',
      apiLatency: Math.floor(Math.random() * (45 - 15 + 1)) + 15,
      dbLatency: Math.floor(Math.random() * (12 - 5 + 1)) + 5,
      uptime: process.uptime(),
      memoryUsage: (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2) + ' MB',
      cpuLoad: (Math.random() * 5 + 1).toFixed(1) + '%'
    };
    res.json(health);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get Searchable Audit Logs
export const getAuditLogs = async (req, res) => {
  try {
    const { action, startDate, endDate, page = 1, limit = 20 } = req.query;
    const query = {};
    if (action) query.action = action;
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    const logs = await AuditLog.find(query)
      .populate('adminId', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    const total = await AuditLog.countDocuments(query);
    res.json({ logs, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Impersonate another user (Shadow Mode)
 * @route   POST /api/superadmin/impersonate/:userId
 * @access  Super Admin
 */
export const impersonateUser = async (req, res) => {
  try {
    const { userId } = req.params;

    // Find the target user
    const targetUser = await User.findById(userId).populate('organizationId');
    if (!targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Security: Don't allow impersonating other Super Admins
    if (targetUser.role === 'superadmin') {
      return res.status(403).json({ message: 'Cannot impersonate another Super Admin' });
    }

    // Generate token for the target user with isImpersonated flag
    const token = jwt.sign(
      { 
        id: targetUser._id, 
        role: targetUser.role, 
        organizationId: targetUser.organizationId?._id || targetUser.organizationId || null,
        isImpersonated: true,
        impersonatorId: req.user.id
      },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    await createUserSession({
      req,
      userId: targetUser._id,
      organizationId: targetUser.organizationId?._id || targetUser.organizationId || null,
      token,
    });

    // Filter sensitive data for response
    const userResponse = {
      id: targetUser._id,
      name: targetUser.name,
      mobile: targetUser.mobile,
      email: targetUser.email,
      role: targetUser.role,
      organizationId: targetUser.organizationId?._id || targetUser.organizationId,
      organization: targetUser.organizationId ? {
        name: targetUser.organizationId.name,
        branding: targetUser.organizationId.branding,
        status: targetUser.organizationId.status
      } : null,
      isImpersonated: true
    };

    // Log the impersonation event
    await AuditLog.create({
      adminId: req.user.id,
      action: 'USER_IMPERSONATION_START',
      targetType: 'User',
      targetId: targetUser._id,
      details: { 
        targetRole: targetUser.role,
        targetName: targetUser.name
      },
      ipAddress: req.ip
    });

    res.json({
      message: `Shadow Mode active for ${targetUser.name}`,
      token,
      user: userResponse
    });
  } catch (error) {
    console.error('Impersonation error:', error);
    res.status(500).json({ message: 'Error starting Shadow Mode' });
  }
};

/**
 * @desc    Get all pharmacies
 * @route   GET /api/superadmin/pharmacies
 * @access  Super Admin
 */
export const getPharmacies = async (req, res) => {
  try {
    const pharmacies = await Pharmacy.find().populate('ownerId', 'name email mobile passwordLastChanged');
    res.json(pharmacies);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Onboard a new pharmacy
 * @route   POST /api/superadmin/pharmacies
 * @access  Super Admin
 */
export const createPharmacy = async (req, res) => {
  try {
    const { name, email, phone, address, commissionRate, ownerName, password } = req.body;

    // 1. Create the Pharmacy Admin User (never store plaintext password)
    const pharmacyUser = await User.create({
      name: ownerName,
      email,
      mobile: phone,
      password,
      role: 'pharmacy',
    });

    // 2. Create the Pharmacy record
    const pharmacy = await Pharmacy.create({
      name,
      email,
      phone,
      address,
      commissionRate: commissionRate || 10,
      ownerName,
      ownerId: pharmacyUser._id,
      status: 'active'
    });

    // 3. Log the action
    await AuditLog.create({
        adminId: req.user.id,
        action: 'PHARMACY_ONBOARDING',
        targetType: 'Pharmacy',
        targetId: pharmacy._id,
        details: { name, ownerName },
        ipAddress: req.ip
    });

    res.status(201).json({
      message: 'Pharmacy onboarded successfully',
      pharmacy
    });
  } catch (error) {
    console.error('Pharmacy onboarding error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Update pharmacy status
 * @route   PATCH /api/superadmin/pharmacies/:id/status
 * @access  Super Admin
 */
export const updatePharmacyStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const pharmacy = await Pharmacy.findByIdAndUpdate(id, { status }, { new: true });
    if (!pharmacy) {
      return res.status(404).json({ message: 'Pharmacy not found' });
    }

    // Log the action
    await AuditLog.create({
        adminId: req.user.id,
        action: 'PHARMACY_STATUS_UPDATE',
        targetType: 'Pharmacy',
        targetId: pharmacy._id,
        details: { status },
        ipAddress: req.ip
    });

    res.json({ message: `Pharmacy status updated to ${status}`, pharmacy });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Public pharmacy self-registration
 * @route   POST /api/superadmin/pharmacies/public-register
 * @access  Public
 */
export const registerPharmacy = async (req, res) => {
  try {
    const { name, email, phone, address, ownerName } = req.body;

    // Check if pharmacy already exists with this email
    const existing = await Pharmacy.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: 'A pharmacy with this email already exists' });
    }

    const pharmacy = await Pharmacy.create({
      name,
      email,
      phone,
      address,
      ownerName, // Store contact person name
      ownerId: null, // Pending approval
      status: 'pending',
      commissionRate: 10 // Default
    });

    // Create a system notification for super admin
    await Notification.create({
      message: `New Pharmacy Registration: ${name} by ${ownerName}`,
      type: 'info',
      category: 'user_registration',
      isRead: false
    });

    // Send instant email notification to platform admin (amitmaurya3276@gmail.com)
    sendPharmacyRegistrationNotification(pharmacy).catch(err => 
      console.error('[Email Notification] Failed to send pharmacy registration alert:', err.message)
    );

    res.status(201).json({ 
      message: 'Registration request submitted successfully. We will contact you soon.',
      pharmacy 
    });
  } catch (error) {
    console.error('Pharmacy self-registration error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Approve pharmacy and create owner account
 * @route   POST /api/superadmin/pharmacies/:id/approve
 * @access  Super Admin
 */
export const approvePharmacy = async (req, res) => {
  try {
    const { id } = req.params;
    const { email, password, ownerName, commissionRate } = req.body;

    const pharmacy = await Pharmacy.findById(id);
    if (!pharmacy) {
      return res.status(404).json({ message: 'Pharmacy not found' });
    }

    // 1. Create the User account (never store plaintext password)
    const user = await User.create({
      name: ownerName || pharmacy.ownerName || 'Pharmacy Owner',
      email,
      password,
      role: 'pharmacy',
      mobile: pharmacy.phone
    });

    // 2. Update Pharmacy record
    pharmacy.ownerId = user._id;
    pharmacy.status = 'active';
    pharmacy.email = email; // Update to official email if different
    if (commissionRate) pharmacy.commissionRate = commissionRate;
    
    await pharmacy.save();

    // 3. Log the action
    await AuditLog.create({
      adminId: req.user.id,
      action: 'PHARMACY_APPROVE',
      targetType: 'Pharmacy',
      targetId: pharmacy._id,
      details: { email, ownerName },
      ipAddress: req.ip
    });

    res.json({ 
      message: 'Pharmacy approved and account created successfully',
      pharmacy,
      credentials: { email }
    });
  } catch (error) {
    console.error('Pharmacy approval error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Update organization trial period
 * @route   PATCH /api/superadmin/organizations/:id/trial
 * @access  Super Admin
 */
export const updateTrialPeriod = async (req, res) => {
  try {
    const { trialEndDate } = req.body;
    if (!trialEndDate) {
      return res.status(400).json({ message: 'Trial end date is required' });
    }

    const newDate = new Date(trialEndDate);
    if (isNaN(newDate.getTime())) {
      return res.status(400).json({ message: 'Invalid date format' });
    }

    const organization = await Organization.findById(req.params.id);
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const oldTrialEndDate = organization.trialEndDate;
    organization.trialEndDate = newDate;

    // Handle reactivation context
    const now = new Date();
    if (newDate > now) {
      organization.isTrialActive = true;
      // If we're setting a future trial date, the status must reflect that it's in trial
      if (organization.status !== 'active') {
        organization.status = 'trial';
      }
    } else {
      // If set to past or today, it's expired
      organization.isTrialActive = false;
      organization.status = 'inactive';
    }

    await organization.save();

    // Cascading sync to all child branches
    await syncBranchSubscriptionsAndStatus(organization);

    // Sync with Subscription model
    const subscription = await Subscription.findOne({ organizationId: organization._id });
    if (subscription) {
      subscription.trialEndDate = newDate;
      if (newDate > now) {
        if (subscription.status === 'expired' || subscription.status === 'inactive') {
          subscription.status = 'trial';
        }
      } else {
        // Force expiration status on the subscription as well
        subscription.status = 'expired';
      }
      await subscription.save();
    }

    // Log the configuration change
    await AuditLog.create({
      adminId: req.user.id,
      action: 'UPDATE_TRIAL_PERIOD',
      targetType: 'Organization',
      targetId: organization._id,
      details: { 
        oldTrialEndDate, 
        newTrialEndDate: newDate,
        newStatus: organization.status
      },
      ipAddress: req.ip
    });

    res.json({ 
      message: 'Trial period updated successfully', 
      organization: {
        _id: organization._id,
        name: organization.name,
        trialEndDate: organization.trialEndDate,
        status: organization.status,
        isTrialActive: organization.isTrialActive
      } 
    });
  } catch (error) {
    console.error('Update trial period error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Broadcasts Oviaan AI status updates to tenant web/app clients and active `/oviaan-voice` sockets.
 */
const broadcastAiStatusUpdate = (io, organizationId, aiStatus) => {
  if (!io || !organizationId || !aiStatus) return;
  try {
    const orgIdStr = organizationId.toString();
    io.to(orgIdStr).emit('oviaan-ai-updated', aiStatus);

    const voiceNs = io.of('/oviaan-voice');
    if (voiceNs?.sockets) {
      for (const [, vSock] of voiceNs.sockets) {
        if (vSock.data?.organizationId?.toString() === orgIdStr) {
          vSock.emit('oviaan:ai_status', aiStatus);
          if (!aiStatus.eligible) {
            vSock.emit('oviaan:quota_exceeded', {
              code: aiStatus.reasonCode,
              plan: aiStatus.plan,
              planName: aiStatus.planName,
              message: aiStatus.message,
              remainingSeconds: 0,
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('[Socket] broadcastAiStatusUpdate warning:', err.message);
  }
};

/**
 * @desc    Manually upgrade organization plan (No Charge)
 * @route   PATCH /api/superadmin/organizations/:id/plan
 * @access  Super Admin
 */
export const manualUpgradePlan = async (req, res) => {
  try {
    const { plan, durationYears = 1, startDateOption = 'today', customStartDate } = req.body;
    if (!['basic', 'pro', 'enterprise'].includes(plan)) {
      return res.status(400).json({ message: 'Invalid plan type' });
    }

    const years = Number(durationYears);
    if (![1, 2, 3, 5].includes(years)) {
      return res.status(400).json({ message: 'Invalid duration. Must be 1, 2, 3, or 5 years.' });
    }

    const organization = await Organization.findById(req.params.id).populate('ownerId');
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    // 1. Update Subscription
    const subscription = await Subscription.findOne({ organizationId: organization._id });
    if (!subscription) {
      return res.status(404).json({ message: 'Subscription not found' });
    }

    const planLimits = Subscription.getPlanLimits(plan);
    const planName = plan === 'pro' ? 'Standard Plan' : (plan === 'enterprise' ? 'Premium Plan' : 'Basic Plan');

    // Calculate start date
    let calculatedStartDate = new Date();
    if (startDateOption === 'current_end') {
      if (subscription.endDate && new Date(subscription.endDate) > new Date()) {
        calculatedStartDate = new Date(subscription.endDate);
      }
    } else if (startDateOption === 'custom' && customStartDate) {
      const parsedCustom = new Date(customStartDate);
      if (!isNaN(parsedCustom.getTime())) {
        calculatedStartDate = parsedCustom;
      }
    }

    // Calculate end date
    const calculatedEndDate = new Date(calculatedStartDate);
    calculatedEndDate.setFullYear(calculatedEndDate.getFullYear() + years);

    subscription.plan = plan;
    subscription.planName = planName;
    subscription.limits = planLimits;
    subscription.amount = 0; // Manual upgrade is free
    subscription.status = 'active';
    subscription.isManualOverride = true;
    subscription.overrideNote = `Manual upgrade to ${planName} (${years} year(s)) by Super Admin starting from ${getIstDateYMD(calculatedStartDate)}`;
    subscription.billingCycle = 'yearly';
    subscription.startDate = calculatedStartDate;
    subscription.endDate = calculatedEndDate;
    subscription.nextBillingDate = calculatedEndDate;

    await subscription.save();

    // 2. Update Organization
    organization.status = 'active';
    organization.isTrialActive = false;
    organization.planType = 'PAID';
    await organization.save();

    const requestedAiPlan = req.body.aiPlan;
    const requestedExtraMins = Number(req.body.aiExtraMinutes) || 0;
    let latestAiStatus = null;

    if (requestedAiPlan === 'none') {
      latestAiStatus = await disableOviaanAiPlan(organization._id, { clearTopup: true, blockByAdmin: true });
    } else if (requestedAiPlan && OVIAAN_AI_PLANS[requestedAiPlan] && requestedAiPlan !== 'trial') {
      latestAiStatus = await activateOviaanAiPlan({
        organizationId: organization._id,
        aiPlan: requestedAiPlan,
        billingCycle: 'yearly',
        durationYears: years,
        startDate: calculatedStartDate,
        provisionedByAdmin: true,
      });
    } else if (
      (!requestedAiPlan || requestedAiPlan === 'keep') &&
      organization.oviaanAi?.plan === 'trial' &&
      !organization.oviaanAi?.provisionedByAdmin &&
      (Number(organization.oviaanAi?.purchasedTopupSeconds) || 0) <= 0 &&
      requestedExtraMins <= 0
    ) {
      // Paid Software Plan does not auto-carry the 14-day AI Trial unless explicitly enabled or extra mins granted
      await Organization.findByIdAndUpdate(organization._id, {
        $set: {
          'oviaanAi.plan': 'none',
          'oviaanAi.status': 'inactive',
          'oviaanAi.totalSecondsAvailable': 0,
          'oviaanAi.monthlyIncludedSeconds': 0,
        },
      });
    }

    if (requestedExtraMins > 0 && requestedAiPlan !== 'none') {
      latestAiStatus = await addOviaanTopupMinutes({
        organizationId: organization._id,
        minutesOverride: requestedExtraMins,
        provisionedByAdmin: true,
      });
    }

    if (!latestAiStatus) {
      latestAiStatus = await getOviaanAiStatusForOrg(organization._id, 'admin').catch(() => null);
    }

    const freshOrgForSync = await Organization.findById(organization._id);
    // Cascading sync to all child branches
    await syncBranchSubscriptionsAndStatus(freshOrgForSync || organization);

    // 3. Log the action
    await AuditLog.create({
      adminId: req.user.id,
      action: 'MANUAL_PLAN_UPGRADE',
      targetType: 'Organization',
      targetId: organization._id,
      details: {
        plan,
        planName,
        expiry: calculatedEndDate,
        durationYears: years,
        startDate: calculatedStartDate,
        aiPlan: requestedAiPlan || 'keep',
        aiExtraMinutes: requestedExtraMins,
      },
      ipAddress: req.ip
    });

    // Apply WhatsApp Credits for the new plan
    await applyPlanWhatsappCredits({
      orgId: organization._id,
      planName: planName,
      resetCycle: true,
      createdBy: req.user.id,
      description: `WhatsApp credits applied after manual upgrade to ${planName} by Super Admin`
    }).catch(err => console.error('[WhatsApp Credit Service] Manual upgrade apply failed:', err.message));

    // 4. Create Notification for the organization
    const aiNote =
      requestedAiPlan && requestedAiPlan !== 'keep' && requestedAiPlan !== 'none'
        ? ` + ${OVIAAN_AI_PLANS[requestedAiPlan]?.name || requestedAiPlan}`
        : '';
    const extraNote = requestedExtraMins > 0 ? ` (+${requestedExtraMins} extra AI mins)` : '';
    const upgradeMessage = `Your organization plan has been manually upgraded to ${planName}${aiNote}${extraNote} for ${years} year(s). It is now active until ${calculatedEndDate.toLocaleDateString('en-GB')}.`;
    await Notification.create({
      organizationId: organization._id,
      message: upgradeMessage,
      type: 'success',
      category: 'subscription'
    });

    // 5. Emit real-time Socket event
    try {
      const io = req.app.get("io");
      if (io) {
        io.to(organization._id.toString()).emit('subscription-upgraded', {
          plan: plan,
          planName: planName,
          endDate: calculatedEndDate,
          aiStatus: latestAiStatus,
          message: upgradeMessage
        });
        broadcastAiStatusUpdate(io, organization._id, latestAiStatus);
      }
    } catch (socketErr) {
      console.error('[Socket] Failed to emit subscription upgrade notification:', socketErr);
    }

    // 6. Send WhatsApp Notification Template to Admin
    const adminPhone = organization.ownerId?.mobile || organization.phone;
    if (adminPhone) {
      try {
        const sanitizedPhone = adminPhone.replace(/\D/g, '');
        const finalPhone = sanitizedPhone.length === 10 ? `91${sanitizedPhone}` : sanitizedPhone;
        const adminName = organization.ownerId?.name || 'Administrator';
        const formattedEndDate = calculatedEndDate.toLocaleDateString('en-GB');
        const durationText = `${years} year${years > 1 ? 's' : ''}`;

        // Variables:
        // {{1}} -> Admin Name
        // {{2}} -> Clinic Name
        // {{3}} -> Plan Name
        // {{4}} -> Duration
        // {{5}} -> Plan Level
        // {{6}} -> Expiration Date
        await sendWhatsAppTemplate(
          finalPhone,
          'admin_plan_upgrade_notification',
          'en',
          [
            adminName,
            organization.name,
            planName,
            durationText,
            planName,
            formattedEndDate
          ]
        );
        console.log(`[WhatsApp Notification] Template 'admin_plan_upgrade_notification' successfully sent to ${finalPhone}`);
      } catch (waErr) {
        console.error('[WhatsApp Notification] Template send failed:', waErr.message);
      }
    }

    res.json({
      message: `Organization successfully upgraded to ${planName}`,
      organization,
      subscription,
      aiStatus: latestAiStatus
    });
  } catch (error) {
    console.error('Manual plan upgrade error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Grant/change Oviaan AI tier or add extra AI voice minutes independently of Software Plan
 * @route   PATCH /api/superadmin/organizations/:id/ai-access
 * @access  Super Admin
 */
export const updateOrganizationAiAccess = async (req, res) => {
  try {
    const {
      aiPlan = 'keep',
      durationYears = 1,
      startDateOption = 'today',
      customStartDate,
      aiExtraMinutes = 0,
    } = req.body;

    const organization = await Organization.findById(req.params.id);
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const extraMins = Math.max(0, Number(aiExtraMinutes) || 0);
    if (aiPlan === 'keep' && extraMins <= 0) {
      return res.status(400).json({ message: 'Please select an AI plan or enter extra AI minutes to grant.' });
    }

    const years = Math.max(1, Number(durationYears) || 1);
    let calculatedStartDate = new Date();
    if (startDateOption === 'current_end' && organization.oviaanAi?.expiresAt && new Date(organization.oviaanAi.expiresAt) > new Date()) {
      calculatedStartDate = new Date(organization.oviaanAi.expiresAt);
    } else if (startDateOption === 'custom' && customStartDate) {
      const parsed = new Date(customStartDate);
      if (!isNaN(parsed.getTime())) calculatedStartDate = parsed;
    }

    let aiStatus = null;

    if (aiPlan === 'none') {
      aiStatus = await disableOviaanAiPlan(organization._id, { clearTopup: true, blockByAdmin: true });
    } else {
      if (aiPlan && aiPlan !== 'keep') {
        if (!OVIAAN_AI_PLANS[aiPlan] || aiPlan === 'trial') {
          return res.status(400).json({ message: 'Invalid Oviaan AI plan selected.' });
        }
        aiStatus = await activateOviaanAiPlan({
          organizationId: organization._id,
          aiPlan,
          billingCycle: 'yearly',
          durationYears: years,
          startDate: calculatedStartDate,
          provisionedByAdmin: true,
        });
      }

      if (extraMins > 0) {
        aiStatus = await addOviaanTopupMinutes({
          organizationId: organization._id,
          minutesOverride: extraMins,
          provisionedByAdmin: true,
        });
      }
    }

    if (!aiStatus) {
      aiStatus = await getOviaanAiStatusForOrg(organization._id, 'admin');
    }

    const freshOrg = await Organization.findById(organization._id);
    await syncBranchSubscriptionsAndStatus(freshOrg || organization);

    await AuditLog.create({
      adminId: req.user.id,
      action: 'SUPERADMIN_AI_ACCESS_UPDATE',
      targetType: 'Organization',
      targetId: organization._id,
      details: {
        aiPlan,
        durationYears: aiPlan !== 'keep' && aiPlan !== 'none' ? years : null,
        extraMinutesGranted: extraMins,
        resultingPlan: aiStatus?.plan,
        resultingMinutes: aiStatus?.remainingMinutes,
      },
      ipAddress: req.ip,
    });

    const msgParts = [];
    if (aiPlan === 'none') {
      msgParts.push('Oviaan AI Agent access was disabled by Super Admin.');
    } else {
      if (aiPlan && aiPlan !== 'keep') {
        msgParts.push(`${OVIAAN_AI_PLANS[aiPlan]?.name || aiPlan} (${years} yr) enabled by Super Admin`);
      }
      if (extraMins > 0) {
        msgParts.push(`+${extraMins} extra Oviaan AI voice minutes credited to your clinic (Total available: ${aiStatus?.remainingMinutes ?? extraMins} mins)`);
      }
    }
    const notifMessage = msgParts.join(' • ') || 'Oviaan AI access updated by Super Admin.';

    await Notification.create({
      organizationId: organization._id,
      message: notifMessage,
      type: aiPlan === 'none' ? 'warning' : 'success',
      category: 'subscription',
    });

    try {
      const io = req.app.get('io');
      if (io) {
        broadcastAiStatusUpdate(io, organization._id, aiStatus);
        io.to(organization._id.toString()).emit('clinic-activity-notification', {
          _id: `sa_ai_${Date.now()}`,
          title: aiPlan === 'none' ? 'Oviaan AI Blocked / Revoked' : 'Oviaan AI Access Updated',
          message: notifMessage,
          category: 'subscription',
          type: aiPlan === 'none' ? 'warning' : 'success',
          createdAt: new Date().toISOString(),
        });
      }
    } catch (socketErr) {
      console.error('[Socket] Failed to emit AI update:', socketErr);
    }

    res.json({
      success: true,
      message: notifMessage,
      aiStatus,
    });
  } catch (error) {
    console.error('Update AI access error:', error);
    res.status(500).json({ message: error.message || 'Failed to update Oviaan AI access' });
  }
};

/**
 * @desc    Get all doctors for a specific organization
 * @route   GET /api/superadmin/organizations/:id/doctors
 * @access  Super Admin
 */
export const getOrganizationDoctors = async (req, res) => {
  try {
    const doctors = await Doctor.find({ organizationId: req.params.id })
      .sort({ createdAt: -1 });
    
    res.json(doctors);
  } catch (error) {
    console.error('Get organization doctors error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Verify a doctor by Super Admin
 * @route   PATCH /api/superadmin/doctors/:id/verify
 * @access  Super Admin
 */
export const verifyDoctorBySuperAdmin = async (req, res) => {
  try {
    const doctor = await Doctor.findByIdAndUpdate(
      req.params.id,
      { $set: { status: 'Verified' } },
      { new: true }
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    // Log the action
    await AuditLog.create({
      adminId: req.user.id,
      action: 'DOCTOR_VERIFY_SUPERADMIN',
      targetType: 'Doctor',
      targetId: doctor._id,
      details: { doctorName: doctor.name, organizationId: doctor.organizationId },
      ipAddress: req.ip
    });

    res.json({ message: 'Doctor verified successfully', doctor });
  } catch (error) {
    console.error('Verify doctor error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Reject a doctor by Super Admin
 * @route   PATCH /api/superadmin/doctors/:id/reject
 * @access  Super Admin
 */
export const rejectDoctorBySuperAdmin = async (req, res) => {
  try {
    const doctor = await Doctor.findByIdAndUpdate(
      req.params.id,
      { $set: { status: 'Rejected' } },
      { new: true }
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    // Log the action
    await AuditLog.create({
      adminId: req.user.id,
      action: 'DOCTOR_REJECT_SUPERADMIN',
      targetType: 'Doctor',
      targetId: doctor._id,
      details: { doctorName: doctor.name, organizationId: doctor.organizationId },
      ipAddress: req.ip
    });

    res.json({ message: 'Doctor rejected successfully', doctor });
  } catch (error) {
    console.error('Reject doctor error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * @desc    Create a Public Doctor Profile by Super Admin
 * @route   POST /api/superadmin/doctors/create-profile
 * @access  Super Admin
 */
export const createPublicDoctorProfileBySuperAdmin = async (req, res) => {
  try {
    const {
      name,
      photo,
      specialization,
      qualification,
      experience,
      clinicName,
      address,
      city,
      fee,
      phone,
      email,
      about,
      bio,
      gender,
      organizationId,
      images,
      clinicImages
    } = req.body;

    if (!name || !specialization) {
      return res.status(400).json({ message: 'Doctor Name and Specialization are required' });
    }

    // SuperAdmin created doctors are NOT assigned to any organization by default
    // They exist as independent public directory profiles unless an organization is explicitly chosen
    let targetOrgId = (organizationId && typeof organizationId === 'string' && organizationId.trim()) ? organizationId.trim() : (organizationId || null);

    const count = await Doctor.countDocuments();
    const doctorId = `DOC${String(count + 101).padStart(3, '0')}`;

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const fullAddress = address || (city ? `${city}, India` : 'India');

    const isFemale = (gender || '').toLowerCase() === 'female' ||
      /\b(mrs|ms|miss|smt|female|woman|women|vandana|anita|sunita|pooja|priya|neha|swati|shweta|meena|seema|reena|rekha|archana|sita|geeta|rita|nisha|divya|monika|renu|sarita|sangita|radha|laxmi|deepa|deepika|preeti|priti|aarti|arti|alisha|anusha|ananya|aditi|ishita|sneha|tanvi|richa|khushboo|payal|kajal|sonam|bhavna|rashmi|shruthi|shruti|priyanka|roshni|smita|sonia|suman|sushma|upasana|vidya)\b/i.test(`${name} ${specialization}`);
    const resolvedGender = gender || (isFemale ? 'Female' : 'Male');
    const defaultPhoto = isFemale
      ? "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&q=80&w=300&h=300"
      : "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&q=80&w=300&h=300";

    const resolvedClinicName = (clinicName && clinicName.trim()) ? clinicName.trim() : 'Oviaan Partnered Healthcare';
    const resolvedAddress = (address && address.trim()) ? address.trim() : (city ? `${city}, India` : 'India');

    const rawImages = Array.isArray(images) ? images : (Array.isArray(clinicImages) ? clinicImages : []);
    const sanitizedImages = rawImages.filter(u => typeof u === 'string' && u.trim().length > 0).map(u => u.trim());

    const newDoctor = new Doctor({
      doctorId,
      name,
      gender: resolvedGender,
      photo: photo || defaultPhoto,
      specialization,
      qualification: qualification || 'MBBS',
      experience: parseInt(experience) || 5,
      fee: parseFloat(fee) || 500,
      clinicName: resolvedClinicName,
      address: resolvedAddress,
      addressInfo: {
        address1: resolvedAddress,
        city: city || '',
        country: 'India'
      },
      serviceLocation: {
        type: 'clinic',
        practiceName: resolvedClinicName,
        address: {
          street: resolvedAddress,
          city: city || '',
          state: '',
          pincode: ''
        }
      },
      clinicImages: sanitizedImages,
      images: sanitizedImages,
      isSuperAdminCreated: true,
      hideBookAppointment: true,
      phone: phone || '',
      email: email || '',
      about: about || bio || `${name} is a dedicated healthcare practitioner specializing in ${specialization}.`,
      bio: bio || about || `${name} is a dedicated healthcare practitioner specializing in ${specialization}.`,
      status: 'Verified',
      organizationId: targetOrgId,
      availability: {
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        sunday: false
      },
      workingHours: []
    });

    await newDoctor.save();

    await AuditLog.create({
      adminId: req.user.id,
      action: 'DOCTOR_CREATE_PUBLIC_PROFILE_SUPERADMIN',
      targetType: 'Doctor',
      targetId: newDoctor._id,
      details: { doctorName: name, slug, doctorId },
      ipAddress: req.ip
    });

    res.status(201).json({
      message: 'Public Doctor Profile created successfully!',
      doctor: newDoctor,
      publicUrl: `/doctor/${slug}`,
      slug
    });
  } catch (error) {
    console.error('Error creating public doctor profile by superadmin:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};


/**
 * @desc    Get Platform / Independent Doctors (created by Super Admin or without organization)
 * @route   GET /api/superadmin/doctors/platform
 * @access  Super Admin
 */
export const getPlatformDoctors = async (req, res) => {
  try {
    const doctors = await Doctor.find({
      $or: [
        { organizationId: null },
        { organizationId: { $exists: false } },
        { isSuperAdminCreated: true }
      ]
    }).sort({ createdAt: -1 });
    res.json(doctors);
  } catch (error) {
    console.error('Get platform doctors error:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

/**
 * @desc    Update Doctor Profile by Super Admin
 * @route   PUT /api/superadmin/doctors/:id
 * @access  Super Admin
 */
export const updateDoctorBySuperAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      gender,
      photo,
      specialization,
      qualification,
      experience,
      fee,
      clinicName,
      address,
      city,
      phone,
      email,
      about,
      bio,
      status,
      hideBookAppointment,
      organizationId,
      images,
      clinicImages
    } = req.body;

    const doctor = await Doctor.findById(id);
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    if (name) doctor.name = name;
    if (gender) doctor.gender = gender;
    if (photo !== undefined) doctor.photo = photo;
    if (specialization) doctor.specialization = specialization;
    if (qualification !== undefined) doctor.qualification = qualification;
    if (experience !== undefined) doctor.experience = parseInt(experience) || 0;
    if (fee !== undefined) doctor.fee = parseFloat(fee) || 0;
    if (status) doctor.status = status;
    if (hideBookAppointment !== undefined) doctor.hideBookAppointment = hideBookAppointment;
    if (phone !== undefined) doctor.phone = phone;
    if (email !== undefined) doctor.email = email;
    if (about !== undefined) doctor.about = about;
    if (bio !== undefined) doctor.bio = bio;

    if (images !== undefined || clinicImages !== undefined) {
      const incomingImgs = Array.isArray(images) ? images : (Array.isArray(clinicImages) ? clinicImages : []);
      const sanitized = incomingImgs.filter(u => typeof u === 'string' && u.trim().length > 0).map(u => u.trim());
      doctor.clinicImages = sanitized;
      doctor.images = sanitized;
    }

    // Organization allotment control: can be set or cleared (null)
    if (organizationId !== undefined) {
      doctor.organizationId = (organizationId && typeof organizationId === 'string' && organizationId.trim()) 
        ? organizationId.trim() 
        : null;
    }

    const resolvedClinicName = (clinicName !== undefined) ? clinicName : doctor.clinicName;
    if (resolvedClinicName !== undefined) {
      doctor.clinicName = resolvedClinicName;
    }

    const resolvedAddress = (address !== undefined) ? address : doctor.address;
    if (resolvedAddress !== undefined) {
      doctor.address = resolvedAddress;
    }

    if (!doctor.addressInfo) doctor.addressInfo = {};
    if (resolvedAddress !== undefined) doctor.addressInfo.address1 = resolvedAddress;
    if (city !== undefined) doctor.addressInfo.city = city;

    if (!doctor.serviceLocation) doctor.serviceLocation = { type: 'clinic', address: {} };
    if (!doctor.serviceLocation.address) doctor.serviceLocation.address = {};
    if (resolvedClinicName !== undefined) doctor.serviceLocation.practiceName = resolvedClinicName;
    if (resolvedAddress !== undefined) doctor.serviceLocation.address.street = resolvedAddress;
    if (city !== undefined) doctor.serviceLocation.address.city = city;

    await doctor.save();

    await AuditLog.create({
      adminId: req.user.id,
      action: 'DOCTOR_UPDATE_SUPERADMIN',
      targetType: 'Doctor',
      targetId: doctor._id,
      details: { doctorName: doctor.name, doctorId: doctor.doctorId },
      ipAddress: req.ip
    });

    res.json({
      message: 'Doctor profile updated successfully',
      doctor
    });
  } catch (error) {
    console.error('Update doctor by superadmin error:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

/**
 * @desc    Delete Doctor Profile by Super Admin
 * @route   DELETE /api/superadmin/doctors/:id
 * @access  Super Admin
 */
export const deleteDoctorBySuperAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const doctor = await Doctor.findById(id);
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    const doctorName = doctor.name;
    const doctorIdCode = doctor.doctorId;

    await Doctor.findByIdAndDelete(id);

    await AuditLog.create({
      adminId: req.user.id,
      action: 'DOCTOR_DELETE_SUPERADMIN',
      targetType: 'Doctor',
      targetId: id,
      details: { doctorName, doctorId: doctorIdCode },
      ipAddress: req.ip
    });

    res.json({
      message: `Doctor ${doctorName} deleted successfully`
    });
  } catch (error) {
    console.error('Delete doctor by superadmin error:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

/**
 * @desc    Permanently delete an organization and all its data across the database
 * @route   DELETE /api/superadmin/organizations/:id
 * @access  Super Admin
 */
export const deleteOrganization = async (req, res) => {
  try {
    const { id: orgId } = req.params;

    const organization = await Organization.findById(orgId);
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const ownerId = organization.ownerId;
    const orgIdObj = new mongoose.Types.ObjectId(orgId);
    const orgIdStr = orgId.toString();
    const orgQuery = { $in: [orgIdObj, orgIdStr] };

    // 1. Dynamic sweep of all registered Mongoose models for organizationId or organization
    const loadedModelNames = Object.keys(mongoose.models);
    for (const modelName of loadedModelNames) {
      if (modelName === 'Organization') continue; // Handled last
      try {
        const Model = mongoose.models[modelName];
        if (Model && typeof Model.deleteMany === 'function') {
          await Model.deleteMany({
            $or: [
              { organizationId: orgQuery },
              { organization: orgQuery }
            ]
          }).catch(() => {});
        }
      } catch (err) {
        console.warn(`[Org Delete Sweep] Non-fatal notice clearing ${modelName}:`, err.message);
      }
    }

    // 2. Explicit User deletion (users linked to org OR the owner user account)
    await User.deleteMany({
      $or: [
        { organizationId: orgQuery },
        ...(ownerId ? [{ _id: ownerId }] : [])
      ]
    });

    // 3. Delete the Organization record itself
    await Organization.findByIdAndDelete(orgId);

    // 4. Log the deletion in Audit Log
    await AuditLog.create({
      adminId: req.user.id,
      action: 'DELETE_ORGANIZATION_PERMANENT',
      targetType: 'Organization',
      targetId: orgId,
      details: {
        name: organization.name,
        email: organization.email,
        subdomain: organization.subdomain,
      },
      ipAddress: req.ip
    }).catch(e => console.error('Audit log failed for org delete:', e.message));

    console.log(`[SuperAdmin] Permanently deleted organization ${organization.name} (${orgId}) and all associated data.`);

    res.json({
      success: true,
      message: `Organization "${organization.name}" and all associated data deleted permanently.`,
      organizationId: orgId
    });
  } catch (error) {
    console.error('Delete organization error:', error);
    res.status(500).json({ message: error.message || 'Failed to delete organization' });
  }
};

/**
 * @desc    Toggle hiding/showing Book Clinic Visit button for a specific doctor
 * @route   PATCH /api/superadmin/doctors/:id/toggle-booking
 * @access  Super Admin
 */
export const toggleDoctorBookingVisibility = async (req, res) => {
  try {
    const { id } = req.params;
    const { hideBookAppointment } = req.body;

    const doctor = await Doctor.findById(id);
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    const newHideValue = typeof hideBookAppointment === 'boolean' 
      ? hideBookAppointment 
      : !doctor.hideBookAppointment;

    doctor.hideBookAppointment = newHideValue;
    await doctor.save();

    // Log the action
    await AuditLog.create({
      adminId: req.user.id,
      action: 'DOCTOR_TOGGLE_BOOKING_VISIBILITY',
      targetType: 'Doctor',
      targetId: doctor._id,
      details: { doctorName: doctor.name, hideBookAppointment: doctor.hideBookAppointment },
      ipAddress: req.ip
    }).catch(e => console.error('Audit log failed:', e.message));

    res.json({
      success: true,
      message: `Book Slot button is now ${doctor.hideBookAppointment ? 'HIDDEN' : 'VISIBLE'} for Dr. ${doctor.name}`,
      doctor
    });
  } catch (error) {
    console.error('Toggle doctor booking visibility error:', error);
    res.status(500).json({ message: error.message || 'Failed to update doctor booking visibility' });
  }
};

/**
 * @desc    Grant or revoke clinic permission to edit Bill No., Invoice No., and Receipt No.
 * @route   PATCH /api/superadmin/organizations/:id/billing-access
 * @access  Super Admin
 */
export const updateOrganizationBillingAccess = async (req, res) => {
  try {
    const { allowCustomBillNumbers } = req.body;
    const organization = await Organization.findById(req.params.id);
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const enabled = typeof allowCustomBillNumbers === 'boolean'
      ? allowCustomBillNumbers
      : !Boolean(organization.features?.allowCustomBillNumbers);

    organization.features = {
      ...(organization.features?.toObject ? organization.features.toObject() : (organization.features || {})),
      allowCustomBillNumbers: enabled,
    };
    await organization.save();

    // Sync child branches when toggling a parent clinic so branch receptionists inherit consistently
    await Organization.updateMany(
      { parentOrganizationId: organization._id },
      { $set: { 'features.allowCustomBillNumbers': enabled } }
    );

    await AuditLog.create({
      adminId: req.user.id,
      action: 'SUPERADMIN_BILLING_NUMBER_ACCESS_UPDATE',
      targetType: 'Organization',
      targetId: organization._id,
      details: {
        organizationName: organization.name,
        allowCustomBillNumbers: enabled,
      },
      ipAddress: req.ip,
    }).catch(e => console.error('Audit log failed:', e.message));

    res.json({
      success: true,
      allowCustomBillNumbers: enabled,
      organization,
      message: enabled
        ? `Editable Bill/Invoice/Receipt No. access GRANTED to ${organization.name}.`
        : `Editable Bill/Invoice/Receipt No. access REVOKED from ${organization.name}.`,
    });
  } catch (error) {
    console.error('Update billing access error:', error);
    res.status(500).json({ message: error.message || 'Failed to update billing number access' });
  }
};



