import cron from 'node-cron';
import { checkSubscriptionExpiry, checkTrialExpiry, checkUsageLimits } from '../utils/notifications.js';
import Organization from '../models/Organization.js';
import { applyPlanWhatsappCredits } from '../services/whatsappCreditService.js';

let isExpiryJobRunning = false;
let isUsageJobRunning = false;
let isWaResetJobRunning = false;

/**
 * Setup cron jobs for subscription management
 * Run daily at midnight
 */
export const setupSubscriptionCron = () => {
  // Check subscription and trial expiry daily at midnight
  cron.schedule('0 0 * * *', async () => {
    if (isExpiryJobRunning) {
      console.warn('[Cron] Skipping subscription expiry check: previous run still active');
      return;
    }
    isExpiryJobRunning = true;
    try {
      console.log('Running subscription expiry check...');
      await checkSubscriptionExpiry();
      await checkTrialExpiry();
    } finally {
      isExpiryJobRunning = false;
    }
  });

  // Check usage limits daily at 6 AM
  cron.schedule('0 6 * * *', async () => {
    if (isUsageJobRunning) {
      console.warn('[Cron] Skipping usage limits check: previous run still active');
      return;
    }
    isUsageJobRunning = true;
    try {
      console.log('Running usage limits check...');
      await checkUsageLimits();
    } finally {
      isUsageJobRunning = false;
    }
  });
  
  // Check for monthly WhatsApp credit resets daily at 3 AM
  cron.schedule('0 3 * * *', async () => {
    if (isWaResetJobRunning) {
      console.warn('[Cron] Skipping monthly WhatsApp credit reset check: previous run still active');
      return;
    }
    isWaResetJobRunning = true;
    console.log('Running monthly WhatsApp credit reset check...');
    try {
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      
      // Find organizations on PAID plans whose WhatsApp credits haven't been reset in 30 days
      // Free trial no longer uses 24h auto-reset, so this only handles PAID plans.
      const orgsToReset = await Organization.find({
        planType: 'PAID',
        status: 'active',
        $or: [
          { "whatsappCredits.lastResetAt": { $lt: thirtyDaysAgo } },
          { "whatsappCredits.lastResetAt": { $exists: false } }
        ]
      }).populate('subscriptionId');
      
      console.log(`Found ${orgsToReset.length} organizations needing WhatsApp credit reset.`);
      
      for (const org of orgsToReset) {
        const planName =
          org.subscriptionId?.planName ||
          org.subscriptionId?.plan ||
          org.planType ||
          'Active Plan';
        await applyPlanWhatsappCredits({
          orgId: org._id,
          planName: planName,
          resetCycle: true,
          description: `Monthly automatic WhatsApp credit reset for ${planName}`
        }).catch(err => console.error(`[WhatsApp Credit Service] Auto-reset failed for ${org._id}:`, err.message));
      }
    } catch (error) {
      console.error('WhatsApp credit reset cron error:', error);
    } finally {
      isWaResetJobRunning = false;
    }
  });

  console.log('Subscription cron jobs scheduled');
};
