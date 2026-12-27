import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { patientNoteHandlers } from '../controllers/clinicalNoteController.js';
import { attachScopedNoteRoutes } from './noteRoutesHelper.js';

const router = express.Router();

// All simple patient/appointment notes require authentication and tenant context
router.use(authenticateToken);
router.use(requireTenant);

attachScopedNoteRoutes(router, {
  patientSubPath: 'patient-notes',
  handlers: patientNoteHandlers,
});

export default router;
