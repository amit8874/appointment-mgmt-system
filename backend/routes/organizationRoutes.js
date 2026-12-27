import express from 'express';
import { authenticateToken, requireAdmin, requireAdminOrReceptionistOrDoctor, requireSuperAdmin, requireOrgAdmin } from '../middleware/auth.js';
import { requireTenant, loadTenant } from '../middleware/tenant.js';
import { createRateLimiter } from '../utils/securityHelpers.js';
import {
  registerOrganization,
  getPublicOrganizations,
  getOrganizations,
  getCurrentOrganization,
  getOrganization,
  updateOrganization,
  updateOrganizationStatus,
  getOrganizationStats,
  getTrialStatus,
  dismissResetNotification,
  verifyRegistrationOTP,
  resendRegistrationOTP,
  createBranchOrganization,
  getOnboardingStatus,
  addOnboardingLocation,
  updateOnboardingLocation,
  deleteOnboardingLocation,
  updateOnboardingStep,
  updateTeamSettings,
  sendTeamInvites,
  updateTeamMemberProfile,
  deleteTeamMemberProfile,
  getCalendarStatuses,
  updateCalendarStatuses
} from '../controllers/organizationController.js';
import { deleteOrganization } from '../controllers/superAdminController.js';

const router = express.Router();

/**
 * @route   POST /api/organizations
 * @desc    Register a new organization (onboarding)
 * @access  Public (for registration)
 */
const orgPublicLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: 'org-register-otp',
  message: 'Too many registration or OTP requests. Please wait 15 minutes and try again.',
});

router.post('/', orgPublicLimiter, registerOrganization);
router.post('/verify-otp', orgPublicLimiter, verifyRegistrationOTP);
router.post('/resend-otp', orgPublicLimiter, resendRegistrationOTP);
router.post('/create-branch', authenticateToken, requireOrgAdmin, createBranchOrganization);

// Practice onboarding & locations (must be mounted before /:id)
router.get('/onboarding', authenticateToken, requireTenant, requireAdminOrReceptionistOrDoctor, getOnboardingStatus);
router.post('/onboarding/locations', authenticateToken, requireTenant, requireAdmin, addOnboardingLocation);
router.put('/onboarding/locations/:locationId', authenticateToken, requireTenant, requireAdmin, updateOnboardingLocation);
router.delete('/onboarding/locations/:locationId', authenticateToken, requireTenant, requireAdmin, deleteOnboardingLocation);
router.patch('/onboarding/step', authenticateToken, requireTenant, requireAdmin, updateOnboardingStep);
router.put('/onboarding/team-settings', authenticateToken, requireTenant, requireAdmin, updateTeamSettings);
router.post('/onboarding/team-invite', authenticateToken, requireTenant, requireAdmin, sendTeamInvites);
router.put('/onboarding/team-members/:memberType/:memberId', authenticateToken, requireTenant, requireAdmin, updateTeamMemberProfile);
router.delete('/onboarding/team-members/:memberType/:memberId', authenticateToken, requireTenant, requireAdmin, deleteTeamMemberProfile);

// Per-organization customizable calendar statuses & colors (mounted before /:id)
router.get('/calendar-statuses', authenticateToken, requireTenant, getCalendarStatuses);
router.put('/calendar-statuses', authenticateToken, requireTenant, requireAdmin, updateCalendarStatuses);

/**
 * @route   GET /api/organizations/public
 * @desc    Get all active organizations (Public)
 * @access  Public
 */
router.get('/public', getPublicOrganizations);

/**
 * @route   GET /api/organizations
 * @desc    Get all organizations (Super Admin only)
 * @access  Super Admin
 */
router.get('/', authenticateToken, requireSuperAdmin, getOrganizations);

// Active clinic shortcut (must be mounted before /:id)
router.get('/current', authenticateToken, requireTenant, loadTenant, getCurrentOrganization);

/**
 * @route   GET /api/organizations/:id
 * @desc    Get organization by ID
 * @access  Super Admin or Organization Admin
 */
router.get('/:id', authenticateToken, requireTenant, loadTenant, getOrganization);

router.put('/:id', authenticateToken, requireTenant, loadTenant, requireAdmin, updateOrganization);

/**
 * @route   PATCH /api/organizations/:id/status
 * @desc    Update organization status (Super Admin only)
 * @access  Super Admin
 */
router.patch('/:id/status', authenticateToken, requireSuperAdmin, updateOrganizationStatus);

/**
 * @route   DELETE /api/organizations/:id
 * @desc    Permanently delete organization (Super Admin only)
 * @access  Super Admin
 */
router.delete('/:id', authenticateToken, requireSuperAdmin, deleteOrganization);

/**
 * @route   GET /api/organizations/:id/stats
 * @desc    Get organization statistics
 * @access  Super Admin or Organization Admin
 */
router.get('/:id/stats', authenticateToken, requireTenant, loadTenant, requireAdminOrReceptionistOrDoctor, getOrganizationStats);

router.get('/:id/trial-status', authenticateToken, requireTenant, loadTenant, getTrialStatus);

router.patch('/:id/dismiss-reset-notification', authenticateToken, requireTenant, loadTenant, requireAdmin, dismissResetNotification);


export default router;
