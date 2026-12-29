import crypto from 'crypto';
import mongoose from 'mongoose';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import Subscription from '../models/Subscription.js';
import AuditLog from '../models/AuditLog.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { sendWhatsAppTemplate } from '../services/whatsappService.js';
import { sanitizePhone } from '../utils/phoneUtils.js';
import { applyPlanWhatsappCredits } from '../services/whatsappCreditService.js';
import { sendClinicRegistrationNotification, sendTeamInviteEmail } from '../services/emailService.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import { resolveOrganizationUrls } from '../utils/fileUrlResolver.js';
import { getTeamPlanAllowance } from '../utils/teamPlanHelper.js';
import { syncSpecialtyModulesOnOrg } from '../utils/clinicTypeHelper.js';
import { mergeTeamPermissions } from '../utils/teamPermissionsHelper.js';
import {
  ensureConsultationFeeServiceForOrg,
  syncConsultationFeeServicePrice,
} from '../utils/serviceCatalogHelper.js';
import { normalizeCalendarStatuses } from '../utils/calendarStatuses.js';
import { getJwtSecret } from '../utils/jwtConfig.js';
import { issueOtpRecord, verifyAndConsumeOtpRecord, createUserSession } from '../utils/otpHelper.js';


// Register a new organization (onboarding)
export const registerOrganization = async (req, res) => {
  try {
    console.log('Organization registration request:', { ...req.body, ownerPassword: '***' });
    
    const {
      name,
      email,
      phone,
      address,
      ownerName,
      ownerEmail,
      ownerPassword,
      subdomain,
      plan,
      clinicType,
      specialist,
    } = req.body;


    // Validate required fields with detailed error messages
    const missingFields = [];
    if (!name || !name.trim()) missingFields.push('name');
    if (!email || !email.trim()) missingFields.push('email');
    if (!ownerName || !ownerName.trim()) missingFields.push('ownerName');
    if (!ownerEmail || !ownerEmail.trim()) missingFields.push('ownerEmail');
    if (!ownerPassword || !ownerPassword.trim()) missingFields.push('ownerPassword');

    if (missingFields.length > 0) {
      return res.status(400).json({ 
        message: `Missing required fields: ${missingFields.join(', ')}`,
        missingFields 
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid organization email format' });
    }
    if (!emailRegex.test(ownerEmail)) {
      return res.status(400).json({ message: 'Invalid owner email format' });
    }

    // 1. Check if organization exists
    const existingOrg = await Organization.findOne({
      $or: [
        { email: email.toLowerCase().trim() }, 
        { subdomain: subdomain?.toLowerCase().trim() }
      ]
    });

    if (existingOrg) {
      // Check if the owner is verified
      const owner = await User.findById(existingOrg.ownerId);
      if (owner && owner.isVerified) {
        return res.status(400).json({ 
          message: 'Organization with this email or subdomain already exists',
          existing: existingOrg.email === email.toLowerCase() ? 'email' : 'subdomain'
        });
      } else {
        // If not verified, we'll delete the partial registration and allow a fresh start
        console.log(`[Registration] Found unverified organization ${existingOrg.name}. Cleaning up for re-registration.`);
        await Organization.findByIdAndDelete(existingOrg._id);
        if (owner) await User.findByIdAndDelete(owner._id);
        // Also delete associated subscription if exists
        const Subscription = (await import('../models/Subscription.js')).default;
        await Subscription.deleteMany({ organizationId: existingOrg._id });
      }
    }

    // 2. Check if user exists independently
    const existingUser = await User.findOne({ 
      email: ownerEmail.toLowerCase().trim() 
    });

    if (existingUser) {
      if (existingUser.isVerified) {
        return res.status(400).json({ message: 'User with this email already exists' });
      } else {
        console.log(`[Registration] Found unverified user ${existingUser.email}. Cleaning up.`);
        await User.findByIdAndDelete(existingUser._id);
      }
    }

    // Create organization owner user (without organizationId initially)
    // organizationId will be set after organization is created
    const owner = new User({
      name: ownerName.trim(),
      email: ownerEmail.toLowerCase().trim(),
      password: ownerPassword,
      role: 'orgadmin',
      mobile: phone?.trim() || '',
      isVerified: false, // OTP verification required via hashed OTP store
    });

    try {
      await owner.save();
    } catch (userError) {
      console.error('User creation error:', userError);
      if (userError.code === 11000) {
        // Duplicate key error
        if (userError.keyPattern?.email) {
          return res.status(400).json({ message: 'User with this email already exists' });
        }
        if (userError.keyPattern?.mobile) {
          // This shouldn't happen for orgadmin, but handle it
          return res.status(400).json({ message: 'Mobile number conflict. Please contact support.' });
        }
        return res.status(400).json({ message: 'User with this information already exists' });
      }
      if (userError.message.includes('email')) {
        return res.status(400).json({ message: 'User with this email already exists' });
      }
      if (userError.message.includes('password')) {
        return res.status(400).json({ message: userError.message });
      }
      if (userError.name === 'ValidationError') {
        const validationErrors = Object.values(userError.errors).map(err => err.message);
        return res.status(400).json({ message: `Validation error: ${validationErrors.join(', ')}` });
      }
      throw userError;
    }

    // Generate slug from name if subdomain not provided, otherwise use subdomain as slug
    let generatedSlug = '';
    if (subdomain && subdomain.trim()) {
      generatedSlug = subdomain.toLowerCase().trim();
    } else {
      // Generate from name
      generatedSlug = name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    }
    
    // Ensure slug uniqueness
    const existingSlug = await Organization.findOne({ slug: generatedSlug });
    if (existingSlug) {
      generatedSlug = `${generatedSlug}-${Date.now()}`;
    }

    // Create organization
    const organization = new Organization({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      phone: phone?.trim() || '',
      address: address || {},
      ownerId: owner._id,
      slug: generatedSlug,
      subdomain: subdomain?.toLowerCase().trim() || generatedSlug,
      status: 'trial',
      trialStartDate: new Date(),
      trialEndDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14 days trial
      trialDays: 14,
      isTrialActive: true,
      planType: 'FREE_TRIAL', // Explicitly mark as Free Trial for auto-reset
      clinicType: clinicType || 'General',
      specialist: specialist || '',
    });

    try {
      await organization.save();
    } catch (orgError) {
      console.error('Organization creation error:', orgError);
      // If organization creation fails, delete the user
      await User.findByIdAndDelete(owner._id);
      
      if (orgError.message.includes('slug') || orgError.message.includes('subdomain')) {
        return res.status(400).json({ message: 'Organization slug or subdomain already exists. Please choose a different one.' });
      }
      throw orgError;
    }

    // Create subscription based on chosen plan - strictly default to 'free'
    const chosenPlan = plan || 'free';
    const isFree = chosenPlan === 'free';
    
    const subscription = new Subscription({
      organizationId: organization._id,
      plan: chosenPlan,
      planName: isFree ? 'Free Trial' : `${chosenPlan.charAt(0).toUpperCase() + chosenPlan.slice(1)} Plan`,
      status: 'trial',
      startDate: new Date(),
      trialEndDate: organization.trialEndDate,
      limits: Subscription.getPlanLimits(chosenPlan),
    });


    await subscription.save();

    // Update organization with subscription
    organization.subscriptionId = subscription._id;
    await organization.save();

    // IMPORTANT: Link the owner user to the new organization in the database!
    // This was previously missing, causing "organizationId: null" issues.
    owner.organizationId = organization._id;
    await owner.save();

    // Link matching directory doctor profile if claimed or matching phone/email
    try {
      const Doctor = (await import('../models/Doctor.js')).default;
      let targetDoctor = null;
      if (req.body.claimedDoctorId) {
        targetDoctor = await Doctor.findById(req.body.claimedDoctorId);
      } else if (phone || ownerEmail) {
        const cleanPhone = (phone || '').trim().replace(/\D/g, '').slice(-10);
        const searchConditions = [];
        if (cleanPhone.length >= 7) searchConditions.push({ phone: { $regex: cleanPhone, $options: 'i' } });
        if (ownerEmail) searchConditions.push({ email: ownerEmail.toLowerCase().trim() });

        if (searchConditions.length > 0) {
          targetDoctor = await Doctor.findOne({
            $and: [
              {
                $or: [
                  { isSuperAdminCreated: true },
                  { organizationId: null },
                  { organizationId: { $exists: false } }
                ]
              },
              { $or: searchConditions }
            ]
          });
        }
      }

      if (targetDoctor) {
        targetDoctor.organizationId = organization._id;
        targetDoctor.isSuperAdminCreated = false;
        targetDoctor.clinicName = organization.name;
        targetDoctor.status = 'Verified';
        await targetDoctor.save();
        if (!organization.consultationFee && Number(targetDoctor.fee) > 0) {
          organization.consultationFee = Number(targetDoctor.fee);
          await organization.save();
        }
        console.log(`[Registration] Linked pre-existing directory doctor ${targetDoctor.name} to new organization ${organization.name}`);
      }
    } catch (claimErr) {
      console.error('[Registration] Error linking claimed directory doctor:', claimErr);
    }

    // Seed default Light Green Consultation Fee service for this organization
    await ensureConsultationFeeServiceForOrg(organization._id).catch(() => {});


    // Send instant email notification to platform admin (amitmaurya3276@gmail.com)
    // This is done silently to notify the admin about new clinic registrations
    sendClinicRegistrationNotification(organization, owner).catch(err => 
      console.error('[Email Notification] Failed to send clinic registration alert:', err.message)
    );

    // Initial WhatsApp Credits (100 for Free Trial)
    await applyPlanWhatsappCredits({
      orgId: organization._id,
      planName: isFree ? 'Free Trial' : 'Active Plan',
      resetCycle: true,
      description: 'Initial WhatsApp credits for new clinic registration'
    }).catch(err => console.error('[WhatsApp Credit Service] Initial apply failed:', err.message));


    // Send WhatsApp OTP (hashed + rate-limited in OTP collection)
    try {
      const sanitizedMobile = sanitizePhone(owner.mobile);
      const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
      const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
      const registrationOtp = await issueOtpRecord(owner.email, 'org_register');

      const waResponse = await sendWhatsAppTemplate(sanitizedMobile, otpTemplate, otpLang, [registrationOtp], [registrationOtp]);
      
      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[Registration] OTP sent to ${sanitizedMobile} using template. ID: ${waResponse.messages[0].id}`);
      } else {
        console.error('[Registration] Meta API success but no message ID returned:', waResponse);
      }
    } catch (whatsappError) {
      console.error('Failed to send registration OTP via WhatsApp:', whatsappError);
    }


    res.status(201).json({
      message: 'Organization registered successfully. Please verify your mobile number with the OTP sent to WhatsApp.',
      verificationRequired: true,
      email: owner.email,
      phone: owner.mobile,
      organization: {
        id: organization._id,
        name: organization.name,
        slug: organization.slug,
        subdomain: organization.subdomain,
      },
    });

  } catch (error) {
    console.error('Organization registration error:', error);
    
    // Provide more detailed error messages
    let errorMessage = 'Registration failed. Please try again.';
    
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors).map(err => err.message);
      errorMessage = `Validation error: ${validationErrors.join(', ')}`;
    } else if (error.code === 11000) {
      // Duplicate key error
      const field = Object.keys(error.keyPattern)[0];
      errorMessage = `${field} already exists. Please choose a different ${field}.`;
    } else if (error.message) {
      errorMessage = error.message;
    }
    
    res.status(500).json({ 
      message: errorMessage,
      error: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
};

// Verify OTP for organization registration
export const verifyRegistrationOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: 'Email and OTP are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: 'User is already verified' });
    }

    // Verify hashed OTP with brute-force attempt limit
    const otpVerification = await verifyAndConsumeOtpRecord(user.email, otp, 'org_register');
    if (!otpVerification.valid) {
      return res.status(400).json({ message: otpVerification.reason || 'Invalid or expired OTP' });
    }

    // Success - mark as verified
    user.isVerified = true;
    user.verificationOtp = undefined;
    user.otpExpires = undefined;
    await user.save();

    // Activate the organization if it's in trial status
    const organization = await Organization.findById(user.organizationId);
    if (organization && organization.status === 'trial') {
      // It's already trial by default, but we ensure it's active
      organization.status = 'trial';
      await organization.save();
    }

    // Send Welcome Message
    try {
      const sanitizedMobile = sanitizePhone(user.mobile);
      const welcomeTemplate = process.env.WHATSAPP_WELCOME_TEMPLATE || 'welcome_clinic';
      const welcomeLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
      
      // Variables: {{1}} = Owner Name, {{2}} = Clinic Name
      await sendWhatsAppTemplate(sanitizedMobile, welcomeTemplate, welcomeLang, [user.name, organization?.name || 'your clinic']);
      console.log(`[Registration] Welcome message sent to ${sanitizedMobile}`);
    } catch (welcomeError) {
      console.error('Failed to send welcome message via WhatsApp:', welcomeError);
    }

    // Generate final JWT token & active Session record
    const token = jwt.sign(
      { id: user._id, role: user.role, organizationId: user.organizationId },
      getJwtSecret(),
      { expiresIn: '24h' }
    );
    await createUserSession({
      req,
      userId: user._id,
      organizationId: user.organizationId || null,
      token,
    });

    res.json({
      message: 'Mobile number verified successfully',
      token,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        name: user.name,
        organizationId: user.organizationId,
        newYearCelebration: {
          celebratedYear: user.newYearCelebration?.celebratedYear ?? null,
          trashedYear: user.newYearCelebration?.trashedYear ?? null,
        },
        isVerified: true
      },
      organization: organization ? {
        id: organization._id,
        name: organization.name,
        slug: organization.slug,
        subdomain: organization.subdomain
      } : null
    });

  } catch (error) {
    console.error('OTP verification error:', error);
    res.status(500).json({ message: 'Verification failed. Please try again.' });
  }
};

// Resend OTP for organization registration
export const resendRegistrationOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: 'User is already verified' });
    }

    // Generate new hashed OTP
    const rawOtp = await issueOtpRecord(user.email, 'org_register');

    // Send WhatsApp OTP
    try {
      const sanitizedMobile = sanitizePhone(user.mobile);
      const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
      const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
      
      const waResponse = await sendWhatsAppTemplate(sanitizedMobile, otpTemplate, otpLang, [rawOtp], [rawOtp]);
      
      if (waResponse && waResponse.messages && waResponse.messages[0] && waResponse.messages[0].id) {
        console.log(`[Resend OTP] New OTP sent to ${sanitizedMobile} using template. ID: ${waResponse.messages[0].id}`);
        return res.json({ message: 'A new OTP has been sent to your WhatsApp number.' });
      } else {
        console.error('[Resend OTP] Meta API success but no message ID returned:', waResponse);
        return res.status(500).json({ message: 'Failed to deliver WhatsApp message' });
      }
    } catch (whatsappError) {
      console.error('Failed to resend OTP via WhatsApp:', whatsappError);
      return res.status(500).json({ message: 'Failed to send WhatsApp message. Please check the number and try again.' });
    }

  } catch (error) {
    console.error('Resend OTP error:', error);
    res.status(500).json({ message: 'Failed to resend OTP. Please try again.' });
  }
};

// Get all active organizations (Public)
export const getPublicOrganizations = async (req, res) => {
  try {
    const query = { status: 'active' };

    // Also include 'trial' status organizations since they are operational
    const organizations = await Organization.find({ 
      $or: [{ status: 'active' }, { status: 'trial' }] 
    })
      .select('_id name slug subdomain phone address branding status')
      .sort({ name: 1 });

    res.json(organizations);
  } catch (error) {
    console.error('Get public organizations error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get all organizations (Super Admin only)
export const getOrganizations = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const query = {};

    if (status) {
      query.status = status;
    }

    const organizations = await Organization.find(query)
      .populate('ownerId', 'name email')
      .populate('subscriptionId')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Organization.countDocuments(query);

    res.json({
      organizations,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total,
    });
  } catch (error) {
    console.error('Get organizations error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get currently active tenant organization (for /api/organizations/current)
export const getCurrentOrganization = async (req, res) => {
  try {
    const rawOrgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const orgIdStr = rawOrgId ? String(rawOrgId) : '';
    if (!orgIdStr || !mongoose.Types.ObjectId.isValid(orgIdStr)) {
      return res.status(404).json({ message: 'Current organization not found' });
    }
    const org =
      req.organization ||
      (await Organization.findById(orgIdStr)
        .populate('ownerId', 'name email')
        .populate('subscriptionId'));
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }
    const resolvedOrg = await resolveOrganizationUrls(org);
    return res.json(resolvedOrg);
  } catch (error) {
    console.error('Get current organization error:', error);
    return res.status(500).json({ message: error.message });
  }
};

// Get organization by ID
export const getOrganization = async (req, res) => {
  try {
    const requestedId = String(req.params.id || '').trim();
    if (requestedId === 'current') {
      return getCurrentOrganization(req, res);
    }
    if (!mongoose.Types.ObjectId.isValid(requestedId)) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }

    // Superadmin can access any organization
    // Any user (orgadmin, receptionist, doctor, patient) can access their own organization
    const userOrgId = req.user.organizationId?._id ? req.user.organizationId._id.toString() : req.user.organizationId?.toString();
    let hasOrgAccess =
      req.user.role === 'superadmin' ||
      userOrgId === requestedId ||
      req.tenantId?.toString() === requestedId;

    if (!hasOrgAccess) {
      const targetOrg = await Organization.findById(requestedId).select('ownerId').lean();
      if (targetOrg?.ownerId && String(targetOrg.ownerId) === String(req.user._id)) {
        hasOrgAccess = true;
      } else if (userOrgId && mongoose.Types.ObjectId.isValid(userOrgId) && targetOrg?.ownerId) {
        const userOrg = await Organization.findById(userOrgId).select('ownerId').lean();
        if (userOrg?.ownerId && String(userOrg.ownerId) === String(targetOrg.ownerId)) {
          hasOrgAccess = true;
        }
      }
    }

    if (hasOrgAccess) {
      const organization = await Organization.findById(requestedId)
        .populate('ownerId', 'name email')
        .populate('subscriptionId');
      
      if (!organization) {
        return res.status(404).json({ message: 'Organization not found' });
      }

      let hasOrgUrlUpdates = false;

      if (organization.prescriptionTemplate && organization.prescriptionTemplate.templateUrl) {
        const freshUrl = await resolveS3UrlIfNeeded(organization.prescriptionTemplate.templateUrl, 604800);
        if (freshUrl && freshUrl !== organization.prescriptionTemplate.templateUrl) {
          organization.prescriptionTemplate.templateUrl = freshUrl;
          hasOrgUrlUpdates = true;

          // For backwards compatibility
          if (!organization.prescriptionTemplate.templatePublicId) {
            try {
              const urlObj = new URL(freshUrl);
              let pathname = urlObj.pathname;
              if (pathname.startsWith('/')) {
                pathname = pathname.substring(1);
              }
              if (pathname) {
                organization.prescriptionTemplate.templatePublicId = pathname.split('?')[0];
              }
            } catch (e) {}
          }
        }
      }

      if (organization.prescriptionTemplate && organization.prescriptionTemplate.footerBarcode) {
        const freshBarcode = await resolveS3UrlIfNeeded(organization.prescriptionTemplate.footerBarcode, 604800);
        if (freshBarcode && freshBarcode !== organization.prescriptionTemplate.footerBarcode) {
          organization.prescriptionTemplate.footerBarcode = freshBarcode;
          organization.footerBarcode = freshBarcode;
          hasOrgUrlUpdates = true;
        }
      } else if (organization.footerBarcode) {
        const freshBarcode = await resolveS3UrlIfNeeded(organization.footerBarcode, 604800);
        if (freshBarcode && freshBarcode !== organization.footerBarcode) {
          organization.footerBarcode = freshBarcode;
          if (!organization.prescriptionTemplate) organization.prescriptionTemplate = {};
          organization.prescriptionTemplate.footerBarcode = freshBarcode;
          hasOrgUrlUpdates = true;
        }
      }

      if (hasOrgUrlUpdates) {
        await Organization.updateOne(
          { _id: organization._id },
          { 
            $set: { 
              prescriptionTemplate: organization.prescriptionTemplate,
              footerBarcode: organization.prescriptionTemplate?.footerBarcode || organization.footerBarcode || ''
            } 
          }
        );
      }

      const resolvedOrg = await resolveOrganizationUrls(organization);
      return res.json(resolvedOrg);
    }

    res.status(403).json({ message: 'Access denied. You do not have permission to view this organization.' });
  } catch (error) {
    console.error('Get organization error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Update organization
export const updateOrganization = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || ''))) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }
    let organization;

    const userOrgId = req.user.organizationId?._id ? req.user.organizationId._id.toString() : req.user.organizationId?.toString();
    if (req.user.role === 'superadmin') {
      organization = await Organization.findById(req.params.id);
    } else if (['orgadmin', 'admin'].includes(req.user.role)) {
      const candidateOrg = await Organization.findById(req.params.id);
      if (candidateOrg) {
        let canEdit = userOrgId === req.params.id || req.tenantId?.toString() === req.params.id || String(candidateOrg.ownerId) === String(req.user._id);
        if (!canEdit && userOrgId && candidateOrg.ownerId) {
          const userOrg = await Organization.findById(userOrgId).select('ownerId').lean();
          canEdit = Boolean(userOrg?.ownerId && String(userOrg.ownerId) === String(candidateOrg.ownerId));
        }
        if (canEdit) organization = candidateOrg;
      }
      if (!organization && candidateOrg) {
        return res.status(403).json({ message: 'Access denied' });
      }
    } else {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    // Update allowed fields
    const {
      name,
      phone,
      website,
      address,
      branding,
      settings,
      clinicType,
      specialist,
      enabledModules,
      registrationNumber,
      gstNumber,
      consultationFee,
      doctorCapacity,
      about,
      clinicImages,
      facilities,
    } = req.body;

    const { themePreference } = req.body;
    if (name) organization.name = name;
    if (phone) organization.phone = phone;
    if (website !== undefined) organization.website = website;
    if (address) organization.address = address;
    if (branding) organization.branding = { ...organization.branding, ...branding };
    if (settings) {
      const existingSettings = organization.settings?.toObject
        ? organization.settings.toObject()
        : (organization.settings || {});
      const nextMorningReminder =
        typeof settings.morningAppointmentReminderEnabled === 'boolean'
          ? settings.morningAppointmentReminderEnabled
          : existingSettings.morningAppointmentReminderEnabled === true;
      organization.settings = {
        ...existingSettings,
        ...settings,
        morningAppointmentReminderEnabled: nextMorningReminder,
      };
    }
    const previousClinicType = organization.clinicType;
    if (clinicType) organization.clinicType = clinicType;
    if (specialist !== undefined) organization.specialist = specialist;
    if (enabledModules) organization.enabledModules = { ...organization.enabledModules, ...enabledModules };
    syncSpecialtyModulesOnOrg(organization, {
      previousClinicType,
      explicitEnabledModules: Boolean(enabledModules),
    });
    if (registrationNumber) organization.registrationNumber = registrationNumber;
    if (gstNumber) organization.gstNumber = gstNumber;
    if (consultationFee !== undefined) {
      organization.consultationFee = consultationFee;
      await syncConsultationFeeServicePrice(organization._id, consultationFee).catch(() => {});
    }
    if (doctorCapacity !== undefined) organization.doctorCapacity = doctorCapacity;
    if (about !== undefined) organization.about = about;
    if (clinicImages !== undefined) organization.clinicImages = clinicImages;
    if (facilities !== undefined) organization.facilities = facilities;
    if (themePreference && typeof themePreference === 'object') {
      organization.themePreference = {
        ...(organization.themePreference?.toObject ? organization.themePreference.toObject() : organization.themePreference || {}),
        ...themePreference,
      };
    }

    await organization.save();

    // Log the update
    const isLogoUpdate = branding && branding.logo;
    await AuditLog.create({
      adminId: req.user.id,
      organizationId: organization._id,
      action: isLogoUpdate ? 'LOGO_UPLOAD' : 'UPDATE_CLINIC_DETAILS',
      targetType: 'Organization',
      targetId: organization._id,
      details: { updatedFields: Object.keys(req.body) },
      ipAddress: req.ip
    });

    const resolvedOrg = await resolveOrganizationUrls(organization);
    res.json({ message: 'Organization updated successfully', organization: resolvedOrg });
  } catch (error) {
    console.error('Update organization error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Update organization status (Super Admin only)
export const updateOrganizationStatus = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id || ''))) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }
    const { status } = req.body;

    if (!['active', 'inactive', 'suspended', 'trial'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const organization = await Organization.findById(req.params.id);
    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    organization.status = status;
    await organization.save();

    res.json({ message: 'Organization status updated', organization });
  } catch (error) {
    console.error('Update organization status error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get organization statistics
export const getOrganizationStats = async (req, res) => {
  try {
    const orgId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(String(orgId || ''))) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }

    // Check access (superadmin, active tenant, home clinic, or sister clinic)
    const userOrgId = req.user.organizationId?._id ? req.user.organizationId._id.toString() : req.user.organizationId?.toString();
    let canViewStats =
      req.user.role === 'superadmin' ||
      userOrgId === orgId ||
      req.tenantId?.toString() === orgId;
    if (!canViewStats && userOrgId) {
      const [currentOrg, targetOrg] = await Promise.all([
        Organization.findById(userOrgId).select('ownerId').lean(),
        Organization.findById(orgId).select('ownerId').lean(),
      ]);
      canViewStats = Boolean(
        targetOrg?.ownerId &&
        (String(targetOrg.ownerId) === String(req.user._id) ||
          (currentOrg?.ownerId && String(currentOrg.ownerId) === String(targetOrg.ownerId)))
      );
    }
    if (!canViewStats) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const Doctor = (await import('../models/Doctor.js')).default;
    const Receptionist = (await import('../models/Receptionist.js')).default;
    const Appointment = (await import('../models/Appointment.js')).default;
    const PendingAppointment = (await import('../models/PendingAppointment.js')).default;
    const ConfirmedAppointment = (await import('../models/ConfirmedAppointment.js')).default;
    const User = (await import('../models/User.js')).default;

    const [
      doctorsCount,
      receptionistsCount,
      patientsCount,
      appointmentsCount,
      pendingAppointments,
      confirmedAppointments,
    ] = await Promise.all([
      Doctor.countDocuments({ organizationId: orgId }),
      Receptionist.countDocuments({ organizationId: orgId }),
      User.countDocuments({ organizationId: orgId, role: 'patient' }),
      Appointment.countDocuments({ organizationId: orgId }),
      PendingAppointment.countDocuments({ organizationId: orgId }),
      ConfirmedAppointment.countDocuments({ organizationId: orgId }),
    ]);

    res.json({
      doctors: doctorsCount,
      receptionists: receptionistsCount,
      patients: patientsCount,
      appointments: appointmentsCount,
      pendingAppointments,
      confirmedAppointments,
    });
  } catch (error) {
    console.error('Get organization stats error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get organization trial status
export const getTrialStatus = async (req, res) => {
  try {
    const orgId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(String(orgId || ''))) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }

    // Check access: Allow if superadmin, or if it matches user's primary organization, or if it matches req.tenantId (switched session), or if it is owned by the same owner
    const userOrgId = req.user.organizationId?._id ? req.user.organizationId._id.toString() : req.user.organizationId?.toString();
    let hasAccess = req.user.role === 'superadmin' || userOrgId === orgId || req.tenantId?.toString() === orgId;
    
    if (!hasAccess && userOrgId) {
      const currentOrg = await Organization.findById(userOrgId);
      if (currentOrg && currentOrg.ownerId) {
        const targetOrg = await Organization.findById(orgId);
        if (targetOrg && targetOrg.ownerId && targetOrg.ownerId.toString() === currentOrg.ownerId.toString()) {
          hasAccess = true;
        }
      }
    }

    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const organization = await Organization.findById(orgId).lean();

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const subscription = await Subscription.findOne({ organizationId: orgId }).lean();

    // Calculate trial days remaining
    const now = new Date();
    // Normalize to start of day for accurate day counting
    now.setHours(0, 0, 0, 0);
    
    // If no trialEndDate, treat as no trial (paid or expired)
    if (!organization.trialEndDate) {
      return res.json({
        isTrialActive: false,
        trialStartDate: null,
        trialEndDate: null,
        trialDays: 0,
        daysRemaining: 0,
        isTrialExpired: organization.status !== 'active',
        status: organization.status,
      });
    }
    
    const trialEnd = new Date(organization.trialEndDate);
    trialEnd.setHours(0, 0, 0, 0);
    
    // Total days between now and end date
    const daysRemainingStr = Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24));
    
    // We want Day 1 to be 14 days remaining, Day 13 to be 1 day, Day 14 is 0 days? User says "Day 13: 1 day left". So if it's a 14 day trial, total is 14. 
    // If daysRemaining is 14 -> First Day.
    // If daysRemaining is 1 -> Day 13.
    // If daysRemaining < 1 -> Expired.
    const daysRemaining = Math.max(0, daysRemainingStr);
    
    // Only consider trial expired if it hasn't been explicitly activated by super admin
    const isTrialExpired = daysRemaining <= 0 && organization.status !== 'active';

    // Update trial status if expired
    if (daysRemaining <= 0 && organization.isTrialActive && organization.status !== 'active') {
      organization.isTrialActive = false;
      organization.status = 'inactive';
      await Organization.findByIdAndUpdate(orgId, {
        isTrialActive: false,
        status: 'inactive'
      });
      // Ensure the return flag matches the update
      isTrialExpired = true;
    }

    res.json({
      isTrialActive: organization.isTrialActive !== false,
      trialStartDate: organization.trialStartDate,
      trialEndDate: organization.trialEndDate,
      trialDays: organization.trialDays || 14,
      daysRemaining: Math.max(0, daysRemaining),
      isTrialExpired,
      status: (subscription?.plan && subscription.plan !== 'free') ? 'active' : organization.status,
      planType: (subscription?.plan && subscription.plan !== 'free') ? 'PAID' : (organization.planType || 'FREE_TRIAL'),
      plan: subscription?.plan || 'free',
      planName: subscription?.planName || (organization.planType === 'FREE_TRIAL' ? 'Free Trial' : 'Active Plan'),
      lastDataResetAt: organization.lastDataResetAt,
      needsResetNotification: organization.needsResetNotification || false,
      isManualOverride: subscription?.isManualOverride || false,
      limits: subscription?.limits || Subscription.getPlanLimits(organization.planType === 'FREE_TRIAL' ? 'free' : (subscription?.plan || 'free')),
    });
  } catch (error) {
    console.error('Get trial status error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Dismiss the data reset notification
export const dismissResetNotification = async (req, res) => {
  try {
    const orgId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(String(orgId || ''))) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }
    const userOrgId = req.user.organizationId?._id ? req.user.organizationId._id.toString() : req.user.organizationId?.toString();
    
    let hasAccess = req.user.role === 'superadmin' || userOrgId === orgId || req.tenantId?.toString() === orgId;
    if (!hasAccess && userOrgId) {
      const currentOrg = await Organization.findById(userOrgId);
      if (currentOrg && currentOrg.ownerId) {
        const targetOrg = await Organization.findById(orgId);
        if (targetOrg && targetOrg.ownerId && targetOrg.ownerId.toString() === currentOrg.ownerId.toString()) {
          hasAccess = true;
        }
      }
    }

    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    await Organization.findByIdAndUpdate(orgId, { needsResetNotification: false });
    res.json({ message: 'Notification dismissed' });
  } catch (error) {
    console.error('Dismiss notification error:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * Creates a new clinic branch organization owned by the logged-in admin.
 */
export const createBranchOrganization = async (req, res) => {
  try {
    const user = req.user;
    if (!user || !['admin', 'orgadmin', 'superadmin'].includes(user.role)) {
      return res.status(403).json({ message: 'Only organization administrators can create branches' });
    }

    const {
      name,
      email,
      phone,
      address,
      clinicType,
      specialist,
      subdomain
    } = req.body;

    if (!name || !name.trim() || !email || !email.trim()) {
      return res.status(400).json({ message: 'Clinic Name and Business Email are required' });
    }

    // 1. Verify subdomain uniqueness for the organization
    const existingOrg = await Organization.findOne({
      subdomain: subdomain?.toLowerCase().trim()
    });

    if (existingOrg) {
      return res.status(400).json({
        message: 'Organization with this subdomain already exists'
      });
    }

    // 2. Generate slug
    let generatedSlug = subdomain?.toLowerCase().trim() || name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const existingSlug = await Organization.findOne({ slug: generatedSlug });
    if (existingSlug) {
      generatedSlug = `${generatedSlug}-${Date.now()}`;
    }

    // 3. Identify parent organization
    const parentOrgId = user.organizationId?._id || user.organizationId;
    let parentOrg = null;
    if (parentOrgId) {
      parentOrg = await Organization.findById(parentOrgId);
    }

    // 4. Create the new Branch Organization linked to parent
    const organization = new Organization({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      phone: phone?.trim() || user.mobile || '',
      address: address || {},
      ownerId: user._id, // Owned by the same user/admin
      parentOrganizationId: parentOrg ? parentOrg._id : null,
      isBranch: true,
      slug: generatedSlug,
      subdomain: subdomain?.toLowerCase().trim() || generatedSlug,
      // Inherit subscription and status from Parent Organization if available
      subscriptionId: parentOrg?.subscriptionId || null,
      status: parentOrg?.status || 'trial',
      trialStartDate: parentOrg?.trialStartDate || new Date(),
      trialEndDate: parentOrg?.trialEndDate || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      trialDays: parentOrg?.trialDays || 14,
      isTrialActive: parentOrg ? parentOrg.isTrialActive : true,
      planType: parentOrg?.planType || 'FREE_TRIAL',
      clinicType: clinicType || 'General',
      specialist: specialist || '',
    });

    // If parentOrg had no subscriptionId yet, create subscription for parentOrg and share it
    if (parentOrg && !parentOrg.subscriptionId) {
      const subscription = new Subscription({
        organizationId: parentOrg._id,
        plan: 'free',
        planName: 'Free Trial',
        status: 'trial',
        startDate: new Date(),
        trialEndDate: parentOrg.trialEndDate,
        limits: Subscription.getPlanLimits('free'),
      });
      await subscription.save();
      parentOrg.subscriptionId = subscription._id;
      await parentOrg.save();
      organization.subscriptionId = subscription._id;
    } else if (!parentOrg) {
      // Fallback if standalone branch created
      const subscription = new Subscription({
        organizationId: organization._id,
        plan: 'free',
        planName: 'Free Trial',
        status: 'trial',
        startDate: new Date(),
        trialEndDate: organization.trialEndDate,
        limits: Subscription.getPlanLimits('free'),
      });
      await subscription.save();
      organization.subscriptionId = subscription._id;
    }

    await organization.save();

    // 5. Clone Doctors from the primary clinic (if any exist)
    try {
      const DoctorModel = mongoose.model('Doctor');
      const sourceOrgId = user.organizationId?._id || user.organizationId;
      const existingDoctors = await DoctorModel.find({ organizationId: sourceOrgId });
      
      for (const doc of existingDoctors) {
        const docData = doc.toObject();
        delete docData._id;
        delete docData.id;
        
        const newDoc = new DoctorModel({
          ...docData,
          organizationId: organization._id,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await newDoc.save();
        console.log(`[CreateBranch] Cloned doctor profile: ${newDoc.name} (${newDoc.doctorId})`);
      }
    } catch (docCloneError) {
      console.error('[CreateBranch] Failed to clone doctor profiles:', docCloneError.message);
    }

    // 6. Clone Receptionists from the primary clinic (if any exist)
    try {
      const ReceptionistModel = mongoose.model('Receptionist');
      const sourceOrgId = user.organizationId?._id || user.organizationId;
      const existingReceptionists = await ReceptionistModel.find({ organizationId: sourceOrgId });
      
      for (const recep of existingReceptionists) {
        const recepData = recep.toObject();
        delete recepData._id;
        delete recepData.id;
        
        const newRecep = new ReceptionistModel({
          ...recepData,
          organizationId: organization._id,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await newRecep.save();
        console.log(`[CreateBranch] Cloned receptionist profile: ${newRecep.name} (${newRecep.receptionistId})`);
      }
    } catch (recepCloneError) {
      console.error('[CreateBranch] Failed to clone receptionist profiles:', recepCloneError.message);
    }

    // 7. Clone Staff Users (doctors & receptionists) so they can log in to the new branch
    try {
      const sourceOrgId = user.organizationId?._id || user.organizationId;
      const existingUsers = await User.find({
        organizationId: sourceOrgId,
        role: { $in: ['doctor', 'receptionist'] }
      });
      
      for (const staffUser of existingUsers) {
        const userExists = await User.findOne({
          mobile: staffUser.mobile,
          organizationId: organization._id
        });
        
        if (userExists) continue;
        
        const staffUserData = staffUser.toObject();
        delete staffUserData._id;
        delete staffUserData.id;
        
        const newStaffUser = new User({
          ...staffUserData,
          organizationId: organization._id,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await newStaffUser.save();
        console.log(`[CreateBranch] Cloned staff user: ${newStaffUser.name} (Role: ${newStaffUser.role})`);
      }
    } catch (userCloneError) {
      console.error('[CreateBranch] Failed to clone staff users:', userCloneError.message);
    }

    // Apply plan WhatsApp credits
    await applyPlanWhatsappCredits({
      orgId: organization._id,
      planName: 'Free Trial',
      resetCycle: true,
      description: 'Initial WhatsApp credits for new branch registration'
    }).catch(err => console.error('[WhatsApp Credit] Branch credit init failed:', err.message));

    // Audit log
    await AuditLog.create({
      adminId: user._id,
      organizationId: user.organizationId,
      action: 'CREATE_BRANCH',
      targetType: 'Organization',
      targetId: organization._id,
      details: { branchName: organization.name },
      ipAddress: req.ip
    });

    res.status(201).json({
      success: true,
      message: 'Clinic branch registered successfully',
      organization: {
        id: organization._id,
        name: organization.name,
        slug: organization.slug
      }
    });

  } catch (error) {
    console.error('Error creating branch organization:', error);
    res.status(500).json({ message: error.message || 'Failed to create branch clinic' });
  }
};


// ==========================================
// PRACTICE ONBOARDING & LOCATIONS ENDPOINTS
// ==========================================

const LOCATION_SUBTITLE_MAP = {
  physical: 'Physical location',
  phone: 'Phone call',
  google_meet: 'Google Meet • Web conference',
  zoom: 'Zoom • Web conference',
  doxy: 'Doxy.me • Web conference',
  teams: 'Microsoft Teams • Web conference',
  other_video: 'Video call',
  oviaan_video: 'Video conferencing',
};

const formatOrgAddressString = (addr) => {
  if (!addr) return '';
  if (typeof addr === 'string') return addr.trim();
  return [addr.street, addr.city, addr.state, addr.zipCode, addr.country]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
};

const buildOnboardingSnapshot = async (org) => {
  const Doctor = mongoose.model('Doctor');
  const Receptionist = mongoose.model('Receptionist');
  const Patient = mongoose.model('Patient');
  const DentalProcedureMaster = mongoose.model('DentalProcedureMaster');
  const UserModel = mongoose.model('User');

  if (!org.teamSettings) org.teamSettings = {};
  if (!org.teamSettings.inviteToken) {
    org.teamSettings.inviteToken = crypto.randomBytes(12).toString('hex');
    if (typeof org.teamSettings.inviteLinkActive !== 'boolean') {
      org.teamSettings.inviteLinkActive = true;
    }
    await org.save().catch(() => {});
  }

  await ensureConsultationFeeServiceForOrg(org._id).catch(() => {});

  const [servicesCount, doctorsList, receptionistsCount, patientsCount, ownerDoc] = await Promise.all([
    DentalProcedureMaster.countDocuments({ organizationId: org._id, isActive: true }).catch(() => 0),
    Doctor.find({ organizationId: org._id }).select('name email phone').lean().catch(() => []),
    Receptionist.countDocuments({ organizationId: org._id }).catch(() => 0),
    Patient.countDocuments({ organizationId: org._id }).catch(() => 0),
    org.ownerId ? UserModel.findById(org.ownerId).select('name email mobile role').lean().catch(() => null) : null,
  ]);

  const teamPlan = await getTeamPlanAllowance(org._id, {
    org,
    doctorsList,
    receptionistsCount,
    ownerDoc,
  });
  const staffDoctorsCount = teamPlan.doctorsCount;
  const teamCount = staffDoctorsCount + receptionistsCount;
  const locations = Array.isArray(org.practiceLocations) ? org.practiceLocations : [];
  const hasAddedNonVirtualLocation = locations.some((loc) => loc.type !== 'oviaan_video');
  const progress = org.onboardingProgress || {};

  const completedSteps = {
    locations: progress.locations?.status === 'completed' || hasAddedNonVirtualLocation,
    services: progress.services?.status === 'completed' || servicesCount > 0,
    team: progress.team?.status === 'completed' || teamCount > 0,
    patients: progress.patients?.status === 'completed' || patientsCount > 0,
  };

  const skippedSteps = {
    locations: !completedSteps.locations && progress.locations?.status === 'skipped',
    services: !completedSteps.services && progress.services?.status === 'skipped',
    team: !completedSteps.team && progress.team?.status === 'skipped',
    patients: !completedSteps.patients && progress.patients?.status === 'skipped',
  };

  const teamSettings = {
    inviteToken: org.teamSettings?.inviteToken || '',
    inviteLinkActive: org.teamSettings?.inviteLinkActive !== false,
    defaultPermissions: mergeTeamPermissions(org.teamSettings?.defaultPermissions),
    serviceAccessMode: org.teamSettings?.serviceAccessMode === 'specific' ? 'specific' : 'all',
    allowedServices: Array.isArray(org.teamSettings?.allowedServices) ? org.teamSettings.allowedServices : [],
    invitedEmails: Array.isArray(org.teamSettings?.invitedEmails) ? org.teamSettings.invitedEmails.slice(-20) : [],
  };

  return {
    locations,
    onboardingProgress: progress,
    completedSteps,
    skippedSteps,
    teamPlan,
    teamSettings,
    owner: ownerDoc
      ? {
          _id: ownerDoc._id,
          name: ownerDoc.name,
          email: ownerDoc.email,
          mobile: ownerDoc.mobile || org.phone || '',
          role: 'Owner',
          memberType: 'owner',
        }
      : null,
    counts: {
      locations: locations.length,
      services: servicesCount,
      team: teamCount,
      doctors: staffDoctorsCount,
      receptionists: receptionistsCount,
      patients: patientsCount,
    },
  };
};

export const getOnboardingStatus = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    let modified = false;
    if (!Array.isArray(org.practiceLocations)) {
      org.practiceLocations = [];
    }

    const hasDefaultVirtual = org.practiceLocations.some((l) => l.type === 'oviaan_video');
    if (!hasDefaultVirtual) {
      org.practiceLocations.push({
        type: 'oviaan_video',
        displayName: 'Oviaan',
        subtitle: 'Video conferencing',
        isDefault: true,
      });
      modified = true;

      const registeredAddress = formatOrgAddressString(org.address);
      const hasPhysical = org.practiceLocations.some((l) => l.type === 'physical');
      if (registeredAddress && !hasPhysical) {
        org.practiceLocations.push({
          type: 'physical',
          displayName: org.branding?.clinicName || org.name || 'Main Clinic',
          subtitle: registeredAddress,
          address: registeredAddress,
          phone: org.phone || '',
          isDefault: true,
        });
        if (!org.onboardingProgress) org.onboardingProgress = {};
        if (!org.onboardingProgress.locations?.status || org.onboardingProgress.locations.status === 'pending') {
          org.onboardingProgress.locations = { status: 'completed', updatedAt: new Date() };
        }
      }
    }

    if (modified) {
      await org.save();
    }

    const snapshot = await buildOnboardingSnapshot(org);
    res.json({ success: true, ...snapshot });
  } catch (error) {
    console.error('Error fetching onboarding status:', error);
    res.status(500).json({ message: 'Failed to load onboarding status' });
  }
};

export const addOnboardingLocation = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const { type = 'physical', displayName, address = '', phone = '', link = '' } = req.body;
    const trimmedName = String(displayName || '').trim();
    if (!trimmedName) {
      return res.status(400).json({ message: 'Display name is required' });
    }

    const validTypes = ['physical', 'phone', 'google_meet', 'zoom', 'doxy', 'teams', 'other_video', 'oviaan_video'];
    const resolvedType = validTypes.includes(type) ? type : 'physical';

    const subtitle =
      resolvedType === 'physical'
        ? (String(address || '').trim() || 'Physical location')
        : resolvedType === 'phone'
        ? (String(phone || '').trim() || 'Phone call')
        : (String(link || '').trim() || LOCATION_SUBTITLE_MAP[resolvedType] || 'Web conference');

    if (!Array.isArray(org.practiceLocations)) {
      org.practiceLocations = [];
    }

    org.practiceLocations.push({
      type: resolvedType,
      displayName: trimmedName,
      subtitle,
      address: String(address || '').trim(),
      phone: String(phone || '').trim(),
      link: String(link || '').trim(),
      isDefault: false,
    });

    if (!org.onboardingProgress) org.onboardingProgress = {};
    org.onboardingProgress.locations = { status: 'completed', updatedAt: new Date() };

    await org.save();
    const snapshot = await buildOnboardingSnapshot(org);
    res.status(201).json({ success: true, message: 'Location added successfully', ...snapshot });
  } catch (error) {
    console.error('Error adding onboarding location:', error);
    res.status(500).json({ message: 'Failed to add location' });
  }
};

export const updateOnboardingLocation = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const { locationId } = req.params;
    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const target = (org.practiceLocations || []).find((loc) => String(loc._id) === String(locationId));
    if (!target) {
      return res.status(404).json({ message: 'Location not found' });
    }

    const { type, displayName, address = '', phone = '', link = '' } = req.body;
    const trimmedName = String(displayName || '').trim();
    if (!trimmedName) {
      return res.status(400).json({ message: 'Display name is required' });
    }

    const validTypes = ['physical', 'phone', 'google_meet', 'zoom', 'doxy', 'teams', 'other_video', 'oviaan_video'];
    const resolvedType = validTypes.includes(type) ? type : target.type || 'physical';

    const trimmedAddress = String(address || '').trim();
    const trimmedPhone = String(phone || '').trim();
    const trimmedLink = String(link || '').trim();

    target.type = resolvedType;
    target.displayName = trimmedName;
    target.address = trimmedAddress;
    target.phone = trimmedPhone;
    target.link = trimmedLink;
    target.subtitle =
      resolvedType === 'physical'
        ? (trimmedAddress || 'Physical location')
        : resolvedType === 'phone'
        ? (trimmedPhone || 'Phone call')
        : (trimmedLink || LOCATION_SUBTITLE_MAP[resolvedType] || 'Web conference');

    await org.save();
    const snapshot = await buildOnboardingSnapshot(org);
    res.json({ success: true, message: 'Location updated successfully', ...snapshot });
  } catch (error) {
    console.error('Error updating onboarding location:', error);
    res.status(500).json({ message: 'Failed to update location' });
  }
};

export const deleteOnboardingLocation = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const { locationId } = req.params;
    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    org.practiceLocations = (org.practiceLocations || []).filter(
      (loc) => String(loc._id) !== String(locationId)
    );
    await org.save();

    const snapshot = await buildOnboardingSnapshot(org);
    res.json({ success: true, message: 'Location removed', ...snapshot });
  } catch (error) {
    console.error('Error removing onboarding location:', error);
    res.status(500).json({ message: 'Failed to remove location' });
  }
};

export const updateOnboardingStep = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const { step, status } = req.body;
    const validSteps = ['locations', 'services', 'team', 'patients'];
    const validStatuses = ['pending', 'completed', 'skipped'];

    if (!validSteps.includes(step) || !validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid onboarding step or status' });
    }

    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!org.onboardingProgress) org.onboardingProgress = {};
    org.onboardingProgress[step] = { status, updatedAt: new Date() };
    await org.save();

    const snapshot = await buildOnboardingSnapshot(org);
    res.json({ success: true, ...snapshot });
  } catch (error) {
    console.error('Error updating onboarding step:', error);
    res.status(500).json({ message: 'Failed to update onboarding step' });
  }
};

export const updateTeamSettings = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!org.teamSettings) org.teamSettings = {};

    const {
      inviteLinkActive,
      regenerateToken,
      defaultPermissions,
      serviceAccessMode,
      allowedServices,
    } = req.body || {};

    if (typeof inviteLinkActive === 'boolean') {
      org.teamSettings.inviteLinkActive = inviteLinkActive;
    }
    if (regenerateToken || !org.teamSettings.inviteToken) {
      org.teamSettings.inviteToken = crypto.randomBytes(12).toString('hex');
    }
    if (defaultPermissions && typeof defaultPermissions === 'object') {
      org.teamSettings.defaultPermissions = mergeTeamPermissions(defaultPermissions);
      org.markModified('teamSettings.defaultPermissions');
    }
    if (serviceAccessMode === 'all' || serviceAccessMode === 'specific') {
      org.teamSettings.serviceAccessMode = serviceAccessMode;
      if (serviceAccessMode === 'all') {
        org.teamSettings.allowedServices = [];
      }
    }
    if (Array.isArray(allowedServices)) {
      org.teamSettings.allowedServices = [
        ...new Set(allowedServices.map((s) => String(s || '').trim()).filter(Boolean)),
      ];
    }

    org.markModified('teamSettings');
    await org.save();

    const snapshot = await buildOnboardingSnapshot(org);
    res.json({ success: true, message: 'Team settings saved', ...snapshot });
  } catch (error) {
    console.error('Error updating team settings:', error);
    res.status(500).json({ message: 'Failed to update team settings' });
  }
};

export const sendTeamInvites = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const teamPlan = await getTeamPlanAllowance(org._id);
    if (!teamPlan.canAddMember) {
      return res.status(403).json({
        message: teamPlan.upgradeMessage,
        limitReached: true,
        noPlan: !teamPlan.hasPlan,
        limit: teamPlan.limit,
        used: teamPlan.used,
        planLabel: teamPlan.planLabel,
      });
    }

    const rawEmails = Array.isArray(req.body?.emails)
      ? req.body.emails
      : String(req.body?.emails || '')
          .split(/[\s,;]+/)
          .filter(Boolean);

    const validEmails = [
      ...new Set(
        rawEmails
          .map((e) => String(e || '').trim().toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      ),
    ];

    if (validEmails.length === 0) {
      return res.status(400).json({ message: 'Please enter at least one valid email address.' });
    }

    if (!org.teamSettings) org.teamSettings = {};
    if (!org.teamSettings.inviteToken) {
      org.teamSettings.inviteToken = crypto.randomBytes(12).toString('hex');
    }

    const loginUrl =
      String(req.body?.loginUrl || '').trim() ||
      `${req.protocol}://${req.get('host')}/login?role=staff&org=${encodeURIComponent(org.slug || org._id)}&invite=${org.teamSettings.inviteToken}`;

    const clinicName = org.branding?.clinicName || org.name || 'Oviaan Clinic';
    const inviterName = req.user?.name || 'Clinic Admin';

    let emailsDispatched = 0;
    for (const email of validEmails) {
      const sendRes = await sendTeamInviteEmail({
        toEmail: email,
        clinicName,
        inviterName,
        loginUrl,
      });
      if (sendRes?.sent) emailsDispatched += 1;

      if (!Array.isArray(org.teamSettings.invitedEmails)) {
        org.teamSettings.invitedEmails = [];
      }
      org.teamSettings.invitedEmails.push({
        email,
        invitedAt: new Date(),
        invitedBy: req.user?._id,
      });
    }

    org.markModified('teamSettings');
    await org.save();

    const snapshot = await buildOnboardingSnapshot(org);
    res.json({
      success: true,
      message:
        emailsDispatched > 0
          ? `Invitation sent to ${validEmails.length} email(s).`
          : `Invitation recorded for ${validEmails.length} email(s). Share the login link if SMTP is not configured.`,
      emailsDispatched,
      invited: validEmails,
      ...snapshot,
    });
  } catch (error) {
    console.error('Error sending team invites:', error);
    res.status(500).json({ message: 'Failed to send team invitations' });
  }
};

export const updateTeamMemberProfile = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const { memberType, memberId } = req.params;
    const payload = req.body || {};

    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (memberType === 'owner') {
      const ownerUser = await User.findById(org.ownerId);
      if (!ownerUser) {
        return res.status(404).json({ message: 'Owner profile not found' });
      }
      if (payload.name !== undefined && String(payload.name).trim()) {
        ownerUser.name = String(payload.name).trim();
      }
      if (payload.email !== undefined) {
        ownerUser.email = String(payload.email).trim().toLowerCase();
      }
      if (payload.phone !== undefined || payload.mobile !== undefined) {
        ownerUser.mobile = String(payload.phone ?? payload.mobile ?? '').trim();
      }
      await ownerUser.save();
      const snapshot = await buildOnboardingSnapshot(org);
      return res.json({ success: true, message: 'Owner profile updated', ...snapshot });
    }

    if (memberType === 'doctor') {
      const Doctor = mongoose.model('Doctor');
      const doctor = await Doctor.findOne({ _id: memberId, organizationId: orgId });
      if (!doctor) {
        return res.status(404).json({ message: 'Doctor not found' });
      }
      const prevEmail = doctor.email;
      const prevPhone = doctor.phone;

      if (payload.name !== undefined && String(payload.name).trim()) doctor.name = String(payload.name).trim();
      if (payload.role !== undefined || payload.customRole !== undefined) {
        doctor.customRole = String(payload.customRole ?? payload.role ?? 'Doctor').trim();
        doctor.designation = doctor.customRole;
      }
      if (payload.specialization !== undefined && String(payload.specialization).trim()) {
        doctor.specialization = String(payload.specialization).trim();
      }
      if (payload.qualification !== undefined) doctor.qualification = String(payload.qualification || '').trim();
      if (payload.phone !== undefined || payload.mobile !== undefined) {
        doctor.phone = String(payload.phone ?? payload.mobile ?? '').trim();
      }
      if (payload.email !== undefined) doctor.email = String(payload.email || '').trim().toLowerCase();
      if (payload.address !== undefined) doctor.address = String(payload.address || '').trim();
      if (payload.notes !== undefined) doctor.notes = String(payload.notes || '').trim();
      if (payload.extraDetails && typeof payload.extraDetails === 'object') {
        doctor.extraDetails = { ...(doctor.extraDetails || {}), ...payload.extraDetails };
        doctor.markModified('extraDetails');
      }
      if (payload.permissions === null) {
        doctor.permissions = null;
      } else if (payload.permissions && typeof payload.permissions === 'object') {
        doctor.permissions = mergeTeamPermissions(org.teamSettings?.defaultPermissions, payload.permissions);
        doctor.markModified('permissions');
      }
      if (['inherit', 'all', 'specific'].includes(payload.serviceAccessMode)) {
        doctor.serviceAccessMode = payload.serviceAccessMode;
        if (payload.serviceAccessMode !== 'specific') {
          doctor.allowedServices = [];
        }
      }
      if (Array.isArray(payload.allowedServices)) {
        doctor.allowedServices = [
          ...new Set(payload.allowedServices.map((s) => String(s || '').trim()).filter(Boolean)),
        ];
      }

      await doctor.save();

      // Sync corresponding User login account if present
      const matchUserOr = [];
      if (doctor.userId) matchUserOr.push({ _id: doctor.userId });
      if (prevEmail) matchUserOr.push({ email: prevEmail.toLowerCase() });
      const prevDigits = String(prevPhone || '').replace(/\D/g, '').slice(-10);
      if (prevDigits.length === 10) matchUserOr.push({ mobile: prevDigits });
      if (matchUserOr.length > 0) {
        const linkedUser = await User.findOne({ organizationId: orgId, role: 'doctor', $or: matchUserOr });
        if (linkedUser) {
          if (doctor.name) linkedUser.name = doctor.name;
          if (doctor.email) linkedUser.email = doctor.email;
          const newDigits = String(doctor.phone || '').replace(/\D/g, '').slice(-10);
          if (newDigits.length === 10) linkedUser.mobile = newDigits;
          await linkedUser.save().catch(() => {});
        }
      }

      const snapshot = await buildOnboardingSnapshot(org);
      return res.json({ success: true, message: 'Team member updated', member: doctor, ...snapshot });
    }

    if (memberType === 'receptionist') {
      const Receptionist = mongoose.model('Receptionist');
      const receptionist = await Receptionist.findOne({ _id: memberId, organizationId: orgId });
      if (!receptionist) {
        return res.status(404).json({ message: 'Receptionist not found' });
      }
      const prevEmail = receptionist.email;
      const prevPhone = receptionist.phone;

      if (payload.name !== undefined && String(payload.name).trim()) {
        receptionist.name = String(payload.name).trim();
      }
      if (payload.role !== undefined || payload.customRole !== undefined) {
        receptionist.role = String(payload.role ?? payload.customRole ?? 'Receptionist').trim() || 'Receptionist';
      }
      if (payload.phone !== undefined || payload.mobile !== undefined) {
        receptionist.phone = String(payload.phone ?? payload.mobile ?? '').trim();
      }
      if (payload.email !== undefined) receptionist.email = String(payload.email || '').trim().toLowerCase();
      if (payload.shift !== undefined && ['Morning', 'Afternoon', 'Night', 'Rotating'].includes(payload.shift)) {
        receptionist.shift = payload.shift;
      }
      if (payload.address !== undefined) receptionist.address = String(payload.address || '').trim();
      if (payload.notes !== undefined) receptionist.notes = String(payload.notes || '').trim();
      if (payload.extraDetails && typeof payload.extraDetails === 'object') {
        receptionist.extraDetails = { ...(receptionist.extraDetails || {}), ...payload.extraDetails };
        receptionist.markModified('extraDetails');
      }
      if (payload.permissions === null) {
        receptionist.permissions = null;
      } else if (payload.permissions && typeof payload.permissions === 'object') {
        receptionist.permissions = mergeTeamPermissions(
          org.teamSettings?.defaultPermissions,
          payload.permissions
        );
        receptionist.markModified('permissions');
      }
      if (['inherit', 'all', 'specific'].includes(payload.serviceAccessMode)) {
        receptionist.serviceAccessMode = payload.serviceAccessMode;
        if (payload.serviceAccessMode !== 'specific') {
          receptionist.allowedServices = [];
        }
      }
      if (Array.isArray(payload.allowedServices)) {
        receptionist.allowedServices = [
          ...new Set(payload.allowedServices.map((s) => String(s || '').trim()).filter(Boolean)),
        ];
      }

      await receptionist.save();

      // Sync corresponding User login account if present
      const matchUserOr = [];
      if (receptionist.userId) matchUserOr.push({ _id: receptionist.userId });
      if (prevEmail) matchUserOr.push({ email: prevEmail.toLowerCase() });
      const prevDigits = String(prevPhone || '').replace(/\D/g, '').slice(-10);
      if (prevDigits.length === 10) matchUserOr.push({ mobile: prevDigits });
      if (matchUserOr.length > 0) {
        const linkedUser = await User.findOne({ organizationId: orgId, role: 'receptionist', $or: matchUserOr });
        if (linkedUser) {
          if (receptionist.name) linkedUser.name = receptionist.name;
          if (receptionist.email) linkedUser.email = receptionist.email;
          const newDigits = String(receptionist.phone || '').replace(/\D/g, '').slice(-10);
          if (newDigits.length === 10) linkedUser.mobile = newDigits;
          await linkedUser.save().catch(() => {});
        }
      }

      const snapshot = await buildOnboardingSnapshot(org);
      return res.json({ success: true, message: 'Team member updated', member: receptionist, ...snapshot });
    }

    return res.status(400).json({ message: 'Invalid team member type' });
  } catch (error) {
    console.error('Error updating team member:', error);
    res.status(500).json({ message: 'Failed to update team member' });
  }
};

export const deleteTeamMemberProfile = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const { memberType, memberId } = req.params;

    const org = await Organization.findById(orgId);
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (memberType === 'doctor') {
      const Doctor = mongoose.model('Doctor');
      await Doctor.findOneAndDelete({ _id: memberId, organizationId: orgId });
    } else if (memberType === 'receptionist') {
      const Receptionist = mongoose.model('Receptionist');
      await Receptionist.findOneAndDelete({ _id: memberId, organizationId: orgId });
    } else {
      return res.status(400).json({ message: 'Cannot remove owner or invalid member type' });
    }

    const snapshot = await buildOnboardingSnapshot(org);
    res.json({ success: true, message: 'Team member removed', ...snapshot });
  } catch (error) {
    console.error('Error removing team member:', error);
    res.status(500).json({ message: 'Failed to remove team member' });
  }
};

