import express from 'express';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth.js';
import {
  getDashboard,
  getOrganizations,
  getOrganizationsWithCredentials,
  getSubscriptions,
  getRevenue,
  updateOrganizationStatus,
  overrideSubscription,
  getSystemHealth,
  getAuditLogs,
  impersonateUser,
  getPharmacies,
  createPharmacy,
  updatePharmacyStatus,
  updateTrialPeriod,
  manualUpgradePlan,
  updateOrganizationAiAccess,
  updateOrganizationBillingAccess,
  getOrganizationDoctors,
  verifyDoctorBySuperAdmin,
  rejectDoctorBySuperAdmin,
  getOrganizationStats,
  createPublicDoctorProfileBySuperAdmin,
  deleteOrganization,
  toggleDoctorBookingVisibility,
  getPlatformDoctors,
  updateDoctorBySuperAdmin,
  deleteDoctorBySuperAdmin,
} from '../controllers/superAdminController.js';

const router = express.Router();

import {
  getSuperAdminCommunityUsers,
  toggleBlockCommunityUser
} from '../controllers/communityController.js';

import {
  registerPharmacy,
  approvePharmacy
} from '../controllers/superAdminController.js';
import { createRateLimiter } from '../utils/securityHelpers.js';

const publicPharmacyRegLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'pharmacy-public-reg',
});

/**
 * @route   POST /api/superadmin/pharmacies/public-register
 * @desc    Public pharmacy self-registration
 * @access  Public
 */
router.post('/pharmacies/public-register', publicPharmacyRegLimiter, registerPharmacy);

// Protected routes require superadmin authentication
router.use(authenticateToken);
router.use(requireSuperAdmin);

/**
 * @route   GET /api/superadmin/dashboard
 * @desc    Get super admin dashboard statistics
 * @access  Super Admin
 */
router.get('/dashboard', getDashboard);

router.get('/organizations', getOrganizations);

/**
 * @route   GET /api/superadmin/organizations/stats
 * @desc    Get organization statistics for filters
 * @access  Super Admin
 */
router.get('/organizations/stats', getOrganizationStats);

/**
 * @route   GET /api/superadmin/organizations/all-with-credentials
 * @desc    Get all organizations with owner credentials (including plain password)
 * @access  Super Admin
 */
router.get('/organizations/all-with-credentials', getOrganizationsWithCredentials);

/**
 * @route   GET /api/superadmin/subscriptions
 * @desc    Get all subscriptions
 * @access  Super Admin
 */
router.get('/subscriptions', getSubscriptions);

/**
 * @route   GET /api/superadmin/revenue
 * @desc    Get revenue analytics
 * @access  Super Admin
 */
router.get('/revenue', getRevenue);

/**
 * @route   PATCH /api/superadmin/organizations/:id/status
 * @desc    Update organization status
 * @access  Super Admin
 */
router.patch('/organizations/:id/status', updateOrganizationStatus);

/**
 * @route   DELETE /api/superadmin/organizations/:id
 * @desc    Permanently delete an organization and all its data
 * @access  Super Admin
 */
router.delete('/organizations/:id', deleteOrganization);

/**
 * @route   PATCH /api/superadmin/organizations/:id/trial
 * @desc    Update organization trial period
 * @access  Super Admin
 */
router.patch('/organizations/:id/trial', updateTrialPeriod);
/**
 * @route   PATCH /api/superadmin/organizations/:id/plan
 * @desc    Manually upgrade organization plan (No Charge)
 * @access  Super Admin
 */
router.patch('/organizations/:id/plan', manualUpgradePlan);

/**
 * @route   PATCH /api/superadmin/organizations/:id/ai-access
 * @desc    Grant/change Oviaan AI tier or add extra AI minutes without altering software plan
 * @access  Super Admin
 */
router.patch('/organizations/:id/ai-access', updateOrganizationAiAccess);

/**
 * @route   PATCH /api/superadmin/organizations/:id/billing-access
 * @desc    Grant or revoke clinic permission to edit Bill No., Invoice No., and Receipt No.
 * @access  Super Admin
 */
