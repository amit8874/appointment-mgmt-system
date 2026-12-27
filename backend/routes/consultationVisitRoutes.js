import express from 'express';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  getConsultationVisits,
  getConsultationDashboard,
  getConsultationReminders,
  createConsultationVisit,
  updateConsultationVisit,
  patchConsultationVisitStatus,
  deleteConsultationVisit,
} from '../controllers/consultationVisitController.js';

const router = express.Router();

// Strictly authenticated & tenant-scoped staff endpoints, isolated from /api/expenses and /api/billing
router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/dashboard', getConsultationDashboard);
router.get('/reminders', getConsultationReminders);
router.get('/', getConsultationVisits);
router.post('/', createConsultationVisit);
router.put('/:id', updateConsultationVisit);
router.patch('/:id/status', patchConsultationVisitStatus);
router.delete('/:id', deleteConsultationVisit);

export default router;
