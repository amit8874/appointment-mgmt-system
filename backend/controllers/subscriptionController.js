import Subscription from '../models/Subscription.js';
import Organization from '../models/Organization.js';
import Payment from '../models/Payment.js';
import Doctor from '../models/Doctor.js';
import Receptionist from '../models/Receptionist.js';
import User from '../models/User.js';
import Appointment from '../models/Appointment.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import Patient from '../models/PaitentEditProfile.js';
import MedicalRecord from '../models/MedicalRecord.js';
import crypto from 'crypto';
import { createOrder, verifyPayment as rzpVerifyPayment } from '../utils/razorpay.js';
import { safeTimingCompare } from '../utils/securityHelpers.js';
import { sendWhatsAppMessage } from '../services/whatsappService.js';
import { applyPlanWhatsappCredits, addCredits, WHATSAPP_CREDIT_PACKS } from '../services/whatsappCreditService.js';
import {
  OVIAAN_AI_PLANS,
  OVIAAN_AI_TOPUPS,
  getOviaanAiStatusForOrg,
  activateOviaanAiPlan,
  addOviaanTopupMinutes,
} from '../services/oviaanPlanService.js';


// Plan Configuration & Pricing (Single source of truth)
const PLAN_CONFIG = {
  free: {
    name: 'Free Trial',
    price: { monthly: 0, yearly: 0 },
    features: {
      doctors: 1,
      receptionists: 1,
      appointmentsPerMonth: 100,
      patients: 500,
      storageGB: 1,
      messaging: true,
      aiFeatures: '15 Voice AI Trial Mins (Demo)',
    }
  },
  basic: {
    name: 'Basic Plan',
    price: { monthly: 599, yearly: 5299 },
    originalPrice: { monthly: 599, yearly: 7299 },
    features: {
      doctors: 1,
      receptionists: 1,
      appointmentsPerMonth: 500,
      patients: 1000,
      storageGB: -1, // Unlimited
      messaging: false,
      aiFeatures: 'Oviaan AI Ready (Add-on from ₹199/mo)',
    }
  },
  pro: {
    name: 'Standard Plan',
    price: { monthly: 799, yearly: 7999 },
    originalPrice: { monthly: 799, yearly: 10999 },
    features: {
      doctors: 3,
      receptionists: 3,
      appointmentsPerMonth: 2000,
      patients: 5000,
      storageGB: -1, // Unlimited
      messaging: true,
      aiFeatures: 'Oviaan AI Ready (Add-on from ₹199/mo)',
      advancedAnalytics: true,
    }
  },
  enterprise: {
    name: 'Premium Plan',
    price: { monthly: 1099, yearly: 10999 },
    originalPrice: { monthly: 1099, yearly: 15099 },
    features: {
      doctors: -1, // Unlimited
      receptionists: -1,
      appointmentsPerMonth: -1,
      patients: -1,
      storageGB: -1, // Unlimited
      messaging: true,
      aiFeatures: 'Full Oviaan AI Suite Add-on Eligible',
      advancedAnalytics: true,
      customBranding: true,
      apiAccess: true,
    }
  }
};

