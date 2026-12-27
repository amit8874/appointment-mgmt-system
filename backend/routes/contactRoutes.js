import express from 'express';
import {
  submitContactForm,
  getContactMessages,
  getContactSummary,
  getMyOrganizationMessages,
  updateMessageStatus,
  deleteMessage,
} from '../controllers/contactController.js';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth.js';
import { createRateLimiter } from '../utils/securityHelpers.js';

const router = express.Router();

const contactSubmitLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'contact-submit',
  message: 'Too many contact requests sent. Please wait a few minutes before trying again.',
});

// Public & authenticated clinic route to submit contact / setup call / team chat request
router.post('/', contactSubmitLimiter, submitContactForm);

// Authenticated clinic staff route to view their submitted requests and replies
router.get('/my-requests', authenticateToken, getMyOrganizationMessages);

// Protected routes for SuperAdmin
router.get('/summary', authenticateToken, requireSuperAdmin, getContactSummary);
router.get('/', authenticateToken, requireSuperAdmin, getContactMessages);
router.patch('/:id/status', authenticateToken, requireSuperAdmin, updateMessageStatus);
router.delete('/:id', authenticateToken, requireSuperAdmin, deleteMessage);

export default router;
