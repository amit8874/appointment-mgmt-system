import express from 'express';
import { getDiagnosisMaster, searchDiagnosis, addDiagnosisMaster } from '../controllers/diagnosisController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/master', getDiagnosisMaster);
router.get('/search', searchDiagnosis);
router.post('/master', addDiagnosisMaster);

export default router;
