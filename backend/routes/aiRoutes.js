import express from 'express';
import { translateAdvice, improveAdvice } from '../controllers/aiController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

// Translation endpoint
router.post('/translate-advice', translateAdvice);

// Improvement endpoint
router.post('/improve-advice', improveAdvice);

export default router;