router.patch('/organizations/:id/billing-access', updateOrganizationBillingAccess);

/**
 * @route   PUT /api/superadmin/organizations/:orgId/subscription/override
 * @desc    Manual subscription override
 * @access  Super Admin
 */
router.put('/organizations/:orgId/subscription/override', overrideSubscription);

/**
 * @route   GET /api/superadmin/health
 * @desc    Get system health metrics
 * @access  Super Admin
 */
router.get('/health', getSystemHealth);

/**
 * @route   GET /api/superadmin/audit-logs
 * @desc    Get administrative audit logs
 * @access  Super Admin
 */
router.get('/audit-logs', getAuditLogs);

/**
 * @route   POST /api/superadmin/impersonate/:userId
 * @desc    Start shadow mode (user impersonation)
 * @access  Super Admin
 */
router.post('/impersonate/:userId', impersonateUser);

/**
 * @route   GET /api/superadmin/pharmacies
 * @desc    Get all pharmacies
 * @access  Super Admin
 */
router.get('/pharmacies', getPharmacies);

/**
 * @route   POST /api/superadmin/pharmacies
 * @desc    Onboard a new pharmacy
 * @access  Super Admin
 */
router.post('/pharmacies', createPharmacy);

/**
 * @route   PATCH /api/superadmin/pharmacies/:id/status
 * @desc    Update pharmacy status
 * @access  Super Admin
 */
router.patch('/pharmacies/:id/status', updatePharmacyStatus);

/**
 * @route   POST /api/superadmin/pharmacies/:id/approve
 * @desc    Approve pharmacy and create owner account
 * @access  Super Admin
 */
router.post('/pharmacies/:id/approve', approvePharmacy);

/**
 * @route   GET /api/superadmin/organizations/:id/doctors
 * @desc    Get all doctors for a specific organization
 * @access  Super Admin
 */
router.get('/organizations/:id/doctors', getOrganizationDoctors);

/**
 * @route   PATCH /api/superadmin/doctors/:id/verify
 * @desc    Verify a doctor
 * @access  Super Admin
 */
router.patch('/doctors/:id/verify', verifyDoctorBySuperAdmin);

/**
 * @route   PATCH /api/superadmin/doctors/:id/reject
 * @desc    Reject a doctor
 * @access  Super Admin
 */
router.patch('/doctors/:id/reject', rejectDoctorBySuperAdmin);

/**
 * @route   POST /api/superadmin/doctors/create-profile
 * @desc    Create a Public Doctor Profile by Super Admin
 * @access  Super Admin
 */
router.post('/doctors/create-profile', createPublicDoctorProfileBySuperAdmin);

/**
 * @route   PATCH /api/superadmin/doctors/:id/toggle-booking
 * @desc    Toggle hiding/showing Book Clinic Visit button for a doctor
 * @access  Super Admin
 */
router.patch('/doctors/:id/toggle-booking', toggleDoctorBookingVisibility);


/**
 * @route   GET /api/superadmin/doctors/platform
 * @desc    Get all platform / directory doctors (unassigned or created by superadmin)
 * @access  Super Admin
 */
router.get('/doctors/platform', getPlatformDoctors);

/**
 * @route   PUT /api/superadmin/doctors/:id
 * @desc    Update doctor profile by Super Admin
 * @access  Super Admin
 */
router.put('/doctors/:id', updateDoctorBySuperAdmin);

/**
 * @route   DELETE /api/superadmin/doctors/:id
 * @desc    Permanently delete doctor profile by Super Admin
 * @access  Super Admin
 */
router.delete('/doctors/:id', deleteDoctorBySuperAdmin);

/**
 * @route   GET /api/superadmin/community-users
 * @desc    Get Community users directory (privacy-first: only user metadata, never questions)
 * @access  Super Admin
 */
router.get('/community-users', getSuperAdminCommunityUsers);

/**
 * @route   PATCH /api/superadmin/community-users/:id/block
 * @desc    Toggle block status of a community user
 * @access  Super Admin
 */
router.patch('/community-users/:id/block', toggleBlockCommunityUser);

export default router;
