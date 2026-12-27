import express from 'express';
import { saveFormData, getAllFormData } from '../controllers/formController.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdmin);

router.post("/", saveFormData);
router.get("/", getAllFormData);

export default router;
