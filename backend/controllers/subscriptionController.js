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
import { createOrder, verifyPayment as rzpVerifyPayment } from '../utils/razorpay.js';
import { sendWhatsAppMessage } from '../services/whatsappService.js';
import { applyPlanWhatsappCredits } from '../services/whatsappCreditService.js';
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
    price: { monthly: 599, yearly: 5999 },
    features: {
      doctors: 1,
      receptionists: 1,
      appointmentsPerMonth: 500,
      patients: 1000,
      storageGB: 5,
      messaging: false,
      aiFeatures: 'Oviaan AI Ready (Add-on from ₹199/mo)',
    }
  },
  pro: {
    name: 'Standard Plan',
    price: { monthly: 799, yearly: 7999 },
    features: {
      doctors: 3,
      receptionists: 3,
      appointmentsPerMonth: 2000,
      patients: 5000,
      storageGB: 20,
      messaging: true,
      aiFeatures: 'Oviaan AI Ready (Add-on from ₹199/mo)',
      advancedAnalytics: true,
    }
  },
  enterprise: {
    name: 'Premium Plan',
    price: { monthly: 1099, yearly: 10999 },
    features: {
      doctors: -1, // Unlimited
      receptionists: -1,
      appointmentsPerMonth: -1,
      patients: -1,
      storageGB: 100,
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

    // Log the payment creation
    await Payment.create({
      organizationId: req.tenantId,
      subscriptionId: subscription._id,
      planName: PLAN_CONFIG[plan].name,
      amount,
      razorpayOrderId: razorpayOrder.id,
      status: 'created',
      notes: { billingCycle }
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
      `• Expiry: ${new Date(planDetails.endDate).toLocaleDateString('en-US')}\n\n` +
      `✅ *What's Included:*\n` +
      `• Doctors: ${planDetails.limits.doctors === -1 ? 'Unlimited' : planDetails.limits.doctors}\n` +
      `• Appointments: ${planDetails.limits.appointmentsPerMonth === -1 ? 'Unlimited' : planDetails.limits.appointmentsPerMonth}/mo\n` +
      `• Storage: ${planDetails.limits.storageGB}GB\n\n` +
      `Your dashboard is now updated with these features. Thank you for choosing Oviaan Professional!\n\n` +
      `_Team Oviaan_`;

    await sendWhatsAppMessage(finalPhone, message);
    console.log(`[WhatsApp Notification] Upgrade message sent to ${finalPhone}`);
  } catch (err) {
    console.error('[WhatsApp Notification] Failed to send upgrade message:', err.message);
  }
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
      // Log failed attempt
      await Payment.findOneAndUpdate(
        { razorpayOrderId: orderId },
        { status: 'failed', notes: { error: 'Invalid signature', paymentId } }
      );
      return res.status(400).json({ message: 'Payment verification failed: Invalid signature' });
    }

    // 2. Find and update subscription
    const subscription = await Subscription.findOne({ organizationId: req.tenantId });
    if (!subscription) {
      return res.status(404).json({ message: 'Subscription not found during verification' });
    }

    const planData = PLAN_CONFIG[plan];
    if (!planData) {
      return res.status(400).json({ message: 'Invalid plan during verification' });
    }

    // 3. Update subscription details
    subscription.plan = plan;
    subscription.planName = planData.name;
    subscription.billingCycle = billingCycle;
    subscription.amount = planData.price[billingCycle];
    subscription.status = 'active';
    subscription.startDate = new Date();
    subscription.paymentId = paymentId;
    subscription.orderId = orderId;
    
    // Set expiry (30 days for monthly, 365 for yearly)
    const expiry = new Date();
    if (billingCycle === 'monthly') {
      expiry.setDate(expiry.getDate() + 30);
    } else {
      expiry.setDate(expiry.getDate() + 365);
    }
    subscription.endDate = expiry;
    subscription.nextBillingDate = expiry;

    // Apply plan limits
    subscription.limits = Subscription.getPlanLimits(plan);

    // Add to internal history
    subscription.paymentHistory.push({
      amount: subscription.amount,
      currency: 'INR',
      date: new Date(),
      paymentId,
      orderId,
      status: 'success',
    });

    await subscription.save();

    // 4. Update core Payment log
    await Payment.findOneAndUpdate(
      { razorpayOrderId: orderId },
      { 
        status: 'paid', 
        razorpayPaymentId: paymentId, 
        razorpaySignature: signature,
        updatedAt: new Date()
      }
    );

    // 5. Update organization status (keep paid Software Plan independent of unpurchased AI trial)
    const orgDoc = await Organization.findById(req.tenantId);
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

    // Send WhatsApp Notification
    notifyAdminOfUpgrade(req.tenantId, {
      name: planData.name,
      billingCycle,
      amount: planData.price[billingCycle],
      endDate: subscription.endDate,
      limits: subscription.limits
    });

    // Apply WhatsApp Credits based on new plan
    await applyPlanWhatsappCredits({
      orgId: req.tenantId,
      planName: planData.name,
      resetCycle: true,
      createdBy: req.user?._id,
      description: `WhatsApp credits applied after upgrading to ${planData.name}`
    }).catch(err => console.error('[WhatsApp Credit Service] Auto-apply failed during upgrade:', err.message));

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

// Handle payment webhook from Razorpay (for robustness)
export const paymentWebhook = async (req, res) => {
  try {
    const crypto = await import('crypto');
    const razorpaySignature = req.headers['x-razorpay-signature'];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (webhookSecret && razorpaySignature) {
      const text = JSON.stringify(req.body);
      const generatedSignature = crypto.default
        .createHmac('sha256', webhookSecret)
        .update(text)
        .digest('hex');

      if (generatedSignature !== razorpaySignature) {
        return res.status(400).json({ message: 'Invalid webhook signature' });
      }
    }

    const { event, payload } = req.body;

    if (event === 'payment.captured') {
      const { order_id, id: payment_id, amount, notes } = payload.payment.entity;

      // Webhook fallback logic if frontend verification fails
      const payment = await Payment.findOne({ razorpayOrderId: order_id });
      if (payment && payment.status !== 'paid') {
        const subscription = await Subscription.findById(payment.subscriptionId);
        if (subscription) {
          subscription.status = 'active';
          subscription.paymentId = payment_id;
          subscription.paymentHistory.push({
            amount: amount / 100,
            currency: 'INR',
            date: new Date(),
            paymentId: payment_id,
            orderId: order_id,
            status: 'success',
          });
          await subscription.save();
          
          payment.status = 'paid';
          payment.razorpayPaymentId = payment_id;
          await payment.save();

          const orgDoc = await Organization.findById(subscription.organizationId);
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

          // Send WhatsApp Notification (Webhook fallback)
          const planData = PLAN_CONFIG[subscription.plan];
          if (planData) {
            notifyAdminOfUpgrade(subscription.organizationId, {
              name: planData.name,
              billingCycle: subscription.billingCycle,
              amount: subscription.amount,
              endDate: subscription.endDate,
              limits: subscription.limits
            });
          }

          // Apply WhatsApp Credits (Webhook fallback)
          await applyPlanWhatsappCredits({
            orgId: subscription.organizationId,
            planName: planData.name,
            resetCycle: true,
            description: `WhatsApp credits applied after upgrading to ${planData.name} (via Webhook)`
          }).catch(err => console.error('[WhatsApp Credit Service] Auto-apply failed during webhook:', err.message));
        }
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
    let notes = { organizationId: req.tenantId.toString(), aiItemType: itemType };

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
    const { orderId, paymentId, signature, itemType = 'addon', aiPlan, billingCycle = 'monthly', topupPackId } = req.body;
    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ success: false, message: 'Missing Razorpay verification fields.' });
    }

    const isValid = rzpVerifyPayment(orderId, paymentId, signature);
    if (!isValid) {
      await Payment.findOneAndUpdate(
        { razorpayOrderId: orderId },
        { status: 'failed', notes: { error: 'Invalid signature', paymentId } }
      );
      return res.status(400).json({ success: false, message: 'Payment signature verification failed.' });
    }

    let aiStatus;
    if (itemType === 'topup') {
      aiStatus = await addOviaanTopupMinutes({
        organizationId: req.tenantId,
        topupPackId,
        paymentId,
        orderId,
      });
    } else {
      aiStatus = await activateOviaanAiPlan({
        organizationId: req.tenantId,
        aiPlan,
        billingCycle,
        paymentId,
        orderId,
      });
    }

    await Payment.findOneAndUpdate(
      { razorpayOrderId: orderId },
      { status: 'paid', razorpayPaymentId: paymentId, paidAt: new Date() }
    );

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