// Get all subscriptions (Super Admin only)
export const getSubscriptions = async (req, res) => {
  try {
    const { status, plan, page = 1, limit = 10 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (plan) query.plan = plan;

    const subscriptions = await Subscription.find(query)
      .populate('organizationId', 'name email slug status')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Subscription.countDocuments(query);

    res.json({
      subscriptions,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total,
    });
  } catch (error) {
    console.error('Get subscriptions error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get current organization's subscription
export const getMySubscription = async (req, res) => {
  try {
    if (req.user.role !== 'orgadmin' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const subscription = await Subscription.findOne({ organizationId: req.tenantId })
      .populate('organizationId', 'name email slug trialStartDate trialEndDate');

    if (!subscription) {
      return res.status(404).json({ message: 'Subscription not found' });
    }

    // Calculate dynamic usage
    const [
      doctorCount,
      receptionistCount,
      patientCount,
      pendingCount,
      confirmedCount,
      cancelledCount,
      oldCount,
      recordCountWithAttachment,
      doctorsWithFiles,
      receptionistsWithPhoto,
      patientsWithReports,
      totalUsersWithPhoto
    ] = await Promise.all([
      Doctor.countDocuments({ organizationId: req.tenantId }),
      Receptionist.countDocuments({ organizationId: req.tenantId }),
      Patient.countDocuments({ organizationId: req.tenantId }),
      PendingAppointment.countDocuments({ organizationId: req.tenantId }),
      ConfirmedAppointment.countDocuments({ organizationId: req.tenantId }),
      CancelledAppointment.countDocuments({ organizationId: req.tenantId }),
      Appointment.countDocuments({ organizationId: req.tenantId }),
      MedicalRecord.countDocuments({ 
        organizationId: req.tenantId, 
        attachmentUrl: { $exists: true, $ne: '' } 
      }),
      Doctor.countDocuments({ 
        organizationId: req.tenantId, 
        $or: [
          { photo: { $exists: true, $ne: '' } },
          { certificateUrl: { $exists: true, $ne: '' } },
          { idDocumentUrl: { $exists: true, $ne: '' } }
        ] 
      }),
      Receptionist.countDocuments({ 
        organizationId: req.tenantId, 
        profilePhoto: { $exists: true, $ne: '' } 
      }),
      Patient.countDocuments({ 
        organizationId: req.tenantId, 
        'reports.0': { $exists: true } 
      }),
      User.countDocuments({ 
        organizationId: req.tenantId, 
        profilePicture: { $exists: true, $ne: '' } 
      })
    ]);

    const totalAppointments = pendingCount + confirmedCount + cancelledCount + oldCount;
    
    // Comprehensive Storage Estimation in MB
    const medicalRecordStorage = recordCountWithAttachment * 5; 
    const profilePhotoStorage = (doctorsWithFiles + receptionistsWithPhoto + totalUsersWithPhoto) * 0.5; 
    const patientReportsStorage = patientsWithReports * 2; 
    const totalDbRecords = doctorCount + receptionistCount + patientCount + totalAppointments + 50; 
    const dbMetadataStorage = totalDbRecords * 0.01; 
    
    const totalStorageMB = medicalRecordStorage + profilePhotoStorage + patientReportsStorage + dbMetadataStorage + 0.5; 
    const totalStorageGB = parseFloat((totalStorageMB / 1024).toFixed(3)); 

    subscription.usage = {
      ...subscription.usage,
      doctors: doctorCount,
      receptionists: receptionistCount,
      patients: patientCount,
      appointmentsThisMonth: totalAppointments,
      storageUsedGB: totalStorageGB,
      lastResetDate: subscription.usage?.lastResetDate || new Date()
    };

    const subPayload = subscription.toObject ? subscription.toObject() : { ...subscription };
    subPayload.oviaanAi = await getOviaanAiStatusForOrg(req.tenantId, req.user?.role);

    res.json(subPayload);
  } catch (error) {
    console.error('Get subscription error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Upgrade subscription plan
export const upgradeSubscription = async (req, res) => {
  try {
    const { plan, billingCycle } = req.body;

    if (!PLAN_CONFIG[plan]) {
      return res.status(400).json({ message: 'Invalid plan selected' });
    }

    if (!['monthly', 'yearly'].includes(billingCycle)) {
      return res.status(400).json({ message: 'Invalid billing cycle' });
    }

    const subscription = await Subscription.findOne({ organizationId: req.tenantId });

    if (!subscription) {
      return res.status(404).json({ message: 'Subscription record not found' });
    }

    // Resolve amount from server-side config (NEVER trust frontend amount)
    const amount = PLAN_CONFIG[plan].price[billingCycle];
    
    // Create Razorpay order
    const razorpayOrder = await createOrder(amount, 'INR', {
      organizationId: req.tenantId.toString(),
      subscriptionId: subscription._id.toString(),
      plan,
      billingCycle,
    });

    // Log the payment creation with server-bound plan & cycle metadata
    await Payment.create({
      organizationId: req.tenantId,
      subscriptionId: subscription._id,
      planName: PLAN_CONFIG[plan].name,
      amount,
      razorpayOrderId: razorpayOrder.id,
      paymentType: 'subscription',
      status: 'created',
      notes: {
        paymentType: 'subscription',
        plan,
        billingCycle,
      }
    });

    // Update subscription with pending order ID
    subscription.orderId = razorpayOrder.id;
    await subscription.save();

    res.json({
      success: true,
      order: {
        id: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        key: process.env.RAZORPAY_KEY_ID,
      },
      planMeta: {
        name: PLAN_CONFIG[plan].name,
        plan,
        billingCycle,
        amount
      }
    });
  } catch (error) {
    console.error('Upgrade subscription error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Cancel subscription
export const cancelSubscription = async (req, res) => {
  try {
    const subscription = await Subscription.findOne({ organizationId: req.tenantId });

    if (!subscription) {
      return res.status(404).json({ message: 'Subscription not found' });
    }

    subscription.status = 'cancelled';
    subscription.cancelledAt = new Date();
    subscription.autoRenew = false;

    await subscription.save();

    res.json({ message: 'Subscription cancelled successfully', subscription });
  } catch (error) {
    console.error('Cancel subscription error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Helper to notify admin via WhatsApp
const notifyAdminOfUpgrade = async (organizationId, planDetails) => {
  try {
    const org = await Organization.findById(organizationId).populate('ownerId');
    if (!org) return;

    const adminPhone = org.ownerId?.mobile || org.phone;
    if (!adminPhone) {
      console.log(`[WhatsApp Notification] No phone number found for admin of ${org.name}`);
      return;
    }

    // Format phone to WhatsApp format (91XXXXXXXXXX)
    const sanitizedPhone = adminPhone.replace(/\D/g, '');
    const finalPhone = sanitizedPhone.length === 10 ? `91${sanitizedPhone}` : sanitizedPhone;

    const message = `🌟 *Oviaan Upgrade Success* 🌟\n\n` +
      `Congratulations! Your clinic *${org.name}* has been successfully upgraded.\n\n` +
      `📅 *Plan Details:*\n` +
      `• Plan: ${planDetails.name}\n` +
      `• Cycle: ${planDetails.billingCycle.toUpperCase()}\n` +
      `• Amount: ₹${planDetails.amount}\n` +
      `• Expiry: ${new Date(planDetails.endDate).toLocaleDateString('en-GB')}\n\n` +
      `✅ *What's Included:*\n` +
      `• Doctors: ${planDetails.limits.doctors === -1 ? 'Unlimited' : planDetails.limits.doctors}\n` +
      `• Appointments: ${planDetails.limits.appointmentsPerMonth === -1 ? 'Unlimited' : planDetails.limits.appointmentsPerMonth}/mo\n` +
      `• Storage: ${planDetails.limits.storageGB === -1 ? 'Unlimited' : `${planDetails.limits.storageGB}GB`}\n\n` +
      `Your dashboard is now updated with these features. Thank you for choosing Oviaan Professional!\n\n` +
      `_Team Oviaan_`;

    await sendWhatsAppMessage(finalPhone, message);
    console.log(`[WhatsApp Notification] Upgrade message sent to ${finalPhone}`);
  } catch (err) {
    console.error('[WhatsApp Notification] Failed to send upgrade message:', err.message);
  }
};

// Shared subscription fulfillment helper used by both verifyPayment and paymentWebhook
const activateSubscriptionForPayment = async ({
  organizationId,
  plan,
  billingCycle,
  orderId,
  paymentId,
  paidAmountInr,
  createdBy = null,
  viaWebhook = false,
}) => {
  const planData = PLAN_CONFIG[plan];
  if (!planData) {
    throw new Error(`Invalid plan during fulfillment: ${plan}`);
  }
  const cycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const subscription = await Subscription.findOne({ organizationId });
  if (!subscription) {
    throw new Error('Subscription not found during fulfillment');
  }

  subscription.plan = plan;
  subscription.planName = planData.name;
  subscription.billingCycle = cycle;
  subscription.amount = typeof paidAmountInr === 'number' && paidAmountInr > 0
    ? paidAmountInr
    : planData.price[cycle];
  subscription.status = 'active';
  subscription.startDate = new Date();
  subscription.paymentId = paymentId;
  subscription.orderId = orderId;

  const expiry = new Date();
  expiry.setDate(expiry.getDate() + (cycle === 'yearly' ? 365 : 30));
  subscription.endDate = expiry;
  subscription.nextBillingDate = expiry;
  subscription.limits = Subscription.getPlanLimits(plan);

  const alreadyLogged = (subscription.paymentHistory || []).some(
    (entry) => entry.orderId === orderId && entry.paymentId === paymentId
  );
  if (!alreadyLogged) {
    subscription.paymentHistory.push({
      amount: subscription.amount,
      currency: 'INR',
      date: new Date(),
      paymentId,
      orderId,
      status: 'success',
    });
  }

  await subscription.save();

  const orgDoc = await Organization.findById(organizationId);
  if (orgDoc) {
    orgDoc.status = 'active';
    orgDoc.planType = 'PAID';
    orgDoc.isTrialActive = false;
    if (
      orgDoc.oviaanAi &&
      orgDoc.oviaanAi.plan === 'trial' &&
      !orgDoc.oviaanAi.provisionedByAdmin &&
      (Number(orgDoc.oviaanAi.purchasedTopupSeconds) || 0) <= 0
    ) {
      orgDoc.oviaanAi.plan = 'none';
      orgDoc.oviaanAi.status = 'inactive';
      orgDoc.oviaanAi.totalSecondsAvailable = 0;
      orgDoc.oviaanAi.monthlyIncludedSeconds = 0;
    }
    await orgDoc.save();
  }

  notifyAdminOfUpgrade(organizationId, {
    name: planData.name,
    billingCycle: cycle,
    amount: subscription.amount,
    endDate: subscription.endDate,
    limits: subscription.limits,
  });

  await applyPlanWhatsappCredits({
    orgId: organizationId,
    planName: planData.name,
    resetCycle: true,
    ...(createdBy ? { createdBy } : {}),
    description: viaWebhook
      ? `WhatsApp credits applied after upgrading to ${planData.name} (via Webhook)`
      : `WhatsApp credits applied after upgrading to ${planData.name}`,
  }).catch(err => console.error('[WhatsApp Credit Service] Auto-apply failed during upgrade:', err.message));

  return subscription;
};

// Verify Razorpay payment
export const verifyPayment = async (req, res) => {
  try {
    const { orderId, paymentId, signature, plan, billingCycle } = req.body;

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ message: 'Missing payment signature details' });
    }

    // 1. Securely verify signature
    const isValid = rzpVerifyPayment(orderId, paymentId, signature);
    if (!isValid) {
      await Payment.findOneAndUpdate(
        { razorpayOrderId: orderId, organizationId: req.tenantId, status: 'created' },
        { $set: { status: 'failed', 'notes.error': 'Invalid signature', 'notes.paymentId': paymentId } }
      );
      return res.status(400).json({ message: 'Payment verification failed: Invalid signature' });
    }

    // 2. Fetch payment order scoped to this organization (never trust client plan/cycle over order metadata)
    const existingPayment = await Payment.findOne({
      razorpayOrderId: orderId,
      organizationId: req.tenantId,
    });
    if (!existingPayment) {
      return res.status(404).json({ message: 'Payment order not found for this organization' });
    }

    const orderPaymentType = existingPayment.paymentType || existingPayment.notes?.paymentType || 'subscription';
    if (orderPaymentType !== 'subscription') {
      return res.status(400).json({ message: 'Payment order is not a subscription order' });
    }

    const boundPlan = existingPayment.notes?.plan || Object.keys(PLAN_CONFIG).find(
      (k) => PLAN_CONFIG[k].name === existingPayment.planName
    );
    const boundCycle = existingPayment.notes?.billingCycle || 'monthly';

    if (!boundPlan || !PLAN_CONFIG[boundPlan]) {
      return res.status(400).json({ message: 'Invalid plan bound to payment order' });
    }
    if (plan && plan !== boundPlan) {
      return res.status(400).json({ message: 'Plan mismatch with original payment order' });
    }
    if (billingCycle && billingCycle !== boundCycle) {
      return res.status(400).json({ message: 'Billing cycle mismatch with original payment order' });
    }

    // 3. Handle webhook race idempotently without re-extending expiry or re-granting credits
    if (existingPayment.status === 'paid') {
      if (existingPayment.razorpayPaymentId && existingPayment.razorpayPaymentId !== paymentId) {
        return res.status(409).json({ message: 'Payment order already verified with another payment ID' });
      }
      const subscription = await Subscription.findOne({ organizationId: req.tenantId });
      return res.json({
        success: true,
        alreadyProcessed: true,
        message: 'Subscription already activated for this payment',
        subscription,
      });
    }

    // 4. Atomically claim payment before modifying subscription state
    const claimedPayment = await Payment.findOneAndUpdate(
      { _id: existingPayment._id, organizationId: req.tenantId, status: 'created' },
      {
        $set: {
          status: 'paid',
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!claimedPayment) {
      const latest = await Payment.findById(existingPayment._id).lean();
      if (latest?.status === 'paid' && latest.razorpayPaymentId === paymentId) {
        const subscription = await Subscription.findOne({ organizationId: req.tenantId });
        return res.json({
          success: true,
          alreadyProcessed: true,
          message: 'Subscription already activated for this payment',
          subscription,
        });
      }
      return res.status(409).json({ message: 'Payment order has already been processed' });
    }

    let subscription;
    try {
      subscription = await activateSubscriptionForPayment({
        organizationId: req.tenantId,
        plan: boundPlan,
        billingCycle: boundCycle,
        orderId,
        paymentId,
        paidAmountInr: claimedPayment.amount,
        createdBy: req.user?._id,
        viaWebhook: false,
      });
    } catch (activationError) {
      await Payment.findOneAndUpdate(
        { _id: claimedPayment._id, status: 'paid' },
        { $set: { status: 'created' } }
      ).catch(() => {});
      throw activationError;
    }

    res.json({
      success: true,
      message: 'Subscription activated successfully',
      subscription
    });
  } catch (error) {
    console.error('Verify payment error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Handle payment webhook from Razorpay (fail-closed raw-body HMAC verification + idempotent atomic claim)
export const paymentWebhook = async (req, res) => {
  try {
    const razorpaySignature = req.headers['x-razorpay-signature'];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

    if (!webhookSecret) {
      console.error('[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured');
      return res.status(503).json({ message: 'Webhook signature verification is not configured' });
    }

    if (!razorpaySignature || !req.rawBody) {
      return res.status(401).json({ message: 'Missing webhook signature or raw request payload' });
    }

    const generatedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(req.rawBody)
      .digest('hex');

    if (!safeTimingCompare(generatedSignature, String(razorpaySignature))) {
      return res.status(401).json({ message: 'Invalid webhook signature' });
    }

    const { event, payload } = req.body || {};

    if (event === 'payment.captured') {
      const entity = payload?.payment?.entity;
      if (!entity?.order_id || !entity?.id) {
        return res.status(400).json({ message: 'Malformed payment entity in webhook payload' });
      }
      const { order_id, id: payment_id, amount } = entity;

      const existingPayment = await Payment.findOne({ razorpayOrderId: order_id });
      if (!existingPayment) {
        return res.json({ received: true, ignored: true });
      }

      const expectedPaise = Math.round(Number(existingPayment.amount || 0) * 100);
      if (expectedPaise > 0 && Number(amount) < expectedPaise) {
        console.error(`[Razorpay Webhook] Amount mismatch for order ${order_id}: expected ${expectedPaise}, got ${amount}`);
        return res.status(400).json({ message: 'Captured amount is less than order amount' });
      }

      const claimedPayment = await Payment.findOneAndUpdate(
        { _id: existingPayment._id, status: { $ne: 'paid' } },
        {
          $set: {
            status: 'paid',
            razorpayPaymentId: payment_id,
            paidAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!claimedPayment) {
        return res.json({ received: true, duplicate: true });
      }

      const paymentType = claimedPayment.paymentType || claimedPayment.notes?.paymentType || (
        claimedPayment.notes?.aiItemType === 'topup'
          ? 'ai_topup'
          : claimedPayment.notes?.aiItemType === 'addon'
            ? 'ai_addon'
            : 'subscription'
      );

      try {
        if (paymentType === 'whatsapp_credits') {
          const pack = WHATSAPP_CREDIT_PACKS.find((p) => p.id === claimedPayment.notes?.packId);
          if (!pack) {
            throw new Error(`Invalid WhatsApp credit pack in webhook order: ${order_id}`);
          }
          await addCredits({
            orgId: claimedPayment.organizationId,
            credits: pack.credits,
            amount: pack.price,
            packName: pack.name,
            paymentId: payment_id,
            description: `Recharge: ${pack.name} (${pack.credits} credits) (via Webhook)`,
            metadata: {
              razorpay_order_id: order_id,
              razorpay_payment_id: payment_id,
              packId: pack.id,
              source: 'razorpay_webhook',
            },
          });
        } else if (paymentType === 'ai_topup') {
          await addOviaanTopupMinutes({
            organizationId: claimedPayment.organizationId,
            topupPackId: claimedPayment.notes?.topupPackId,
            paymentId: payment_id,
            orderId: order_id,
          });
        } else if (paymentType === 'ai_addon') {
          await activateOviaanAiPlan({
            organizationId: claimedPayment.organizationId,
            aiPlan: claimedPayment.notes?.aiPlan,
            billingCycle: claimedPayment.notes?.billingCycle || 'monthly',
            paymentId: payment_id,
            orderId: order_id,
          });
        } else {
          const boundPlan = claimedPayment.notes?.plan || Object.keys(PLAN_CONFIG).find(
            (k) => PLAN_CONFIG[k].name === claimedPayment.planName
          );
          const boundCycle = claimedPayment.notes?.billingCycle || 'monthly';
          if (boundPlan && PLAN_CONFIG[boundPlan]) {
            await activateSubscriptionForPayment({
              organizationId: claimedPayment.organizationId,
              plan: boundPlan,
              billingCycle: boundCycle,
              orderId: order_id,
              paymentId: payment_id,
              paidAmountInr: Number(amount) / 100,
              viaWebhook: true,
            });
          }
        }
      } catch (fulfillError) {
        await Payment.findOneAndUpdate(
          { _id: claimedPayment._id, status: 'paid' },
          { $set: { status: 'created' } }
        ).catch(() => {});
        throw fulfillError;
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Payment webhook error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get available subscription plans
export const getPlans = (req, res) => {
  // Map internal PLAN_CONFIG to UI-friendly structure
  const plans = {
    free: {
      ...PLAN_CONFIG.free,
      description: 'Experience Oviaan Professional'
    },
    basic: {
      ...PLAN_CONFIG.basic,
      description: 'Ideal for small clinics'
    },
    pro: {
      ...PLAN_CONFIG.pro,
      name: 'Standard Plan', // UI display name
      description: 'Best for growing practices'
    },
    enterprise: {
      ...PLAN_CONFIG.enterprise,
      name: 'Premium Plan', // UI display name
      description: 'Full power for large hospitals'
    }
  };

  res.json(plans);
};

// Get current clinic's Oviaan Voice AI subscription & remaining voice minutes
export const getAiStatus = async (req, res) => {
  try {
    const aiStatus = await getOviaanAiStatusForOrg(req.tenantId, req.user?.role);
    res.json({
      success: true,
      data: aiStatus,
      plans: OVIAAN_AI_PLANS,
      topups: OVIAAN_AI_TOPUPS,
    });
  } catch (error) {
    console.error('Get AI status error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to load AI subscription status' });
  }
};

// Create Razorpay order for Oviaan Voice AI Add-On (Basic/Standard/Premium) or Minute Top-Up Pack
export const createAiOrder = async (req, res) => {
  try {
    if (!['orgadmin', 'admin', 'superadmin'].includes(String(req.user?.role || '').toLowerCase())) {
      return res.status(403).json({ success: false, message: 'Only Clinic Admin or Organization Admin can purchase AI plans.' });
    }

    const { itemType = 'addon', aiPlan, billingCycle = 'monthly', topupPackId } = req.body;
    const subscription = await Subscription.findOne({ organizationId: req.tenantId });
    if (!subscription) {
      return res.status(404).json({ success: false, message: 'Subscription record not found.' });
    }

    let amount = 0;
    let label = '';
    const resolvedPaymentType = itemType === 'topup' ? 'ai_topup' : 'ai_addon';
    let notes = {
      organizationId: req.tenantId.toString(),
      paymentType: resolvedPaymentType,
      aiItemType: itemType,
    };

    if (itemType === 'topup') {
      const pack = OVIAAN_AI_TOPUPS[topupPackId];
      if (!pack) {
        return res.status(400).json({ success: false, message: 'Invalid AI Top-Up pack.' });
      }
      amount = pack.price;
      label = `Oviaan AI Top-Up (${pack.label})`;
      notes = { ...notes, topupPackId };
    } else {
      const planMeta = OVIAAN_AI_PLANS[aiPlan];
      if (!planMeta || aiPlan === 'trial') {
        return res.status(400).json({ success: false, message: 'Invalid Oviaan AI Add-On plan.' });
      }
      if (!['monthly', 'yearly'].includes(billingCycle)) {
        return res.status(400).json({ success: false, message: 'Invalid billing cycle.' });
      }
      amount = planMeta.price[billingCycle];
      label = `${planMeta.name} (${billingCycle})`;
      notes = { ...notes, aiPlan, billingCycle };
    }

    const razorpayOrder = await createOrder(amount, 'INR', notes);

    await Payment.create({
      organizationId: req.tenantId,
      subscriptionId: subscription._id,
      planName: label,
      amount,
      razorpayOrderId: razorpayOrder.id,
      paymentType: resolvedPaymentType,
      status: 'created',
      notes,
    });

    res.json({
      success: true,
      order: {
        id: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        key: process.env.RAZORPAY_KEY_ID,
      },
      itemMeta: {
        itemType,
        label,
        aiPlan: aiPlan || null,
        billingCycle,
        topupPackId: topupPackId || null,
        amount,
      },
    });
  } catch (error) {
    console.error('Create AI order error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to create AI order' });
  }
};

// Verify Razorpay payment & activate Oviaan AI Add-On or Top-Up Pack
export const verifyAiPayment = async (req, res) => {
  try {
    const { orderId, paymentId, signature, itemType, aiPlan, billingCycle, topupPackId } = req.body;
    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ success: false, message: 'Missing Razorpay verification fields.' });
    }

    const isValid = rzpVerifyPayment(orderId, paymentId, signature);
    if (!isValid) {
      await Payment.findOneAndUpdate(
        { razorpayOrderId: orderId, organizationId: req.tenantId, status: 'created' },
        { $set: { status: 'failed', 'notes.error': 'Invalid signature', 'notes.paymentId': paymentId } }
      );
      return res.status(400).json({ success: false, message: 'Payment signature verification failed.' });
    }

    const existingPayment = await Payment.findOne({
      razorpayOrderId: orderId,
      organizationId: req.tenantId,
    });
    if (!existingPayment) {
      return res.status(404).json({ success: false, message: 'AI payment order not found for this clinic.' });
    }

    const paymentType = existingPayment.paymentType || existingPayment.notes?.paymentType || (
      existingPayment.notes?.aiItemType === 'topup' ? 'ai_topup' : existingPayment.notes?.aiItemType === 'addon' ? 'ai_addon' : null
    );
    if (paymentType !== 'ai_addon' && paymentType !== 'ai_topup') {
      return res.status(400).json({ success: false, message: 'Payment order is not an Oviaan AI order.' });
    }

    const boundItemType = paymentType === 'ai_topup' ? 'topup' : 'addon';
    const boundAiPlan = existingPayment.notes?.aiPlan;
    const boundCycle = existingPayment.notes?.billingCycle || 'monthly';
    const boundTopupPackId = existingPayment.notes?.topupPackId;

    if (itemType && itemType !== boundItemType) {
      return res.status(400).json({ success: false, message: 'AI item type mismatch with original order.' });
    }
    if (boundItemType === 'topup' && topupPackId && boundTopupPackId && topupPackId !== boundTopupPackId) {
      return res.status(400).json({ success: false, message: 'Top-up pack mismatch with original order.' });
    }
    if (boundItemType === 'addon' && aiPlan && boundAiPlan && aiPlan !== boundAiPlan) {
      return res.status(400).json({ success: false, message: 'AI plan mismatch with original order.' });
    }
    if (boundItemType === 'addon' && billingCycle && billingCycle !== boundCycle) {
      return res.status(400).json({ success: false, message: 'AI billing cycle mismatch with original order.' });
    }

    if (existingPayment.status === 'paid') {
      if (existingPayment.razorpayPaymentId && existingPayment.razorpayPaymentId !== paymentId) {
        return res.status(409).json({ success: false, message: 'AI payment order already verified with another payment ID.' });
      }
      const aiStatus = await getOviaanAiStatusForOrg(req.tenantId, req.user?.role);
      return res.json({
        success: true,
        alreadyProcessed: true,
        message: `${aiStatus.planName} already activated for this payment.`,
        aiStatus,
      });
    }

    const claimedPayment = await Payment.findOneAndUpdate(
      { _id: existingPayment._id, organizationId: req.tenantId, status: 'created' },
      {
        $set: {
          status: 'paid',
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!claimedPayment) {
      const latest = await Payment.findById(existingPayment._id).lean();
      if (latest?.status === 'paid' && latest.razorpayPaymentId === paymentId) {
        const aiStatus = await getOviaanAiStatusForOrg(req.tenantId, req.user?.role);
        return res.json({
          success: true,
          alreadyProcessed: true,
          message: `${aiStatus.planName} already activated for this payment.`,
          aiStatus,
        });
      }
      return res.status(409).json({ success: false, message: 'AI payment order has already been processed.' });
    }

    let aiStatus;
    try {
      if (boundItemType === 'topup') {
        aiStatus = await addOviaanTopupMinutes({
          organizationId: req.tenantId,
          topupPackId: boundTopupPackId,
          paymentId,
          orderId,
        });
      } else {
        aiStatus = await activateOviaanAiPlan({
          organizationId: req.tenantId,
          aiPlan: boundAiPlan,
          billingCycle: boundCycle,
          paymentId,
          orderId,
        });
      }
    } catch (aiError) {
      await Payment.findOneAndUpdate(
        { _id: claimedPayment._id, status: 'paid' },
        { $set: { status: 'created' } }
      ).catch(() => {});
      throw aiError;
    }

    const io = req.app?.get('io');
    if (io && req.tenantId) {
      io.to(req.tenantId.toString()).emit('clinic-activity-notification', {
        _id: `ai_upgrade_${Date.now()}`,
        title: 'Oviaan AI Activated',
        message: `${aiStatus.planName} is now active (${aiStatus.remainingMinutes} voice mins available).`,
        category: 'subscription',
        type: 'success',
        createdAt: new Date().toISOString(),
      });
    }

    res.json({
      success: true,
      message: `${aiStatus.planName} updated successfully!`,
      aiStatus,
    });
  } catch (error) {
    console.error('Verify AI payment error:', error);
    res.status(500).json({ success: false, message: error.message || 'AI payment verification failed' });
  }
};
