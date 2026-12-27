import express from 'express';
import { sendPrescriptionMail } from '../controllers/emailController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

// POST /api/email/send-prescription
router.post(
  '/send-prescription',
  authenticateToken,
  requireTenant,
  requireAdminOrReceptionistOrDoctor,
  sendPrescriptionMail
);

export default router;
