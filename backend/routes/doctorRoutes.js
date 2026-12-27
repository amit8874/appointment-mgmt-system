import express from 'express';
import { authenticateToken, requireAdmin, requireAdminOrDoctor, requireAdminOrReceptionist, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { createRateLimiter } from '../utils/securityHelpers.js';
import {
  getGlobalPublicDoctors,
  getPublicDoctors,
  getDoctorSlots,
  getDoctor,
  getAllDoctors,
  getDoctorCount,
  createDoctor,
  updateDoctor,
  deleteDoctor,
  verifyDoctor,
  rejectDoctor,
  getSearchSuggestions,
  getDoctorAvailabilitySummary,
  getPublicDoctorCheckoutDetails,
  updateAvailabilityOverride,
  removeAvailabilityOverride,
  getDoctorReviews,
  addDoctorReview,
  getDoctorProfileMe,
  updateDoctorProfileMe,
  getPublicDoctorProfile,
  matchDirectoryDoctor
} from '../controllers/doctorController.js';

const router = express.Router();

const publicDirectoryLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: 'public-doctors',
});

// GET /api/doctors/public/search - Search all doctors across organizations (Public)
router.get('/public/search', publicDirectoryLimiter, getGlobalPublicDoctors);

// GET /api/doctors/directory/match - Match directory profile for onboarding recommendation (Public)
router.get('/directory/match', matchDirectoryDoctor);


// GET /api/doctors/public/suggestions - Get search suggestions (Public)
router.get('/public/suggestions', getSearchSuggestions);

// GET /api/doctors/:id/availability-summary - Get availability summary for the next 7 days
router.get('/:id/availability-summary', getDoctorAvailabilitySummary);

// GET /api/doctors/:id/reviews - Get all reviews for a specific doctor
router.get('/:id/reviews', getDoctorReviews);

// GET /api/doctors/public/checkout-details/:id - Get doctor & clinic info for checkout (Public)
router.get('/public/checkout-details/:id', getPublicDoctorCheckoutDetails);

// GET /api/doctors/public/profile/:id - Get a single doctor profile (Public)
router.get('/public/profile/:id', getPublicDoctorProfile);




// POST /api/doctors/:id/reviews - Add a review for a doctor (Requires Auth)
router.post('/:id/reviews', authenticateToken, addDoctorReview);

// GET /api/doctors/public/:organizationId - Get all doctors for a specific org (Public)
router.get('/public/:organizationId', getPublicDoctors);

// GET /api/doctors/:id/slots?date=YYYY-MM-DD - Get available slots for a doctor on a specific date (Public)
router.get('/:id/slots', getDoctorSlots);

// Apply authentication and tenant middleware to all OTHER routes
router.use(authenticateToken);
router.use(requireTenant);

// GET /api/doctors - Get all doctors (authenticated clinic staff)
router.get('/', requireAdminOrReceptionistOrDoctor, getAllDoctors);

// GET /api/doctors/count - Get doctor count (authenticated clinic staff)
router.get('/count', requireAdminOrReceptionistOrDoctor, getDoctorCount);

// POST /api/doctors - Add a new doctor
router.post('/', requireAdminOrReceptionist, createDoctor);

// GET /api/doctors/profile/me - Get current doctor profile
router.get('/profile/me', requireAdminOrDoctor, getDoctorProfileMe);

// PUT /api/doctors/profile/me - Update current doctor profile
router.put('/profile/me', requireAdminOrDoctor, updateDoctorProfileMe);

// GET /api/doctors/:id - Get a single doctor by _id or doctorId
router.get("/:id", requireAdminOrReceptionistOrDoctor, getDoctor);

// PUT /api/doctors/:id - Update a doctor
router.put('/:id', requireAdminOrReceptionistOrDoctor, updateDoctor);

// DELETE /api/doctors/:id - Delete a doctor
router.delete('/:id', requireAdmin, deleteDoctor);

// PATCH /api/doctors/:id/verify - Verify a doctor
router.patch('/:id/verify', requireAdmin, verifyDoctor);

// PATCH /api/doctors/:id/reject - Reject a doctor
router.patch('/:id/reject', requireAdmin, rejectDoctor);

// POST /api/doctors/:id/availability-override - Update availability override
router.post('/:id/availability-override', requireAdminOrReceptionist, updateAvailabilityOverride);

// DELETE /api/doctors/:id/availability-override - Remove availability override
router.delete('/:id/availability-override', requireAdminOrReceptionist, removeAvailabilityOverride);

export default router;
