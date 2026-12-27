import express from 'express';
import { sendWhatsApp, improveWhatsAppMessage, sendPrescriptionWhatsApp, sendPrescriptionPdfWhatsApp, sendBroadcastWhatsApp, sendBroadcastCampaign } from '../controllers/whatsappController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireAdminOrReceptionistOrDoctor);

/**
 * Endpoint to send WhatsApp message.
 * POST /api/whatsapp/send-whatsapp
 */
router.post('/send-whatsapp', requireTenant, sendWhatsApp);
router.post('/improve-message', improveWhatsAppMessage);
router.post('/send-prescription', requireTenant, sendPrescriptionWhatsApp);
router.post('/send-prescription-pdf', requireTenant, sendPrescriptionPdfWhatsApp);
router.post('/send-broadcast', requireTenant, sendBroadcastWhatsApp);
router.post('/send-campaign', requireTenant, sendBroadcastCampaign);

export default router;
