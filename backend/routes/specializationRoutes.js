import express from 'express';
import { getSpecializations, createSpecialization } from '../controllers/specializationController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';

const router = express.Router();

router.get('/', getSpecializations);
router.post('/', authenticateToken, requireAdminOrReceptionistOrDoctor, createSpecialization);

export default router;
