import express from 'express';
import { getCouncils, createCouncil } from '../controllers/councilController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';

const router = express.Router();

router.get('/', getCouncils);
router.post('/', authenticateToken, requireAdminOrReceptionistOrDoctor, createCouncil);

export default router;
