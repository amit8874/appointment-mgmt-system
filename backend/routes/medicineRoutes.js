import express from 'express';
import { getMedicineMaster, searchMedicines, addMedicineMaster, getMedicineRecommendations } from '../controllers/medicineController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/master', getMedicineMaster);
router.get('/search', searchMedicines);
router.post('/master', addMedicineMaster);
router.post('/recommendations', getMedicineRecommendations);

export default router;
