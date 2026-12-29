import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { sendWhatsAppTemplate } from '../services/whatsappService.js';
import { sendPasswordResetOtpEmail } from '../services/emailService.js';
import { sanitizePhone } from '../utils/phoneUtils.js';
import User from '../models/User.js';
import Session from '../models/Session.js';
import Organization from '../models/Organization.js';
import AuditLog from '../models/AuditLog.js';
import OTP from '../models/OTP.js';
import { getJwtSecret, resolveSessionExpiresIn } from '../utils/jwtConfig.js';
import { issueOtpRecord, verifyAndConsumeOtpRecord, createUserSession } from '../utils/otpHelper.js';

export const sendOtp = async (req, res) => {
  try {
    const { phone, role } = req.body;
    const normalizedPhone = String(phone || '').replace(/\D/g, '').slice(-10);

    if (!/^\d{10}$/.test(normalizedPhone)) {
      return res.status(400).json({ message: 'Valid 10-digit phone number required' });
    }

    if (role) {
      const normalizedRole = String(role).toLowerCase().trim();
      let roleFilter = {};

      if (normalizedRole === 'staff') {
        roleFilter = { role: { $in: ['receptionist', 'admin', 'doctor'] } };
      } else if (normalizedRole === 'admin') {
        roleFilter = { role: { $in: ['admin', 'orgadmin', 'superadmin', 'doctor'] } };
      } else if (normalizedRole === 'pharmacy') {
        roleFilter = { role: 'pharmacy' };
      } else if (normalizedRole === 'patient') {
        roleFilter = { role: 'patient' };
      }

      const userExists = await User.findOne({ mobile: normalizedPhone, ...roleFilter });
      if (!userExists && normalizedRole !== 'patient') {
        return res.status(404).json({ message: 'No matching account found with this mobile number.' });
      }
    }

    const otp = await issueOtpRecord(normalizedPhone, 'login');
    const sanitizedPhone = sanitizePhone(normalizedPhone);

    try {
      const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
      const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';

      const response = await sendWhatsAppTemplate(
        sanitizedPhone,
        otpTemplate,
        otpLang,
        [otp],
        [otp]
      );

      if (response && response.messages && response.messages[0] && response.messages[0].id) {
        return res.json({
          success: true,
          message: 'OTP sent successfully via WhatsApp',
          phone: normalizedPhone,
          wamid: response.messages[0].id
        });
      }
      console.error('[Auth] Meta API success but no message ID returned:', response);
      return res.status(500).json({ message: 'Failed to deliver WhatsApp message' });
    } catch (wsError) {
      console.error('[Auth] Failed to send WhatsApp OTP Template:', wsError.response?.data || wsError.message);
      return res.status(500).json({ message: 'Failed to send WhatsApp OTP. Please try again.' });
    }
  } catch (error) {
    console.error('Error sending OTP:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const verifyOtp = async (req, res) => {
  try {
    const { phone, otp, role, name, rememberMe = false } = req.body;
    const normalizedPhone = String(phone || '').replace(/\D/g, '').slice(-10);

    if (!/^\d{10}$/.test(normalizedPhone) || !otp) {
      return res.status(400).json({ message: 'Valid 10-digit phone and OTP required' });
    }

    const otpCheck = await verifyAndConsumeOtpRecord(normalizedPhone, otp, 'login');
    if (!otpCheck.valid) {
      return res.status(400).json({ success: false, message: otpCheck.reason });
    }

    const normalizedRole = String(role || 'patient').toLowerCase().trim();
    let roleFilter = {};

    if (normalizedRole === 'staff') {
      roleFilter = { role: { $in: ['receptionist', 'admin', 'doctor'] } };
    } else if (normalizedRole === 'admin') {
      roleFilter = { role: { $in: ['admin', 'orgadmin', 'superadmin', 'doctor'] } };
    } else if (normalizedRole === 'pharmacy') {
      roleFilter = { role: 'pharmacy' };
    } else {
      roleFilter = { role: 'patient' };
    }

    let user = await User.findOne({ mobile: normalizedPhone, ...roleFilter }).populate('organizationId');

    if (!user) {
      const existingAnyRoleBody = await User.findOne({ mobile: normalizedPhone });

      if (existingAnyRoleBody) {
        return res.status(401).json({
          success: false,
          message: 'Access denied for the selected login role. Please choose the correct portal tab.'
        });
      }

      if (normalizedRole === 'patient') {
        const cleanName = String(name || '').trim();
        user = new User({
          name: cleanName || `Patient ${normalizedPhone.slice(-4)}`,
          mobile: normalizedPhone,
          role: 'patient',
          password: crypto.randomBytes(16).toString('hex'),
          organizationId: req.tenantId || null
        });
        await user.save();
        console.log(`[Auth] New patient user created via OTP: ${user._id}`);
      } else {
        return res.status(404).json({ success: false, message: 'Account not found for this role.' });
      }
    } else if (
      user.role === 'patient' &&
      name &&
      String(name).trim() &&
      (!user.name || user.name.startsWith('Patient '))
    ) {
      user.name = String(name).trim();
      await user.save();
    }

    const token = jwt.sign(
      { id: user._id, role: user.role, organizationId: user.organizationId?._id || user.organizationId || null },
      getJwtSecret(),
      { expiresIn: resolveSessionExpiresIn(Boolean(rememberMe)) }
    );

    await createUserSession({
      req,
      userId: user._id,
      organizationId: user.organizationId?._id || user.organizationId || null,
      token,
    });

    res.json({
      success: true,
      message: 'OTP verified successfully',
      token,
      user: {
        _id: user._id,
        id: user._id,
        mobile: user.mobile,
        name: user.name,
        role: user.role,
        organizationId: user.organizationId?._id || user.organizationId || null,
        organization: user.organizationId ? {
          id: user.organizationId._id,
          name: user.organizationId.name,
          branding: user.organizationId.branding,
          slug: user.organizationId.slug,
          clinicType: user.organizationId.clinicType,
          specialist: user.organizationId.specialist,
          enabledModules: user.organizationId.enabledModules,
        } : null,
        newYearCelebration: {
          celebratedYear: user.newYearCelebration?.celebratedYear ?? null,
          trashedYear: user.newYearCelebration?.trashedYear ?? null,
        },
        isVerified: true
      }
    });
  } catch (error) {
    console.error('Error verifying OTP:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const logout = async (req, res) => {
  try {
    const token = req.authToken || req.headers['authorization']?.split(' ')[1];
    if (token && req.user?._id) {
      await Session.updateMany(
        { token, userId: req.user._id },
        { $set: { isRevoked: true } }
      );
    }
    return res.json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    console.error('Logout error:', error);
    return res.status(500).json({ message: 'Failed to logout' });
  }
};

/**
 * Returns list of all clinics the logged-in user is associated with.
 */
export const getAssociatedClinics = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    // Combine all clinic organizations uniquely
    const clinicMap = new Map();

    // 1. Find all organizations owned by this user
    const ownedClinics = await Organization.find({ ownerId: user._id });
    ownedClinics.forEach(org => {
      clinicMap.set(org._id.toString(), {
        id: org._id,
        name: org.name,
        slug: org.slug,
        branding: org.branding,
        role: user.role
      });
    });

    // 2. If the user is staff (admin/doctor/receptionist/pharmacy), include sister clinics owned by the same owner
    const staffRoles = ['orgadmin', 'admin', 'doctor', 'receptionist', 'pharmacy'];
    const userOrgId = user.organizationId?._id || user.organizationId;
    if (userOrgId && staffRoles.includes(String(user.role || '').toLowerCase())) {
      const currentOrg = await Organization.findById(userOrgId);
      if (currentOrg) {
        if (!clinicMap.has(currentOrg._id.toString())) {
          clinicMap.set(currentOrg._id.toString(), {
            id: currentOrg._id,
            name: currentOrg.name,
            slug: currentOrg.slug,
            branding: currentOrg.branding,
            role: user.role
          });
        }
        if (currentOrg.ownerId) {
          const sisterClinics = await Organization.find({ ownerId: currentOrg.ownerId });
          sisterClinics.forEach(org => {
            if (!clinicMap.has(org._id.toString())) {
              clinicMap.set(org._id.toString(), {
                id: org._id,
                name: org.name,
                slug: org.slug,
                branding: org.branding,
                role: user.role
              });
            }
          });
        }
      }
    }

    const clinicsList = Array.from(clinicMap.values());
    res.json({ success: true, clinics: clinicsList });
  } catch (error) {
    console.error('Error fetching associated clinics:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

/**
 * Helper function to sync/clone staff from a source clinic to a target clinic
 */
const syncClinicStaff = async (sourceOrgId, targetOrgId) => {
  try {
    if (!sourceOrgId || !targetOrgId) {
      return;
    }

    const srcId = sourceOrgId._id ? sourceOrgId._id.toString() : sourceOrgId.toString();
    const tgtId = targetOrgId._id ? targetOrgId._id.toString() : targetOrgId.toString();

    if (srcId === tgtId) {
      return;
    }

    const DoctorModel = mongoose.model('Doctor');
    const ReceptionistModel = mongoose.model('Receptionist');
    const UserModel = mongoose.model('User');

    // 1. Sync Doctors
    const targetDoctorCount = await DoctorModel.countDocuments({ organizationId: tgtId });
    if (targetDoctorCount === 0) {
      const sourceDoctors = await DoctorModel.find({ organizationId: srcId });
      for (const doc of sourceDoctors) {
        const docData = doc.toObject();
        delete docData._id;
        delete docData.id;
        
        const newDoc = new DoctorModel({
          ...docData,
          organizationId: tgtId,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await newDoc.save();
        console.log(`[Sync] Cloned doctor ${newDoc.name} from ${srcId} to ${tgtId}`);
      }
    }

    // 2. Sync Receptionists
    const targetRecepCount = await ReceptionistModel.countDocuments({ organizationId: tgtId });
    if (targetRecepCount === 0) {
      const sourceReceptionists = await ReceptionistModel.find({ organizationId: srcId });
      for (const recep of sourceReceptionists) {
        const recepData = recep.toObject();
        delete recepData._id;
        delete recepData.id;
        
        const newRecep = new ReceptionistModel({
          ...recepData,
          organizationId: tgtId,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await newRecep.save();
        console.log(`[Sync] Cloned receptionist ${newRecep.name} from ${srcId} to ${tgtId}`);
      }
    }

    // 3. Sync Staff Users
    const sourceStaffUsers = await UserModel.find({
      organizationId: srcId,
      role: { $in: ['doctor', 'receptionist'] }
    });

    for (const staffUser of sourceStaffUsers) {
      const userExists = await UserModel.findOne({
        mobile: staffUser.mobile,
        organizationId: tgtId
      });
      
      if (!userExists) {
        const staffUserData = staffUser.toObject();
        delete staffUserData._id;
        delete staffUserData.id;
        
        const newStaffUser = new UserModel({
          ...staffUserData,
          organizationId: tgtId,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await newStaffUser.save();
        console.log(`[Sync] Cloned staff user ${newStaffUser.name} to ${tgtId}`);
      }
    }
  } catch (err) {
    console.error('[Sync] Error syncing clinic staff:', err.message);
  }
};

/**
 * Switch session context to target clinic and return a new JWT token.
 */
export const switchClinic = async (req, res) => {
  try {
    const { targetOrganizationId } = req.body;
    const user = req.user;

    if (!targetOrganizationId || !mongoose.Types.ObjectId.isValid(targetOrganizationId)) {
      return res.status(400).json({ message: 'Valid target organization ID is required' });
    }

    // 1. Verify access strictly by ownership or sister-clinic relationship (same ownerId)
    const isOwner = await Organization.findOne({ _id: targetOrganizationId, ownerId: user._id });

    let isSisterClinic = false;
    const userOrgId = user.organizationId?._id || user.organizationId;
    const staffRoles = ['orgadmin', 'admin', 'doctor', 'receptionist', 'pharmacy'];
    if (userOrgId && staffRoles.includes(String(user.role || '').toLowerCase())) {
      if (String(userOrgId) === String(targetOrganizationId)) {
        isSisterClinic = true;
      } else {
        const [currentOrg, targetOrg] = await Promise.all([
          Organization.findById(userOrgId).select('ownerId').lean(),
          Organization.findById(targetOrganizationId).select('ownerId').lean(),
        ]);
        if (currentOrg?.ownerId && targetOrg?.ownerId && String(currentOrg.ownerId) === String(targetOrg.ownerId)) {
          isSisterClinic = true;
        }
      }
    }

    if (!isOwner && !isSisterClinic) {
      return res.status(403).json({ message: 'Access denied to this clinic' });
    }

    // Dynamic Staff Sync for sister branches owned by the same owner
    if (userOrgId && String(userOrgId) !== String(targetOrganizationId)) {
      await syncClinicStaff(userOrgId, targetOrganizationId);
    }

    let matchingUser = null;
    if (!isOwner) {
      const conditions = [];
      if (user.email) conditions.push({ email: user.email });
      if (user.mobile) conditions.push({ mobile: user.mobile });
      if (conditions.length > 0) {
        matchingUser = await User.findOne({
          organizationId: targetOrganizationId,
          role: user.role,
          $or: conditions
        }).populate('organizationId');
      }
    }

    // 2. Determine target User document and target Role without elevating privileges
    const targetUserId = isOwner ? user._id : (matchingUser ? matchingUser._id : user._id);
    const targetRole = isOwner ? user.role : (matchingUser ? matchingUser.role : user.role);

    // Preserve extended 30d session when switching clinics if the active token already uses Remember Me
    let preserveExtended = false;
    try {
      const currentDecoded = req.authToken ? jwt.decode(req.authToken) : null;
      if (currentDecoded?.exp && currentDecoded?.iat && (currentDecoded.exp - currentDecoded.iat) > 2 * 24 * 3600) {
        preserveExtended = true;
      }
    } catch {
      preserveExtended = false;
    }

    // 3. Generate a new JWT token containing the target clinic organizationId
    const token = jwt.sign(
      { id: targetUserId, role: targetRole, organizationId: targetOrganizationId },
      getJwtSecret(),
      { expiresIn: resolveSessionExpiresIn(preserveExtended) }
    );

    // 4. Create session tracking record
    await createUserSession({
      req,
      userId: targetUserId,
      organizationId: targetOrganizationId,
      token,
    });

    // 5. Load organization info to return to the frontend
    const org = await Organization.findById(targetOrganizationId);
    
    const resolvedOrg = org ? {
      id: org._id,
      name: org.name,
      slug: org.slug,
      status: org.status,
      branding: org.branding,
      address: org.address,
      phone: org.phone,
      email: org.email,
      website: org.website || '',
      clinicType: org.clinicType,
      specialist: org.specialist,
      enabledModules: org.enabledModules,
      themePreference: org.themePreference || undefined
    } : null;

    res.json({
      success: true,
      message: 'Switched clinic successfully',
      token,
      user: {
        id: targetUserId,
        name: matchingUser ? matchingUser.name : user.name,
        mobile: matchingUser ? (matchingUser.mobile || org?.phone) : (user.mobile || org?.phone),
        email: matchingUser ? matchingUser.email : user.email,
        role: targetRole,
        organizationId: targetOrganizationId,
        organization: resolvedOrg,
        themePreference: org ? (org.themePreference || undefined) : (matchingUser?.themePreference || user.themePreference || undefined),
        newYearCelebration: {
          celebratedYear: (matchingUser || user)?.newYearCelebration?.celebratedYear ?? null,
          trashedYear: (matchingUser || user)?.newYearCelebration?.trashedYear ?? null,
        }
      }
    });

  } catch (error) {
    console.error('Error switching clinic:', error);
    res.status(500).json({ message: 'Internal server error during clinic switch' });
  }
};

const buildRoleFilterForAuth = (role) => {
  const normalizedRole = String(role || 'admin').toLowerCase().trim();
  if (normalizedRole === 'staff') {
    return { role: { $in: ['receptionist', 'admin', 'doctor'] } };
  }
  if (normalizedRole === 'admin') {
    return { role: { $in: ['admin', 'orgadmin', 'doctor'] } };
  }
  if (normalizedRole === 'pharmacy') {
    return { role: 'pharmacy' };
  }
  if (normalizedRole === 'patient') {
    return { role: 'patient' };
  }
  return { role: { $in: ['admin', 'orgadmin', 'doctor', 'receptionist', 'pharmacy'] } };
};

const findUserForPasswordReset = async (identifier, role, tenantId = null) => {
  const trimmed = String(identifier || '').trim();
  if (!trimmed) return null;

  const roleFilter = buildRoleFilterForAuth(role);
  if (trimmed.includes('@')) {
    return User.findOne({ email: trimmed.toLowerCase(), ...roleFilter });
  }

  const normalizedMobile = trimmed.replace(/\D/g, '').slice(-10);
  if (!/^\d{10}$/.test(normalizedMobile)) {
    return null;
  }

  if (tenantId) {
    const scoped = await User.findOne({ mobile: normalizedMobile, organizationId: tenantId, ...roleFilter });
    if (scoped) return scoped;
  }
  return User.findOne({ mobile: normalizedMobile, ...roleFilter });
};

/**
 * POST /api/auth/forgot-password/send-otp
 * Sends a 6-digit password reset OTP via WhatsApp or Email (with automatic fallback when WhatsApp is off).
 */
export const sendForgotPasswordOtp = async (req, res) => {
  try {
    const { identifier, role = 'admin', channel = 'auto' } = req.body || {};
    const trimmed = String(identifier || '').trim();
    if (!trimmed) {
      return res.status(400).json({ message: 'Please enter your registered email or 10-digit mobile number.' });
    }

    const isEmailInput = trimmed.includes('@');
    if (!isEmailInput) {
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length < 10) {
        return res.status(400).json({ message: 'Please enter a valid email address or 10-digit mobile number.' });
      }
    }

    const whatsappConfigured = Boolean(process.env.WHATSAPP_TOKEN && process.env.PHONE_NUMBER_ID);
    const emailConfigured = Boolean(process.env.EMAIL_USER?.trim() && process.env.EMAIL_PASS?.trim());
    if (!whatsappConfigured && !emailConfigured) {
      return res.status(503).json({
        message: 'OTP delivery services are not configured. Please contact your Super Admin.',
      });
    }

    const user = await findUserForPasswordReset(trimmed, role, req.tenantId || null);
    if (!user) {
      return res.json({
        success: true,
        message: 'If an account matches those details, a password reset OTP has been sent.',
      });
    }

    const otpKey = `reset:${user._id.toString()}`;
    const otp = await issueOtpRecord(otpKey, 'password_reset');

    const normalizedChannel = ['whatsapp', 'email', 'auto'].includes(String(channel).toLowerCase())
      ? String(channel).toLowerCase()
      : 'auto';

    const userPhoneDigits = String(user.mobile || '').replace(/\D/g, '').slice(-10);
    const hasMobile = /^\d{10}$/.test(userPhoneDigits);
    const hasEmail = Boolean(user.email && String(user.email).includes('@'));

    const trySendWhatsApp = async () => {
      if (!whatsappConfigured || !hasMobile) return false;
      try {
        const sanitizedPhone = sanitizePhone(userPhoneDigits);
        const otpTemplate = process.env.WHATSAPP_OTP_TEMPLATE || 'registration_otp';
        const otpLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
        const response = await sendWhatsAppTemplate(sanitizedPhone, otpTemplate, otpLang, [otp], [otp]);
        return Boolean(response?.messages?.[0]?.id);
      } catch (err) {
        console.warn('[ForgotPassword] WhatsApp OTP fallback trigger:', err.response?.data || err.message);
        return false;
      }
    };

    const trySendEmail = async () => {
      if (!emailConfigured || !hasEmail) return false;
      const result = await sendPasswordResetOtpEmail({
        toEmail: user.email,
        userName: user.name,
        otp,
      });
      return Boolean(result?.sent);
    };

    let sentVia = null;
    if (normalizedChannel === 'email') {
      if (await trySendEmail()) sentVia = 'email';
      else if (await trySendWhatsApp()) sentVia = 'whatsapp';
    } else if (normalizedChannel === 'whatsapp') {
      if (await trySendWhatsApp()) sentVia = 'whatsapp';
      else if (await trySendEmail()) sentVia = 'email';
    } else if (isEmailInput) {
      if (await trySendEmail()) sentVia = 'email';
      else if (await trySendWhatsApp()) sentVia = 'whatsapp';
    } else {
      if (await trySendWhatsApp()) sentVia = 'whatsapp';
      else if (await trySendEmail()) sentVia = 'email';
    }

    if (!sentVia) {
      await OTP.deleteOne({ phone: otpKey, purpose: 'password_reset' });
      return res.status(503).json({
        message: 'Could not deliver OTP via WhatsApp or Email for this account. Please contact your administrator.',
      });
    }

    return res.json({
      success: true,
      channel: sentVia,
      message:
        sentVia === 'whatsapp'
          ? 'OTP sent to your registered WhatsApp number.'
          : 'OTP sent to your registered Email address.',
    });
  } catch (error) {
    console.error('[ForgotPassword] sendForgotPasswordOtp error:', error);
    return res.status(500).json({ message: 'Failed to process password reset request.' });
  }
};

/**
 * POST /api/auth/forgot-password/verify-otp
 * Verifies the password reset OTP and returns a short-lived one-time reset token.
 */
export const verifyForgotPasswordOtp = async (req, res) => {
  try {
    const { identifier, otp, role = 'admin' } = req.body || {};
    const cleanedOtp = String(otp || '').trim();
    if (!identifier || !/^\d{6}$/.test(cleanedOtp)) {
      return res.status(400).json({ message: 'Valid identifier and 6-digit OTP are required.' });
    }

    const user = await findUserForPasswordReset(identifier, role, req.tenantId || null);
    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    const otpKey = `reset:${user._id.toString()}`;
    const otpCheck = await verifyAndConsumeOtpRecord(otpKey, cleanedOtp, 'password_reset');
    if (!otpCheck.valid) {
      return res.status(400).json({ message: otpCheck.reason || 'Invalid or expired OTP.' });
    }

    const pwdTs = user.passwordLastChanged ? new Date(user.passwordLastChanged).getTime() : 0;
    const resetToken = jwt.sign(
      {
        id: user._id.toString(),
        purpose: 'password_reset',
        pwdTs,
      },
      getJwtSecret(),
      { expiresIn: '10m' }
    );

    return res.json({
      success: true,
      resetToken,
      message: 'OTP verified. You can now set a new password.',
    });
  } catch (error) {
    console.error('[ForgotPassword] verifyForgotPasswordOtp error:', error);
    return res.status(500).json({ message: 'Failed to verify OTP.' });
  }
};

/**
 * POST /api/auth/forgot-password/reset-password
 * Sets a new password using a verified one-time resetToken and revokes all active sessions.
 */
export const resetPasswordWithOtpToken = async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body || {};
    const trimmedPassword = String(newPassword || '').trim();

    if (!resetToken || typeof resetToken !== 'string') {
      return res.status(400).json({ message: 'Valid reset session token is required.' });
    }
    if (trimmedPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(resetToken, getJwtSecret());
    } catch {
      return res.status(400).json({ message: 'Reset session expired or invalid. Please request a new OTP.' });
    }

    if (decoded?.purpose !== 'password_reset' || !decoded?.id) {
      return res.status(400).json({ message: 'Invalid password reset token.' });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    const currentPwdTs = user.passwordLastChanged ? new Date(user.passwordLastChanged).getTime() : 0;
    if (Number(decoded.pwdTs || 0) !== currentPwdTs) {
      return res.status(400).json({ message: 'This password reset token has already been used. Please request a new OTP.' });
    }

    const hashesToCheck = [
      user.password,
      ...(Array.isArray(user.previousPasswordHashes) ? user.previousPasswordHashes : []),
    ].filter(Boolean);
    for (const oldHash of hashesToCheck) {
      if (await bcrypt.compare(trimmedPassword, oldHash)) {
        return res.status(400).json({
          message: 'Please choose a new password that you have not used recently.',
        });
      }
    }

    if (!Array.isArray(user.previousPasswordHashes)) {
      user.previousPasswordHashes = [];
    }
    if (user.password) {
      user.previousPasswordHashes.unshift(user.password);
      if (user.previousPasswordHashes.length > 5) {
        user.previousPasswordHashes = user.previousPasswordHashes.slice(0, 5);
      }
    }

    user.password = trimmedPassword;
    user.passwordLastChanged = new Date();
    await user.save();

    await Session.updateMany(
      { userId: user._id, isRevoked: false },
      { $set: { isRevoked: true } }
    );

    await AuditLog.create({
      adminId: user._id,
      organizationId: user.organizationId || null,
      action: 'PASSWORD_RESET_OTP',
      targetType: 'User',
      targetId: user._id,
      ipAddress: req.ip,
    }).catch((err) => console.warn('[AuditLog] Failed to log password reset:', err.message));

    return res.json({
      success: true,
      message: 'Password reset successfully. Please sign in with your new password.',
    });
  } catch (error) {
    console.error('[ForgotPassword] resetPasswordWithOtpToken error:', error);
    return res.status(500).json({ message: 'Failed to reset password.' });
  }
};
