import express from 'express';
import { getPractices, createPractice } from '../controllers/practiceController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';

const router = express.Router();

router.get('/', getPractices);
router.post('/', authenticateToken, requireAdminOrReceptionistOrDoctor, createPractice);

export default router;
