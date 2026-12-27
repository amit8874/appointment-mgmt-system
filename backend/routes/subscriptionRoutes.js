import express from 'express';
import { authenticateToken, requireSuperAdmin, requireOrgAdmin } from '../middleware/auth.js';
import { detectTenant, requireTenant, loadTenant } from '../middleware/tenant.js';
import {
  getSubscriptions,
  getMySubscription,
  upgradeSubscription,
  cancelSubscription,
  verifyPayment,
  paymentWebhook,
  getPlans,
  getAiStatus,
  createAiOrder,
  verifyAiPayment,
} from '../controllers/subscriptionController.js';

const router = express.Router();

/**
 * @route   GET /api/subscriptions
 * @desc    Get all subscriptions (Super Admin only)
 * @access  Super Admin
 */
router.get('/', authenticateToken, requireSuperAdmin, getSubscriptions);

router.get('/my-subscription', authenticateToken, requireTenant, loadTenant, getMySubscription);

router.post('/upgrade', authenticateToken, requireTenant, loadTenant, requireOrgAdmin, upgradeSubscription);

router.post('/cancel', authenticateToken, requireTenant, loadTenant, requireOrgAdmin, cancelSubscription);

router.post('/verify-payment', authenticateToken, requireTenant, requireOrgAdmin, verifyPayment);

/**
 * @route   POST /api/subscriptions/payment-webhook
 * @desc    Handle payment webhook from Razorpay
 * @access  Public (Razorpay)
 */
router.post('/payment-webhook', paymentWebhook);

/**
 * @route   GET /api/subscriptions/plans
 * @desc    Get available subscription plans
 * @access  Public
 */
router.get('/plans', getPlans);

router.get('/ai-status', authenticateToken, requireTenant, loadTenant, getAiStatus);
router.post('/ai-addon/create-order', authenticateToken, requireTenant, loadTenant, requireOrgAdmin, createAiOrder);
router.post('/ai-addon/verify', authenticateToken, requireTenant, loadTenant, requireOrgAdmin, verifyAiPayment);

export default router;