export const getCalendarStatuses = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    if (!orgId) {
      return res.status(400).json({ message: 'Organization context required' });
    }
    const org = await Organization.findById(orgId).select('calendarStatuses');
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }
    const calendarStatuses = normalizeCalendarStatuses(org.calendarStatuses);
    res.json({ calendarStatuses });
  } catch (error) {
    console.error('Error fetching calendar statuses:', error);
    res.status(500).json({ message: 'Failed to fetch calendar statuses' });
  }
};

export const updateCalendarStatuses = async (req, res) => {
  try {
    const orgId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    if (!orgId) {
      return res.status(400).json({ message: 'Organization context required' });
    }
    const { calendarStatuses: rawList } = req.body || {};
    if (!Array.isArray(rawList)) {
      return res.status(400).json({ message: 'calendarStatuses array is required' });
    }

    const normalized = normalizeCalendarStatuses(rawList);
    const org = await Organization.findByIdAndUpdate(
      orgId,
      { $set: { calendarStatuses: normalized } },
      { new: true }
    ).select('calendarStatuses');

    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    res.json({
      success: true,
      message: 'Calendar statuses updated successfully',
      calendarStatuses: normalizeCalendarStatuses(org.calendarStatuses),
    });
  } catch (error) {
    console.error('Error updating calendar statuses:', error);
    res.status(500).json({ message: 'Failed to update calendar statuses' });
  }
};
