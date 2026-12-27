import express from 'express';
import { authenticateToken, requireAdmin, requireSuperAdmin } from '../middleware/auth.js';
import { requireTenant, loadTenant } from '../middleware/tenant.js';
import { getOrganizationPlanName, addCredits, applyPlanWhatsappCredits, WHATSAPP_CREDIT_PACKS } from '../services/whatsappCreditService.js';
import WhatsAppCreditTransaction from '../models/WhatsAppCreditTransaction.js';
import WhatsAppMessageLog from '../models/WhatsAppMessageLog.js';
import Organization from '../models/Organization.js';
import Payment from '../models/Payment.js';
import AuditLog from '../models/AuditLog.js';
import { getMessageRetentionCutoff } from '../utils/whatsappTemplateRenderer.js';
import { createOrder, verifyPayment as rzpVerifyPayment } from '../utils/razorpay.js';

const router = express.Router();

const CREDIT_PACKS = WHATSAPP_CREDIT_PACKS;

/**
 * @route   GET /api/whatsapp-credits/balance
 * @desc    Get current organization credit balance
 * @access  Private (Tenant Admin)
 */
router.get('/balance', authenticateToken, requireTenant, loadTenant, async (req, res) => {
  if (!['admin', 'orgadmin', 'superadmin', 'doctor', 'receptionist'].includes(req.user?.role)) {
    return res.status(403).json({ success: false, message: 'Clinic staff access required' });
  }
  try {
    const organizationId = req.tenantId || req.organization?._id || req.user?.organization || req.user?.organizationId;

    if (!organizationId) {
      return res.status(400).json({
        success: false,
        message: "Organization not detected"
      });
    }

    const org = req.organization;
    const planName = getOrganizationPlanName(org);
    const monthlyQuota = org.whatsappCredits?.monthlyIncluded || 0;

    // AUTO-REPAIR/INITIALIZE: 
    // If organization is on a paid plan but has 0 credits initialized (e.g. upgraded before this system),
    // automatically apply the credits now.
    if (monthlyQuota === 0 && (planName !== 'free' && planName !== 'trial')) {
      console.log(`[WhatsApp Credits] Auto-initializing credits for ${org.name} (${planName})`);
      try {
        const result = await applyPlanWhatsappCredits({
          orgId: org._id,
          planName: planName,
          resetCycle: true,
          description: `Auto-initialized monthly credits for ${planName} plan`
        });
        
        if (result.success) {
          // Re-fetch org to get updated values
          const updatedOrg = await Organization.findById(org._id);
          return res.json({
            success: true,
            data: {
              totalAvailable: updatedOrg.whatsappCredits?.totalAvailable || 0,
              monthlyIncluded: updatedOrg.whatsappCredits?.monthlyIncluded || 0,
              usedThisMonth: updatedOrg.whatsappCredits?.usedThisMonth || 0,
              purchasedCredits: updatedOrg.whatsappCredits?.purchasedCredits || 0,
              lastResetAt: updatedOrg.whatsappCredits?.lastResetAt,
              whatsappCreditsEnabled: updatedOrg.whatsappCreditsEnabled !== false,
              morningAppointmentReminderEnabled: updatedOrg.settings?.morningAppointmentReminderEnabled === true,
              planName: planName,
              message: "Credits auto-allocated for your plan"
            }
          });
        }
      } catch (err) {
        console.error(`[WhatsApp Credits] Auto-initialize failed:`, err.message);
      }
    }

    res.json({
      success: true,
      data: {
        totalAvailable: org.whatsappCredits?.totalAvailable || 0,
        monthlyIncluded: monthlyQuota,
        usedThisMonth: org.whatsappCredits?.usedThisMonth || 0,
        purchasedCredits: org.whatsappCredits?.purchasedCredits || 0,
        lastResetAt: org.whatsappCredits?.lastResetAt,
        whatsappCreditsEnabled: org.whatsappCreditsEnabled !== false,
        morningAppointmentReminderEnabled: org.settings?.morningAppointmentReminderEnabled === true,
        planName: planName
      }
    });
  } catch (error) {
    console.error('[WhatsApp Credits Route] Error fetching balance:', error);
    res.status(500).json({ success: false, message: 'Error fetching credit balance' });
  }
});

