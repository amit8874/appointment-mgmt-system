import express from 'express';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { translateText, translatePrescription } from '../controllers/translationController.js';

const router = express.Router();

// Translation is a clinical staff utility service requiring auth
router.use(authenticateToken);
router.use(requireAdminOrReceptionistOrDoctor);

/**
 * @route POST /api/translate
 * @desc Translate clinical text
 */
router.post('/', translateText);

/**
 * @route POST /api/translate/prescription-structured
 * @desc Translate specific prescription fields
 */
router.post('/prescription-structured', translatePrescription);

export default router;
