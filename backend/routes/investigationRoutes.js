import express from 'express';
import { getInvestigationMaster, searchInvestigations, addInvestigationMaster } from '../controllers/investigationController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/master', getInvestigationMaster);
router.get('/search', searchInvestigations);
router.post('/master', addInvestigationMaster);

export default router;