/**
 * @route   PATCH /api/whatsapp-credits/morning-reminder-setting
 * @desc    Enable or disable automatic 8:30 AM patient appointment reminders (Admin only, disabled by default)
 * @access  Private (Admin / OrgAdmin / SuperAdmin)
 */
router.patch('/morning-reminder-setting', authenticateToken, requireTenant, loadTenant, requireAdmin, async (req, res) => {
  try {
    const { enabled } = req.body || {};
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'A boolean "enabled" flag is required.'
      });
    }

    const organizationId = req.tenantId || req.organization?._id || req.user?.organizationId?._id || req.user?.organizationId;
    if (!organizationId) {
      return res.status(400).json({
        success: false,
        message: 'Organization not detected'
      });
    }

    const updatedOrg = await Organization.findByIdAndUpdate(
      organizationId,
      {
        $set: {
          'settings.morningAppointmentReminderEnabled': enabled,
          updatedAt: new Date()
        }
      },
      { new: true }
    );

    if (!updatedOrg) {
      return res.status(404).json({
        success: false,
        message: 'Organization not found'
      });
    }

    await AuditLog.create({
      adminId: req.user._id,
      organizationId: updatedOrg._id,
      action: 'UPDATE_MORNING_APPOINTMENT_REMINDER_SETTING',
      targetType: 'Organization',
      targetId: updatedOrg._id,
      details: { morningAppointmentReminderEnabled: enabled },
      ipAddress: req.ip
    }).catch((auditErr) => console.warn('[WhatsApp Credits] AuditLog error:', auditErr.message));

    const isEnabled = updatedOrg.settings?.morningAppointmentReminderEnabled === true;

    return res.json({
      success: true,
      message: isEnabled
        ? 'Automatic 8:30 AM patient appointment reminders are now Active.'
        : 'Automatic 8:30 AM patient appointment reminders are now Disabled.',
      data: {
        morningAppointmentReminderEnabled: isEnabled
      }
    });
  } catch (error) {
    console.error('[WhatsApp Credits Route] Error updating morning reminder setting:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update automatic reminder setting'
    });
  }
});

/**
 * @route   GET /api/whatsapp-credits/transactions
 * @desc    Get organization credit transactions
 * @access  Private (Tenant Admin)
 */
