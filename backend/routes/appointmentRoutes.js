import express from 'express';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import { createRateLimiter } from '../utils/securityHelpers.js';
import {
  getDoctorAppointments,
  getPatientSummary,
  bookPatientAppointment,
  getPatientAppointments,
  getPatientTenantAppointments,
  getAllAppointments,
  bookAppointment,
  updateAppointmentStatus,
  updateAppointment,
  deleteAppointment,
  getAvailableSlots,
  getStatsToday,
  getTodayAppointments,
  patchAppointmentStatus,
  patchReschedule,
  deleteAppointmentV2,
  bookPublicAppointment,
  cancelPublicAppointment,
  updateVisitNotes,
  sendWhatsAppOTP,
  verifyWhatsAppOTP,
  bookWalkInAppointment
} from '../controllers/appointmentController.js';

import { parseIntakeTranscript, processInteractiveIntake } from '../controllers/aiIntakeController.js';

const router = express.Router();

const publicAppointmentLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: 'public-appt',
  message: 'Too many appointment requests. Please wait a few minutes before trying again.',
});

// Get all appointments for a specific doctor (tenant staff only)
router.get('/doctor-appointments/:doctorId', authenticateToken, requireTenant, requireAdminOrReceptionistOrDoctor, getDoctorAppointments);

// Parse AI Voice Intake transcript (clinic staff only)
router.post('/parse-intake', authenticateToken, requireTenant, requireAdminOrReceptionistOrDoctor, parseIntakeTranscript);

// Parse AI Voice Intake transcript (Interactive conversational - clinic staff only)
router.post('/intake-chat', authenticateToken, requireTenant, requireAdminOrReceptionistOrDoctor, processInteractiveIntake);

// Get all appointments for a patient (ownership verified in controller)
router.get('/patient/:patientId/summary', authenticateToken, getPatientSummary);

// Book new appointment dynamically (patient self or clinic staff; payment status verified in controller)
router.post('/book-patient', authenticateToken, bookPatientAppointment);

// Book appointment for public users (rate-limited, OTP-gated in controller)
router.post('/public/book', publicAppointmentLimiter, bookPublicAppointment);

// Cancel appointment for public users (requires matching phone + rate-limit)
router.post('/public/cancel/:shortId', publicAppointmentLimiter, cancelPublicAppointment);

// OTP Verification for public users (rate-limited)
router.post('/public/send-otp', publicAppointmentLimiter, sendWhatsAppOTP);
router.post('/public/verify-otp', publicAppointmentLimiter, verifyWhatsAppOTP);



// Get all appointments for a patient (dynamic - without tenant requirement)
router.get('/patient-appointments/:patientId', authenticateToken, getPatientAppointments);

// Get all appointments for a patient
router.get('/patient/:patientId', authenticateToken, requireTenant, requireTeamPermission('calendar', 'view'), getPatientTenantAppointments);

// Get all appointments (admin view)
router.get('/', authenticateToken, requireTenant, requireTeamPermission('calendar', 'view'), getAllAppointments);

// Book new appointment
router.post('/', authenticateToken, requireTenant, requireTeamPermission('calendar', 'create'), bookAppointment);

// Add walk-in patient
router.post('/walk-in', authenticateToken, requireTenant, requireTeamPermission('calendar', 'create'), bookWalkInAppointment);

// Update appointment status
router.put('/:id/status', authenticateToken, requireTenant, requireTeamPermission('calendar', 'edit'), updateAppointmentStatus);

// Update appointment (reschedule or update details) - legacy route
router.put('/:id', authenticateToken, requireTenant, requireTeamPermission('calendar', 'edit'), updateAppointment);

// Get today's appointment stats (count by status)
router.get('/stats/today', authenticateToken, requireTenant, requireTeamPermission('calendar', 'view'), getStatsToday);

// --- NEW STANDARDIZED ROUTES ---
router.get('/today', authenticateToken, requireTenant, requireTeamPermission('calendar', 'view'), getTodayAppointments);
router.patch('/:id/status', authenticateToken, requireTenant, requireTeamPermission('calendar', 'edit'), patchAppointmentStatus);
router.patch('/:id/reschedule', authenticateToken, requireTenant, requireTeamPermission('calendar', 'edit'), patchReschedule);
router.delete('/:id', authenticateToken, requireTenant, requireTeamPermission('calendar', 'delete'), deleteAppointmentV2);

// Add visit notes to a completed appointment
router.put('/:id/notes', authenticateToken, requireTenant, requireTeamPermission('notes', 'edit'), updateVisitNotes);

export default router;