router.get('/transactions', authenticateToken, requireTenant, loadTenant, async (req, res) => {
  try {
    const organizationId = req.tenantId || req.organization?._id || req.user?.organization || req.user?.organizationId;

    if (!organizationId) {
      return res.status(400).json({
        success: false,
        message: "Organization not detected"
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const type = req.query.type;
    const skip = (page - 1) * limit;

    const query = { organization: organizationId };
    if (type) query.type = type;

    const transactions = await WhatsAppCreditTransaction.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('createdBy', 'name email');

    const total = await WhatsAppCreditTransaction.countDocuments(query);

    res.json({
      success: true,
      data: transactions,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('[WhatsApp Credits Route] Error fetching transactions:', error);
    res.status(500).json({ success: false, message: 'Error fetching transactions' });
  }
});

/**
 * @route   GET /api/whatsapp-credits/messages
 * @desc    Get last 30 days of patient WhatsApp template messages (Admin only)
 * @access  Private (Admin / OrgAdmin / SuperAdmin)
 */
router.get('/messages', authenticateToken, requireTenant, loadTenant, requireAdmin, async (req, res) => {
  try {
    const organizationId =
      req.tenantId || req.organization?._id || req.user?.organization || req.user?.organizationId;

    if (!organizationId) {
      return res.status(400).json({
        success: false,
        message: 'Organization not detected',
      });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const skip = (page - 1) * limit;
    const category = String(req.query.category || 'all').trim();
    const search = String(req.query.search || '').trim();

    // Enforce exact 30-day retention window on reads in addition to MongoDB's 30-day TTL index
    const query = {
      organizationId,
      sentAt: { $gte: getMessageRetentionCutoff() },
    };

    if (category && category !== 'all') {
      query.messageCategory = category;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(escaped, 'i');
      query.$or = [
        { patientName: rx },
        { patientPhone: rx },
        { templateName: rx },
        { templatePreview: rx },
      ];
    }

    const [messages, total] = await Promise.all([
      WhatsAppMessageLog.find(query)
        .sort({ sentAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      WhatsAppMessageLog.countDocuments(query),
    ]);

    return res.json({
      success: true,
      data: messages,
      retentionDays: 30,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error('[WhatsApp Credits Route] Error fetching WhatsApp messages:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load WhatsApp message history',
    });
  }
});

/**
 * @route   GET /api/whatsapp-credits/packs
 * @desc    Get available credit packs
 * @access  Private
 */
router.get('/packs', authenticateToken, async (req, res) => {
  res.json({
    success: true,
    data: CREDIT_PACKS
  });
});

/**
 * @route   POST /api/whatsapp-credits/recharge/create-order
 * @desc    Create Razorpay order for credit recharge
 * @access  Private (Tenant Admin)
 */
router.post('/recharge/create-order', authenticateToken, requireTenant, loadTenant, requireAdmin, async (req, res) => {
  try {
    const { packId } = req.body;
    const pack = CREDIT_PACKS.find(p => p.id === packId);

    if (!pack) {
      return res.status(400).json({ success: false, message: 'Invalid credit pack selected' });
    }

    const order = await createOrder(pack.price, 'INR', {
      organizationId: req.tenantId.toString(),
      packId: pack.id,
      credits: pack.credits.toString(),
      paymentType: 'whatsapp_credits',
      type: 'whatsapp_recharge'
    });

    await Payment.create({
      organizationId: req.tenantId,
      planName: pack.name,
      amount: pack.price,
      razorpayOrderId: order.id,
      paymentType: 'whatsapp_credits',
      status: 'created',
      notes: {
        paymentType: 'whatsapp_credits',
        packId: pack.id,
        credits: pack.credits,
        createdBy: req.user._id?.toString(),
      },
    });

    res.json({
      success: true,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        key: process.env.RAZORPAY_KEY_ID
      },
      pack
    });
  } catch (error) {
    console.error('[WhatsApp Credits] Create order error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * @route   POST /api/whatsapp-credits/recharge/verify
 * @desc    Verify Razorpay payment and add credits
 * @access  Private (Tenant Admin)
 */
router.post('/recharge/verify', authenticateToken, requireTenant, loadTenant, requireAdmin, async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, packId } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, message: 'Missing payment verification details' });
    }

    // 1. Verify signature
    const isValid = rzpVerifyPayment(razorpay_order_id, razorpay_payment_id, razorpay_signature);
    if (!isValid) {
      await Payment.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id, organizationId: req.tenantId, status: 'created' },
        { $set: { status: 'failed', 'notes.error': 'Invalid signature', 'notes.paymentId': razorpay_payment_id } }
      );
      return res.status(400).json({ success: false, message: 'Payment verification failed' });
    }

    // 2. Validate order belongs to this clinic & was created for WhatsApp credits
    const existingPayment = await Payment.findOne({
      razorpayOrderId: razorpay_order_id,
      organizationId: req.tenantId,
    });
    if (!existingPayment) {
      return res.status(404).json({ success: false, message: 'Payment order not found for this clinic' });
    }
    const orderPaymentType = existingPayment.paymentType || existingPayment.notes?.paymentType;
    if (orderPaymentType !== 'whatsapp_credits') {
      return res.status(400).json({ success: false, message: 'Payment order is not a WhatsApp credit recharge order' });
    }

    const boundPackId = existingPayment.notes?.packId;
    if (packId && boundPackId && packId !== boundPackId) {
      return res.status(400).json({ success: false, message: 'Credit pack mismatch with original payment order' });
    }

    const pack = CREDIT_PACKS.find(p => p.id === boundPackId);
    if (!pack) {
      return res.status(400).json({ success: false, message: 'Invalid credit pack associated with order' });
    }

    // 3. Idempotency check if webhook already processed this exact payment
    if (existingPayment.status === 'paid') {
      if (existingPayment.razorpayPaymentId && existingPayment.razorpayPaymentId !== razorpay_payment_id) {
        return res.status(409).json({ success: false, message: 'This order was already fulfilled with a different payment ID' });
      }
      const org = await Organization.findById(req.tenantId).select('whatsappCredits.totalAvailable').lean();
      return res.json({
        success: true,
        alreadyProcessed: true,
        message: `${pack.credits} credits already credited for this payment`,
        newBalance: org?.whatsappCredits?.totalAvailable || 0,
        packName: pack.name,
      });
    }

    // 4. Atomically claim payment so concurrent requests / replays cannot double-credit
    const claimedPayment = await Payment.findOneAndUpdate(
      { _id: existingPayment._id, organizationId: req.tenantId, status: 'created' },
      {
        $set: {
          status: 'paid',
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!claimedPayment) {
      const latest = await Payment.findById(existingPayment._id).lean();
      if (latest?.status === 'paid' && latest.razorpayPaymentId === razorpay_payment_id) {
        const org = await Organization.findById(req.tenantId).select('whatsappCredits.totalAvailable').lean();
        return res.json({
          success: true,
          alreadyProcessed: true,
          message: `${pack.credits} credits already credited for this payment`,
          newBalance: org?.whatsappCredits?.totalAvailable || 0,
          packName: pack.name,
        });
      }
      return res.status(409).json({ success: false, message: 'Payment order has already been processed' });
    }

    // 5. Add credits using server-bound pack details (revert claim on unexpected failure)
    let newBalance;
    try {
      newBalance = await addCredits({
        orgId: req.tenantId,
        credits: pack.credits,
        amount: pack.price,
        packName: pack.name,
        paymentId: razorpay_payment_id,
        createdBy: req.user._id,
        description: `Recharge: ${pack.name} (${pack.credits} credits)`,
        metadata: { 
          razorpay_order_id,
          razorpay_payment_id,
          packId: pack.id,
          source: 'razorpay_checkout'
        }
      });
    } catch (creditError) {
      await Payment.findOneAndUpdate(
        { _id: claimedPayment._id, status: 'paid' },
        { $set: { status: 'created' } }
      ).catch(() => {});
      throw creditError;
    }

    res.json({
      success: true,
      message: `${pack.credits} credits added successfully`,
      newBalance,
      packName: pack.name
    });
  } catch (error) {
    console.error('[WhatsApp Credits] Verification error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * @route   POST /api/whatsapp-credits/recharge/manual
 * @desc    Manual recharge (Super Admin only)
 * @access  Private (Super Admin)
 */
router.post('/recharge/manual', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { organizationId, packId, credits, reason } = req.body;

    if (!organizationId) {
      return res.status(400).json({ success: false, message: 'Organization ID is required' });
    }

    let creditsToAdd = 0;
    let description = reason || 'Manual testing recharge';
    let packName = 'Manual';
    let amount = 0;

    if (packId) {
      const pack = CREDIT_PACKS.find(p => p.id === packId);
      if (!pack) {
        return res.status(400).json({ success: false, message: 'Invalid pack ID' });
      }
      creditsToAdd = pack.credits;
      if (!creditsToAdd || creditsToAdd <= 0) {
        return res.status(400).json({ success: false, message: 'Pack must have positive credits' });
      }
      packName = pack.name;
      amount = pack.price;
      description = `SuperAdmin manual recharge: ${packName}`;
    } else if (credits) {
      creditsToAdd = parseInt(credits, 10);
      if (!creditsToAdd || creditsToAdd <= 0) {
        return res.status(400).json({
          success: false,
          message: "Credits must be a positive number"
        });
      }
      description = reason || 'SuperAdmin manual credit adjustment';
    } else {
      return res.status(400).json({ success: false, message: 'Pack ID or Credits required' });
    }

    const newBalance = await addCredits({
      orgId: organizationId,
      credits: creditsToAdd,
      amount,
      packName,
      paymentId: `MANUAL_${Date.now()}`,
      createdBy: req.user._id,
      description,
      metadata: { source: 'manual_recharge_api' }
    });

    res.json({
      success: true,
      message: `${creditsToAdd} credits added successfully`,
      newBalance
    });
  } catch (error) {
    console.error('[WhatsApp Credits Route] Error in manual recharge:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
