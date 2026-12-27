import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Patient from '../models/PaitentEditProfile.js';
import Receptionist from '../models/Receptionist.js';
import Notification from '../models/Notification.js';
import Organization from '../models/Organization.js';
import AuditLog from '../models/AuditLog.js';
import Session from '../models/Session.js';
import { parseUA } from '../utils/uaParser.js';
import { generatePatientId } from '../utils/idGenerator.js';
import { syncPatientDataToDependents } from '../utils/patientSync.js';
import { resolveOrganizationUrls } from '../utils/fileUrlResolver.js';
import { normalizeMobileLast10, hasDoctorOrOwnerPhoneInOrg } from '../utils/phoneUtils.js';
import { moveToTrash } from '../utils/trashHelper.js';
import { resolveMemberAndPermissions } from '../utils/teamPermissionsHelper.js';
import { getJwtSecret, resolveSessionExpiresIn } from '../utils/jwtConfig.js';
import { createUserSession } from '../utils/otpHelper.js';

const ALLOWED_PATIENT_SELF_FIELDS = new Set([
  'firstName', 'lastName', 'fullName', 'age', 'dob', 'gender', 'email',
  'bloodGroup', 'address', 'city', 'state', 'country', 'allergies',
  'currentMedications', 'medicalHistory', 'bloodPressure', 'weight', 'height',
  'profilePicture', 'idProof', 'insuranceDocument', 'emergencyContact', 'emergencyPhone'
]);

const ALLOWED_PATIENT_STAFF_FIELDS = new Set([
  ...ALLOWED_PATIENT_SELF_FIELDS,
  'mobile', 'notes', 'status', 'medicalAlert', 'customFields'
]);

const sanitizeUserResponse = (userDoc) => {
  const obj = typeof userDoc?.toObject === 'function' ? userDoc.toObject() : { ...userDoc };
  delete obj.password;
  delete obj.plainPassword;
  delete obj.previousPasswordHashes;
  delete obj.verificationOtp;
  delete obj.otpExpires;
  return obj;
};

// Update patient profile (requires auth)
export const updatePatientProfile = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const patientIdParam = req.params.id;
    const isStaff = ['admin', 'orgadmin', 'superadmin', 'receptionist', 'doctor'].includes(req.user.role);
    const isPatientSelf = req.user.role === 'patient';

    if (!isStaff && !isPatientSelf) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const existingPatient = await Patient.findOne({ _id: patientIdParam, organizationId: req.tenantId });
    if (!existingPatient) return res.status(404).json({ message: 'Patient not found' });

    if (isPatientSelf) {
      const userMobile = normalizeMobileLast10(req.user.mobile || '');
      const patientMobile = normalizeMobileLast10(existingPatient.mobile || '');
      const linkedSelf = existingPatient.userId && String(existingPatient.userId) === String(req.user._id);
      if (!linkedSelf && (!userMobile || userMobile !== patientMobile)) {
        return res.status(403).json({ message: 'Access denied' });
      }
    }

    const allowedKeys = isStaff ? ALLOWED_PATIENT_STAFF_FIELDS : ALLOWED_PATIENT_SELF_FIELDS;
    const sanitizedUpdate = {};
    for (const [key, value] of Object.entries(req.body || {})) {
      if (allowedKeys.has(key) && value !== undefined) {
        sanitizedUpdate[key] = value;
      }
    }

    const updatePatient = await Patient.findOneAndUpdate(
      { _id: patientIdParam, organizationId: req.tenantId },
      { $set: sanitizedUpdate },
      { new: true, runValidators: true }
    );
    if (!updatePatient) return res.status(404).json({ message: 'Patient not found' });

    // Propagate changes to dependent collections (Billing and Appointments)
    await syncPatientDataToDependents(req.tenantId, updatePatient.patientId, updatePatient._id, sanitizedUpdate);

    res.json(updatePatient);
  } catch (error) {
    console.error(error);
    res.status(400).json({ message: error.message });
  }
};

// Get all users (requires auth and tenant)
export const getAllUsers = async (req, res) => {
  try {
    const role = req.user?.role;
    if (!req.user || !['superadmin', 'orgadmin', 'admin', 'doctor', 'receptionist'].includes(role)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const safeProjection = '-password -previousPasswordHashes -verificationOtp -otpExpires';
    let users;

    if (role === 'superadmin') {
      const filter = req.tenantId ? { organizationId: req.tenantId } : {};
      users = await User.find(filter).select(safeProjection);
    } else {
      users = await User.find({ organizationId: req.tenantId }).select(safeProjection);
    }

    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Check if session is valid
export const checkSession = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const userObj = user.toObject();

    // Override organizationId dynamically with switched tenant context
    const activeOrgId = req.tenantId || user.organizationId;
    if (activeOrgId) {
      const OrganizationModel = mongoose.model('Organization');
      let activeOrg = await OrganizationModel.findById(activeOrgId).populate([
        { path: 'subscriptionId' },
        { path: 'ownerId', select: 'name email' }
      ]);
      if (activeOrg) {
        activeOrg = await resolveOrganizationUrls(activeOrg);
        userObj.organizationId = activeOrg;
      }
    }
    
    // Fallback for mobile
    if ((user.role === 'orgadmin' || user.role === 'admin') && !user.mobile && userObj.organizationId) {
      userObj.mobile = userObj.organizationId.phone || '';
    }

    if (user.role === 'patient') {
      const patientProfile = await Patient.findOne({ 
        mobile: user.mobile, 
        organizationId: userObj.organizationId?._id || userObj.organizationId 
      });
      if (patientProfile) {
        userObj.patientProfileId = patientProfile._id;
        userObj.patientId = patientProfile.patientId;
      }
    }

    // Add standardized organization object for UI branding
    if (userObj.organizationId) {
      const org = userObj.organizationId;
      const sub = org.subscriptionId;
      
      // Calculate Expiration
      let isSubscriptionExpired = false;
      let trialDaysRemaining = 0;
      
      const now = new Date();
      if (org.status === 'trial') {
        const trialEndDate = org.trialEndDate || sub?.trialEndDate;
        if (trialEndDate) {
          const trialEnd = new Date(trialEndDate);
          const gracePeriod = new Date(trialEnd.getTime() + 7 * 24 * 60 * 60 * 1000);
          isSubscriptionExpired = now > gracePeriod;
          trialDaysRemaining = Math.max(0, Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24)));
        } else {
          // Fallback if no trial date set
          isSubscriptionExpired = false;
          trialDaysRemaining = 14;
        }
      } else if (sub) {
        if (sub.status === 'expired') {
          isSubscriptionExpired = true;
        } else if (sub.endDate) {
          const gracePeriod = new Date(new Date(sub.endDate).getTime() + 7 * 24 * 60 * 60 * 1000);
          isSubscriptionExpired = now > gracePeriod;
        }
      }

      userObj.organization = {
        id: org._id,
        name: org.name,
        slug: org.slug,
        branding: org.branding,
        phone: org.phone,
        email: org.email,
        website: org.website || '',
        address: org.address,
        status: org.status,
        isSubscriptionExpired,
        trialDaysRemaining,
        plan: sub?.plan || (org.planType === 'PAID' ? 'basic' : 'free'),
        planName: sub?.planName || (org.planType === 'PAID' ? 'Active Plan' : 'Free Trial'),
        clinicType: org.clinicType,
        specialist: org.specialist,
        enabledModules: org.enabledModules,
        themePreference: org.themePreference || undefined
      };
      if (org.themePreference) {
        userObj.themePreference = org.themePreference;
      }
    }

    const resolvedTeamAuth = await resolveMemberAndPermissions(
      userObj,
      userObj.organizationId?._id || userObj.organizationId || activeOrgId || null
    );
    userObj.permissions = resolvedTeamAuth.permissions;
    userObj.serviceAccess = resolvedTeamAuth.serviceAccess;
    userObj.newYearCelebration = {
      celebratedYear: userObj.newYearCelebration?.celebratedYear ?? null,
      trashedYear: userObj.newYearCelebration?.trashedYear ?? null,
    };

    res.json({ message: 'Session is valid', user: userObj });
  } catch (error) {
    console.error('Check session error:', error);
    res.status(500).json({ message: 'Error checking session' });
  }
};

// Get single user (requires auth)
export const getUser = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const user = await User.findById(req.params.id).select('-password -previousPasswordHashes -verificationOtp -otpExpires');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isSelf = String(req.user._id) === String(user._id);
    const isSuperAdmin = req.user.role === 'superadmin';
    const isClinicStaffInSameTenant =
      ['orgadmin', 'admin', 'doctor', 'receptionist'].includes(req.user.role) &&
      req.tenantId &&
      user.organizationId &&
      String(user.organizationId) === String(req.tenantId);

    if (!isSelf && !isSuperAdmin && !isClinicStaffInSameTenant) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const userObj = sanitizeUserResponse(user);

    // Override organizationId dynamically with switched tenant context
    const activeOrgId = req.tenantId || user.organizationId;
    if (activeOrgId) {
      const OrganizationModel = mongoose.model('Organization');
      let activeOrg = await OrganizationModel.findById(activeOrgId).select('phone email website address name branding prescriptionTemplate');
      if (activeOrg) {
        activeOrg = await resolveOrganizationUrls(activeOrg);
        userObj.organizationId = activeOrg;
      }
    }

    // Fallback for mobile if it's an orgadmin/admin and mobile is missing
    if ((user.role === 'orgadmin' || user.role === 'admin') && !user.mobile && userObj.organizationId) {
      userObj.mobile = userObj.organizationId.phone || '';
    }

    res.json(userObj);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Create new user (public signup) - Patient accounts only
export const signup = async (req, res) => {
  try {
    const { name, mobile, password, age, role, organizationId: bodyOrgId } = req.body;

    // 1. Initial Normalization & Validation — block self-assigning privileged/staff roles
    const normalizedRole = String(role || 'patient').toLowerCase().trim();
    if (normalizedRole !== 'patient') {
      return res.status(403).json({ message: 'Staff and admin accounts must be created by a clinic administrator.' });
    }

    const trimmedName = String(name || '').trim();
    const rawMobile = String(mobile || '').trim();
    const trimmedPassword = String(password || '').trim();
    const ageNum = age !== undefined ? Number(age) : undefined;
    const requestedOrgId = req.tenantId || bodyOrgId || null;
    let targetOrgId = null;
    if (requestedOrgId) {
      if (!mongoose.Types.ObjectId.isValid(requestedOrgId)) {
        return res.status(400).json({ message: 'Invalid organization identifier' });
      }
      const orgExists = await Organization.exists({ _id: requestedOrgId });
      if (!orgExists) {
        return res.status(404).json({ message: 'Organization not found' });
      }
      targetOrgId = requestedOrgId;
    }

    if (!trimmedName || !rawMobile || !trimmedPassword) {
      return res.status(400).json({ message: 'Name, mobile, and password are required' });
    }

    // Robust mobile normalization: remove non-digits and take last 10 digits
    let normalizedMobile = rawMobile.replace(/\D/g, '');
    if (normalizedMobile.length > 10) {
      normalizedMobile = normalizedMobile.slice(-10);
    }

    if (normalizedMobile.length !== 10) {
      console.warn(`[Signup] Validation failed: Mobile ${rawMobile} normalized to ${normalizedMobile}`);
      return res.status(400).json({ message: 'Invalid mobile number. Please provide a 10-digit number.' });
    }

    if (trimmedPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }



    // 2. Check for existing user
    // In a multi-tenant system, a user might exist globally or per tenant.
    // Here we check globally first to see if they're trying to use a number already taken.
    const existingUser = await User.findOne({ mobile: normalizedMobile, organizationId: targetOrgId });
    if (existingUser) {
      if (normalizedRole === 'receptionist' && ['orgadmin', 'admin', 'superadmin', 'doctor'].includes(existingUser.role)) {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
      return res.status(400).json({ message: 'A user with this mobile number is already registered in this organization.' });
    }

    if (normalizedRole === 'receptionist' && targetOrgId) {
      const hasConflict = await hasDoctorOrOwnerPhoneInOrg({
        organizationId: targetOrgId,
        mobileLast10: normalizedMobile
      });
      if (hasConflict) {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
    }

    // 3. Create User record
    const newUser = new User({
      name: trimmedName,
      mobile: normalizedMobile,
      password: trimmedPassword, // Model handles hashing
      role: normalizedRole,
      age: ageNum,
      organizationId: targetOrgId
    });

    await newUser.save();

    // 4. Create Profile Record
    try {
      if (normalizedRole === 'patient') {
        // Check if a patient already exists with this mobile number in the organization
        let patientProfile = await Patient.findOne({ mobile: normalizedMobile, organizationId: targetOrgId });

        if (patientProfile) {
          // If a patient profile exists, it might not be linked to this new user ID.
          // But our system currently expects Patient._id to be the user._id for some profile views.
          // However, we can't change Patient._id. So we update other fields to match User if needed.
          // For future, we should probably have a 'userId' field in Patient model.
          
          // For now, let's at least ensure the existing profile is used.
          // Note: If we need Patient._id to be User._id, we may need a migration or a change in how we query.
          // But preventing duplicates is the first priority.
          
          patientProfile.fullName = trimmedName;
          patientProfile.firstName = trimmedName.split(' ')[0] || trimmedName;
          patientProfile.lastName = trimmedName.split(' ').slice(1).join(' ') || '';
          patientProfile.age = ageNum;
          // Important: We don't change the patientId or _id here.
          await patientProfile.save();
        } else {
          // No existing patient, create a new one
          const patientId = await generatePatientId(targetOrgId);
          patientProfile = new Patient({
            organizationId: targetOrgId,
            patientId,
            firstName: trimmedName.split(' ')[0] || trimmedName,
            lastName: trimmedName.split(' ').slice(1).join(' ') || '',
            fullName: trimmedName,
            mobile: normalizedMobile,
            age: ageNum
          });
          await patientProfile.save();
        }
      } else if (normalizedRole === 'receptionist') {
        if (!targetOrgId) {
          await User.findByIdAndDelete(newUser._id);
          return res.status(400).json({ message: 'Organization context is required for receptionist signup.' });
        }
        const receptionistProfile = new Receptionist({
          organizationId: targetOrgId,
          receptionistId: `REC${newUser._id.toString().slice(-6).toUpperCase()}`,
          name: trimmedName,
          phone: normalizedMobile
        });
        await receptionistProfile.save();
      }
    } catch (profileError) {
      console.error('[Signup] Profile Creation Error, Rolling back user:', profileError);
      // Manual Rollback Strategy
      await User.findByIdAndDelete(newUser._id);
      throw profileError;
    }

    console.log(`[Signup] Successfully created user ${newUser._id}`);

    // 6. Generate JWT, create active Session, and Respond
    const token = jwt.sign(
      { id: newUser._id, role: newUser.role, organizationId: newUser.organizationId },
      getJwtSecret(),
      { expiresIn: '24h' }
    );
    await createUserSession({
      req,
      userId: newUser._id,
      organizationId: newUser.organizationId || null,
      token,
    });

    res.status(201).json({
      message: 'User created successfully',
      token,
      user: {
        id: newUser._id,
        name: newUser.name,
        mobile: newUser.mobile,
        role: newUser.role,
        organizationId: newUser.organizationId
      }
    });

    // Fire-and-forget notification
    Notification.create({
      message: `New ${newUser.role} registered: ${newUser.name}`,
      type: 'info',
      category: 'user_registration',
      userId: newUser._id,
      organizationId: targetOrgId
    }).catch(err => console.error('[Signup] Notification error:', err.message));

  } catch (error) {
    console.error('[Signup] Critical Error:', error);

    if (error.code === 11000) {
      return res.status(400).json({ message: 'Mobile number or email already in use.' });
    }
    res.status(500).json({ message: 'Internal server error during registration.' });
  }
};

// Login user (Unified: supporting email or mobile)
export const login = async (req, res) => {
  try {
    const { identifier, password, role, rememberMe = false } = req.body; // 'identifier' can be email or mobile

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Email/Mobile and password are required' });
    }

    const trimmedPassword = String(password).trim();
    const normalizedRole = String(role || 'patient').toLowerCase().trim();

    // Check if identifier is email or mobile
    const isEmail = identifier.includes('@');
    let query = {};
    
    if (isEmail) {
      query = { email: identifier.trim().toLowerCase() };
    } else {
      // Normalize mobile: remove non-digits and take last 10 digits
      let normalizedMobile = identifier.replace(/\D/g, '');
      if (normalizedMobile.length > 10) {
        normalizedMobile = normalizedMobile.slice(-10);
      }
      if (normalizedMobile.length !== 10) {
        return res.status(400).json({ message: 'Invalid mobile number. Please provide a 10-digit number or valid email.' });
      }
      query = { mobile: normalizedMobile };
    }

    // 2. Prepare Role Filter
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

    // 3. Find User (scope mobile patient logins to req.tenantId when available)
    const tenantScope = !isEmail && req.tenantId && normalizedRole === 'patient'
      ? { organizationId: req.tenantId }
      : {};
    const user = await User.findOne({ ...query, ...roleFilter, ...tenantScope }).populate('organizationId');

    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // 3. Verify Role
    // Handle role groups: 'staff' can be receptionist or admin (doctor)
    const userRole = user.role.toLowerCase().trim();
    let roleMatch = false;

    if (normalizedRole === 'staff') {
      roleMatch = ['receptionist', 'admin', 'doctor'].includes(userRole);
    } else if (normalizedRole === 'admin') {
      roleMatch = ['admin', 'orgadmin', 'superadmin', 'doctor'].includes(userRole);
    } else if (normalizedRole === 'pharmacy') {
      roleMatch = userRole === 'pharmacy';
    } else {
      roleMatch = userRole === normalizedRole;
    }

    if (!roleMatch) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // 4. Verify Password
    const isMatch = await bcrypt.compare(trimmedPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    // 5. Success - Generate Token, create Session & Respond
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

    // Fetch patient info if it's a patient
    let patientId = null;
    let patientProfileId = null;
    if (user.role === 'patient') {
      const patientProfile = await Patient.findOne({ 
        mobile: user.mobile, 
        organizationId: user.organizationId?._id || user.organizationId 
      });
      if (patientProfile) {
        patientId = patientProfile.patientId;
        patientProfileId = patientProfile._id;
      }
    }

    const resolvedOrg = user.organizationId ? await resolveOrganizationUrls(user.organizationId) : null;
    const resolvedTeamAuth = await resolveMemberAndPermissions(
      user,
      user.organizationId?._id || user.organizationId || null
    );
    // Filter sensitive data
    const userResponse = {
      id: user._id,
      name: user.name,
      mobile: user.mobile || (user.organizationId?.phone) || null,
      email: user.email,
      role: user.role,
      patientId: patientId, // The PATXXXX string
      patientProfileId: patientProfileId, // The MongoDB ObjectId
      organizationId: user.organizationId?._id || user.organizationId,
      themePreference: resolvedOrg ? (resolvedOrg.themePreference || undefined) : (user.themePreference || undefined),
      newYearCelebration: {
        celebratedYear: user.newYearCelebration?.celebratedYear ?? null,
        trashedYear: user.newYearCelebration?.trashedYear ?? null,
      },
      permissions: resolvedTeamAuth.permissions,
      serviceAccess: resolvedTeamAuth.serviceAccess,
      organization: resolvedOrg ? {
        id: resolvedOrg._id,
        name: resolvedOrg.name,
        slug: resolvedOrg.slug,
        status: resolvedOrg.status,
        branding: resolvedOrg.branding,
        address: resolvedOrg.address,
        phone: resolvedOrg.phone,
        email: resolvedOrg.email,
        website: resolvedOrg.website || '',
        clinicType: resolvedOrg.clinicType,
        specialist: resolvedOrg.specialist,
        enabledModules: resolvedOrg.enabledModules,
        themePreference: resolvedOrg.themePreference || undefined
      } : null
    };

    res.json({
      message: 'Login successful',
      token,
      user: userResponse
    });

  } catch (error) {
    console.error('[Login] Critical Error:', error);
    res.status(500).json({ message: 'Internal server error during login.' });
  }
};

// Admin login (email + password)
export const adminLogin = async (req, res) => {
  try {
    const { email, password, rememberMe = false } = req.body;

    // Validate required fields
    if (!email || !email.trim()) {
      return res.status(400).json({ message: 'Email is required' });
    }

    if (!password || !password.trim()) {
      return res.status(400).json({ message: 'Password is required' });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = String(password).trim();



    const user = await User.findOne({ email: trimmedEmail });
    if (!user) return res.status(400).json({ message: 'Invalid email or password' });

    // Check if user has orgadmin role (clinic owner) - regular admin uses mobile login
    if (user.role !== 'orgadmin' && user.role !== 'admin' && user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Access denied. Admin privileges required.' });
    }

    const isMatch = await bcrypt.compare(trimmedPassword, user.password);
    if (!isMatch) {
      // Check if it's an old password
      if (user.previousPasswordHashes && user.previousPasswordHashes.length > 0) {
        for (const oldHash of user.previousPasswordHashes) {
          const isOldMatch = await bcrypt.compare(trimmedPassword, oldHash);
          if (isOldMatch) {
            const daysAgo = Math.floor((new Date() - new Date(user.passwordLastChanged)) / (1000 * 60 * 60 * 24));
            return res.status(400).json({
              message: `Your password was changed ${daysAgo === 0 ? 'today' : daysAgo === 1 ? '1 day ago' : `${daysAgo} days ago`}. If you didn't change it, please contact support.`,
              isOldPassword: true
            });
          }
        }
      }
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Populate organization info for tenant isolation
    try {
      await user.populate({
        path: 'organizationId',
        populate: { path: 'subscriptionId' }
      });
    } catch (populateError) {
      console.error('Error populating organization:', populateError);
      // Continue without organization data if populate fails
    }

    // Generate JWT token - include organizationId for context
    const token = jwt.sign(
      { id: user._id, role: user.role, organizationId: user.organizationId?._id || user.organizationId || null },
      getJwtSecret(),
      { expiresIn: resolveSessionExpiresIn(Boolean(rememberMe)) }
    );

    // Create a new session tracking record
    await createUserSession({
      req,
      userId: user._id,
      organizationId: user.organizationId?._id || user.organizationId || null,
      token,
    });

    const resolvedOrg = user.organizationId ? await resolveOrganizationUrls(user.organizationId) : null;
    const resolvedTeamAuth = await resolveMemberAndPermissions(
      user,
      user.organizationId?._id || user.organizationId || null
    );
    res.json({
      message: 'Admin login successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile || (user.organizationId?.phone) || null,
        role: user.role,
        organizationId: user.organizationId?._id || user.organizationId,
        themePreference: resolvedOrg ? (resolvedOrg.themePreference || undefined) : (user.themePreference || undefined),
        newYearCelebration: {
          celebratedYear: user.newYearCelebration?.celebratedYear ?? null,
          trashedYear: user.newYearCelebration?.trashedYear ?? null,
        },
        permissions: resolvedTeamAuth.permissions,
        serviceAccess: resolvedTeamAuth.serviceAccess,
        organization: resolvedOrg ? {
          id: resolvedOrg._id,
          name: resolvedOrg.name,
          slug: resolvedOrg.slug,
          subdomain: resolvedOrg.subdomain,
          branding: resolvedOrg.branding,
          address: resolvedOrg.address,
          phone: resolvedOrg.phone,
          email: resolvedOrg.email,
          website: resolvedOrg.website || '',
          plan: resolvedOrg.subscriptionId?.plan || (resolvedOrg.planType === 'PAID' ? 'basic' : 'free'),
          planName: resolvedOrg.subscriptionId?.planName || (resolvedOrg.planType === 'PAID' ? 'Active Plan' : 'Free Trial'),
          clinicType: resolvedOrg.clinicType,
          specialist: resolvedOrg.specialist,
          enabledModules: resolvedOrg.enabledModules,
          themePreference: resolvedOrg.themePreference || undefined
        } : null
      }
    });
  } catch (error) {
    console.error('Admin login error:', error);
    // Provide more specific error message based on error type
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: 'Invalid input data: ' + error.message });
    } else if (error.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid data format' });
    } else if (error.name === 'MongoError' || error.code === 11000) {
      return res.status(400).json({ message: 'Duplicate entry' });
    }
    res.status(500).json({ message: 'Server error during login. Please try again later.' });
  }
};

// Super Admin login (email + password) - Only for superadmin role
export const superAdminLogin = async (req, res) => {
  try {
    const { email, password, rememberMe = false } = req.body;

    // Validate required fields
    if (!email || !email.trim()) {
      return res.status(400).json({ message: 'Email is required' });
    }

    if (!password || !password.trim()) {
      return res.status(400).json({ message: 'Password is required' });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = String(password).trim();



    const user = await User.findOne({ email: trimmedEmail });
    if (!user) return res.status(400).json({ message: 'Invalid email or password' });

    // Only allow superadmin role
    if (user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Access denied. Super Admin privileges required.' });
    }

    const isMatch = await bcrypt.compare(trimmedPassword, user.password);
    if (!isMatch) {
      // Check if it's an old password
      if (user.previousPasswordHashes && user.previousPasswordHashes.length > 0) {
        for (const oldHash of user.previousPasswordHashes) {
          const isOldMatch = await bcrypt.compare(trimmedPassword, oldHash);
          if (isOldMatch) {
            const daysAgo = Math.floor((new Date() - new Date(user.passwordLastChanged)) / (1000 * 60 * 60 * 24));
            return res.status(400).json({
              message: `Your password was changed ${daysAgo === 0 ? 'today' : daysAgo === 1 ? '1 day ago' : `${daysAgo} days ago`}. If you didn't change it, please contact support.`,
              isOldPassword: true
            });
          }
        }
      }
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, role: user.role },
      getJwtSecret(),
      { expiresIn: resolveSessionExpiresIn(Boolean(rememberMe)) }
    );

    // Create a new session tracking record
    await createUserSession({
      req,
      userId: user._id,
      organizationId: null,
      token,
    });

    res.json({
      message: 'Super Admin login successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Super Admin login error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Update user profile
export const updateUserProfile = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ message: 'User not found' });

    const isSelf = req.user._id.toString() === targetUser._id.toString();
    const isSuperAdmin = req.user.role === 'superadmin';
    const isSameOrgAdmin =
      ['admin', 'orgadmin'].includes(req.user.role) &&
      req.tenantId &&
      targetUser.organizationId &&
      targetUser.organizationId.toString() === req.tenantId.toString();

    if (!isSelf && !isSuperAdmin && !isSameOrgAdmin) {
      return res.status(403).json({ message: 'Not authorized to update this user profile' });
    }

    if (!isSelf && !isSuperAdmin && ['orgadmin', 'superadmin'].includes(targetUser.role)) {
      return res.status(403).json({ message: 'Not authorized to modify this administrator account' });
    }

    const ALLOWED_USER_PROFILE_FIELDS = new Set([
      'name', 'age', 'gender', 'bloodGroup', 'address', 'city', 'state', 'country',
      'profilePicture', 'idProof', 'insuranceDocument', 'themePreference',
      'newYearCelebration', 'clinicalSignature', 'allergies', 'currentMedications',
      'medicalHistory', 'bloodPressure', 'weight', 'height', 'dateOfBirth', 'email'
    ]);
    if (isSuperAdmin || isSameOrgAdmin) {
      ALLOWED_USER_PROFILE_FIELDS.add('mobile');
    }

    const filteredUpdateData = {};
    for (const [key, value] of Object.entries(req.body || {})) {
      if (ALLOWED_USER_PROFILE_FIELDS.has(key) && value !== undefined && value !== null && value !== '') {
        filteredUpdateData[key] = key === 'email' ? String(value).trim().toLowerCase() : value;
      }
    }

    if (isSuperAdmin) {
      if (req.body?.role !== undefined && req.body.role !== '') filteredUpdateData.role = req.body.role;
      if (req.body?.organizationId !== undefined && req.body.organizationId !== '') {
        filteredUpdateData.organizationId = req.body.organizationId;
      }
    }

    // Persist clinic theme strictly on the active tenant Organization (never bleed across multi-clinic owners)
    const activeTenantOrgId = req.tenantId || targetUser.organizationId?._id || targetUser.organizationId;
    const requestedThemePref = filteredUpdateData.themePreference;
    if (
      requestedThemePref &&
      typeof requestedThemePref === 'object' &&
      activeTenantOrgId &&
      ['admin', 'orgadmin', 'superadmin'].includes(String(req.user.role || targetUser.role || '').toLowerCase())
    ) {
      await Organization.findByIdAndUpdate(
        activeTenantOrgId,
        { $set: { themePreference: requestedThemePref } },
        { new: true }
      );
      // Do not overwrite user's home-org themePreference when editing a switched branch organization
      if (
        targetUser.organizationId &&
        targetUser.organizationId.toString() !== activeTenantOrgId.toString()
      ) {
        delete filteredUpdateData.themePreference;
      }
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      filteredUpdateData,
      { new: true, runValidators: true }
    ).populate('organizationId', 'phone email website address name branding prescriptionTemplate themePreference');
    
    if (!updatedUser) return res.status(404).json({ message: 'User not found' });

    const resolvedActiveOrg = activeTenantOrgId
      ? await Organization.findById(activeTenantOrgId).select('themePreference')
      : null;

    // Fallback for mobile & strip sensitive fields
    const userObj = sanitizeUserResponse(updatedUser);
    if ((updatedUser.role === 'orgadmin' || updatedUser.role === 'admin') && !updatedUser.mobile && updatedUser.organizationId) {
      userObj.mobile = updatedUser.organizationId.phone || '';
    }

    if (userObj.organizationId) {
      userObj.organizationId = await resolveOrganizationUrls(userObj.organizationId);
      if (resolvedActiveOrg?.themePreference) {
        if (typeof userObj.organizationId === 'object') {
          userObj.organizationId.themePreference = resolvedActiveOrg.themePreference;
        }
      }
    }
    if (resolvedActiveOrg?.themePreference) {
      userObj.themePreference = resolvedActiveOrg.themePreference;
    }
    
    // Log the update
    await AuditLog.create({
      adminId: req.user._id || req.user.id,
      organizationId: updatedUser.organizationId?._id || updatedUser.organizationId,
      action: 'UPDATE_PROFILE',
      targetType: 'User',
      targetId: updatedUser._id,
      details: { updatedFields: Object.keys(filteredUpdateData) },
      ipAddress: req.ip
    });

    res.json(userObj);
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(400).json({ message: error.message });
  }
};


// Update user password
export const updateUserPassword = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isSelf = req.user._id.toString() === user._id.toString();
    const isSuperAdmin = req.user.role === 'superadmin';
    const isSameOrgAdmin =
      ['admin', 'orgadmin'].includes(req.user.role) &&
      req.tenantId &&
      user.organizationId &&
      user.organizationId.toString() === req.tenantId.toString();

    if (!isSelf && !isSuperAdmin && !isSameOrgAdmin) {
      return res.status(403).json({ message: 'Not authorized to change this user password' });
    }

    if (!isSelf && !isSuperAdmin && ['orgadmin', 'superadmin'].includes(user.role)) {
      return res.status(403).json({ message: 'Not authorized to change this administrator password' });
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }

    if (!isSuperAdmin) {
      if (!currentPassword || typeof currentPassword !== 'string') {
        return res.status(400).json({ message: 'Current password is required' });
      }
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) return res.status(400).json({ message: 'Current password is incorrect' });
    }

    // Store old hash in history (keep last 5)
    if (!user.previousPasswordHashes) user.previousPasswordHashes = [];
    user.previousPasswordHashes.unshift(user.password);
    if (user.previousPasswordHashes.length > 5) {
      user.previousPasswordHashes = user.previousPasswordHashes.slice(0, 5);
    }

    user.password = newPassword.trim(); // Let User model pre-save hook handle hashing
    user.passwordLastChanged = new Date();
    await user.save();

    // Revoke all active sessions so old tokens cannot persist after password rotation
    await Session.updateMany({ userId: user._id, isRevoked: false }, { $set: { isRevoked: true } });

    // Log the password change
    await AuditLog.create({
      adminId: req.user.id,
      organizationId: user.organizationId,
      action: 'PASSWORD_CHANGE',
      targetType: 'User',
      targetId: user._id,
      ipAddress: req.ip
    });

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Create admin user (only for superadmin)
export const createAdmin = async (req, res) => {
  try {
    const { name, email, password, organizationId } = req.body;

    // 1. Authorization Check
    if (!req.user || req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Access denied. Only super admins can create clinic administrators.' });
    }

    // 2. Validation & Normalization
    const trimmedName = String(name || '').trim();
    const trimmedEmail = String(email || '').trim().toLowerCase();
    const trimmedPassword = String(password || '').trim();
    const targetOrgId = organizationId || req.tenantId;

    if (!trimmedName || !trimmedEmail || !trimmedPassword || !targetOrgId) {
      return res.status(400).json({ message: 'Name, email, password, and organization context are required' });
    }

    if (trimmedPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    console.log(`[CreateAdmin] Attempt for ${trimmedEmail}`);

    // 3. Check for existing user
    const existingUser = await User.findOne({ email: trimmedEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'A user with this email already exists.' });
    }

    const newAdmin = new User({
      name: trimmedName,
      email: trimmedEmail,
      password: trimmedPassword,
      role: 'admin',
      organizationId: targetOrgId
    });

    await newAdmin.save();
    console.log(`[CreateAdmin] Successfully created: ${newAdmin._id}`);

    res.status(201).json({
      message: 'Admin created successfully',
      user: {
        id: newAdmin._id,
        name: newAdmin.name,
        email: newAdmin.email,
        role: newAdmin.role
      }
    });
  } catch (error) {
    console.error('[CreateAdmin] Critical Error:', error);
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Email address already in use.' });
    }
    res.status(500).json({ message: 'Internal server error during admin creation.' });
  }
};

// Create generic user (for admin/orgadmin/superadmin)
export const createUser = async (req, res) => {
  try {
    const { name, mobile, password, role, age, gender, patientObjectId } = req.body;

    // 1. Authorization Check
    if (!req.user || !['admin', 'orgadmin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied. Only administrators can create users.' });
    }

    // 2. Identify Target Organization (never allow non-superadmin to override tenant via body)
    let organizationId =
      req.user.role === 'superadmin'
        ? (req.body?.organizationId || req.tenantId || req.user.organizationId)
        : (req.tenantId || req.user.organizationId?._id || req.user.organizationId);

    // Fallback for orgadmin who might not have organizationId on their user object yet
    if (!organizationId && (req.user.role === 'orgadmin' || req.user.role === 'admin')) {
      const Organization = mongoose.model('Organization');
      const ownedOrg = await Organization.findOne({ ownerId: req.user._id });
      organizationId = ownedOrg?._id;
    }

    if (!organizationId) {
      return res.status(400).json({ message: 'Organization context not found. Cannot create user.' });
    }

    // 3. Validation & Normalization
    const trimmedName = String(name || '').trim();
    const rawMobile = String(mobile || '').trim();
    const trimmedPassword = String(password || '').trim();
    const targetRole = String(role || 'receptionist').toLowerCase();

    if (!['doctor', 'receptionist', 'patient'].includes(targetRole)) {
      return res.status(400).json({ message: 'Invalid role. Supported roles are doctor, receptionist, and patient.' });
    }

    if (!trimmedName || !rawMobile || !trimmedPassword) {
      return res.status(400).json({ message: 'Name, mobile, and password are required' });
    }

    // Robust mobile normalization: remove non-digits and take last 10 digits
    let normalizedMobile = rawMobile.replace(/\D/g, '');
    if (normalizedMobile.length > 10) {
      normalizedMobile = normalizedMobile.slice(-10);
    }

    if (normalizedMobile.length !== 10) {
      return res.status(400).json({ message: 'Invalid mobile number. Please provide a 10-digit number.' });
    }

    if (trimmedPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    // 4. Prevent doctor/owner and receptionist mobile overlap, and only auto-heal same-role orphans
    if (targetRole === 'receptionist') {
      const hasDoctorConflict = await hasDoctorOrOwnerPhoneInOrg({
        organizationId,
        mobileLast10: normalizedMobile,
        requesterUser: req.user
      });
      if (hasDoctorConflict) {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
    }

    if (targetRole === 'doctor') {
      const ReceptionistModel = mongoose.model('Receptionist');
      const orgReceptionists = await ReceptionistModel.find({ organizationId }).select('phone').lean();
      const hasRecepPhoneConflict = orgReceptionists.some(
        (rec) => normalizeMobileLast10(rec.phone) === normalizedMobile
      );
      if (hasRecepPhoneConflict) {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
    }

    const existingUser = await User.findOne({ mobile: normalizedMobile, organizationId });
    if (existingUser) {
      const existingRole = existingUser.role?.toLowerCase().trim();

      if (targetRole === 'receptionist' && ['orgadmin', 'admin', 'superadmin', 'doctor'].includes(existingRole)) {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
      if (targetRole === 'doctor' && existingRole === 'receptionist') {
        return res.status(400).json({ message: "Mobile number can't be the same for doctor and staff." });
      }
      if (['orgadmin', 'admin', 'superadmin'].includes(existingRole)) {
        return res.status(400).json({ message: 'This mobile number is already registered with the clinic owner/admin account. Please use a different mobile number.' });
      }

      // Only auto-heal an orphaned User record when its role matches targetRole
      if (targetRole === 'receptionist' && existingRole === 'receptionist') {
        const ReceptionistModel = mongoose.model('Receptionist');
        const orgReceptionists = await ReceptionistModel.find({ organizationId }).select('phone').lean();
        const recepExists = orgReceptionists.some(
          (rec) => normalizeMobileLast10(rec.phone) === normalizedMobile
        );
        if (!recepExists) {
          await User.deleteOne({ _id: existingUser._id });
          console.log(`[AutoHeal] Deleted orphaned receptionist User record for mobile: ${normalizedMobile}`);
        } else {
          return res.status(400).json({ message: 'A user with this mobile number is already registered in this organization.' });
        }
      } else if (targetRole === 'doctor' && existingRole === 'doctor') {
        const DoctorModel = mongoose.model('Doctor');
        const orgDoctors = await DoctorModel.find({ organizationId }).select('phone').lean();
        const docExists = orgDoctors.some(
          (doc) => normalizeMobileLast10(doc.phone) === normalizedMobile
        );
        if (!docExists) {
          await User.deleteOne({ _id: existingUser._id });
          console.log(`[AutoHeal] Deleted orphaned doctor User record for mobile: ${normalizedMobile}`);
        } else {
          return res.status(400).json({ message: 'A user with this mobile number is already registered in this organization.' });
        }
      } else {
        return res.status(400).json({ message: 'A user with this mobile number is already registered in this organization.' });
      }
    }

    // 5. Atomic Creation
    const newUser = new User({
      name: trimmedName,
      mobile: normalizedMobile,
      password: trimmedPassword,
      role: targetRole,
      age: age || undefined,
      gender: gender || undefined,
      organizationId
    });
    
    await newUser.save();

    try {
      if (targetRole === 'receptionist') {
        const receptionistProfile = new Receptionist({
          organizationId,
          receptionistId: `REC${newUser._id.toString().slice(-6).toUpperCase()}`,
          name: trimmedName,
          phone: normalizedMobile
        });
        await receptionistProfile.save();
      } else if (targetRole === 'doctor') {
        const Doctor = mongoose.model('Doctor');
        const doctorProfile = new Doctor({
          organizationId,
          doctorId: `DOC${newUser._id.toString().slice(-6).toUpperCase()}`,
          name: trimmedName,
          phone: normalizedMobile,
          specialization: 'General', // Default, can be updated later
          status: 'Active'
        });
        await doctorProfile.save();
      } else if (targetRole === 'patient') {
        // Find existing patient by provided ID or mobile
        let patientProfile;
        if (patientObjectId) {
          patientProfile = await Patient.findOne({ _id: patientObjectId, organizationId });
        } else {
          patientProfile = await Patient.findOne({ mobile: normalizedMobile, organizationId });
        }

        if (patientProfile) {
          patientProfile.fullName = trimmedName;
          patientProfile.firstName = trimmedName.split(' ')[0] || trimmedName;
          patientProfile.lastName = trimmedName.split(' ').slice(1).join(' ') || '';
          if (age) patientProfile.age = age;
          if (gender) patientProfile.gender = gender;
          await patientProfile.save();
        } else {
          const patientId = await generatePatientId(organizationId);
          patientProfile = new Patient({
            organizationId,
            patientId,
            firstName: trimmedName.split(' ')[0] || trimmedName,
            lastName: trimmedName.split(' ').slice(1).join(' ') || '',
            fullName: trimmedName,
            mobile: normalizedMobile,
            age,
            gender
          });
          await patientProfile.save();
        }
      }
    } catch (profileError) {
      console.error('[CreateUser] Profile Creation Error, Rolling back user:', profileError);
      await User.findByIdAndDelete(newUser._id);
      throw profileError;
    }

    // 6. Respond
    res.status(201).json({
      message: `${targetRole.charAt(0).toUpperCase() + targetRole.slice(1)} created successfully`,
      user: {
        id: newUser._id,
        name: newUser.name,
        mobile: newUser.mobile,
        role: newUser.role,
        organizationId: newUser.organizationId
      }
    });

  } catch (error) {
    console.error('[CreateUser] Critical Error:', error);
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Mobile number already in use.' });
    }
    res.status(500).json({ message: 'Internal server error during user creation.' });
  }
};

// Delete user (Super admin, orgadmin, admin)
export const deleteUser = async (req, res) => {
  try {
    const userId = req.params.id;

    // Prevent super admin from deleting themselves
    if (userId === req.user._id.toString()) {
      return res.status(400).json({ message: 'Cannot delete your own account' });
    }

    // Find the user to check their role
    const userToDelete = await User.findById(userId);
    if (!userToDelete) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check permission based on role
    const currentUserRole = req.user.role;
    const userToDeleteRole = userToDelete.role;
    const userTenantId = userToDelete.organizationId?.toString();
    const currentTenantId = req.tenantId?.toString();

    console.log(`[DeleteUser] Attempt by ${req.user.name} (${currentUserRole}, Org: ${currentTenantId}) to delete ${userToDelete.name} (${userToDeleteRole}, Org: ${userTenantId})`);

    // Superadmin can delete anyone except themselves and other superadmins
    if (currentUserRole === 'superadmin') {
      if (userToDeleteRole === 'superadmin') {
        return res.status(403).json({ message: 'Cannot delete superadmin' });
      }
    }
    // Orgadmin/Admin can delete staff within their organization
    else if (currentUserRole === 'orgadmin' || currentUserRole === 'admin') {
      // Permission restriction
      if (!['receptionist', 'doctor', 'patient'].includes(userToDeleteRole)) {
        console.warn(`[DeleteUser] Forbidden: Role mismatch. ${currentUserRole} tried to delete ${userToDeleteRole}`);
        return res.status(403).json({ message: 'Can only delete staff or patient users' });
      }
      
      // Organization restriction
      if (userTenantId !== currentTenantId) {
        console.warn(`[DeleteUser] Forbidden: Org mismatch. Current: ${currentTenantId}, Target: ${userTenantId}`);
        return res.status(403).json({ message: 'Cannot delete user from different organization' });
      }
    }
    else {
      console.warn(`[DeleteUser] Forbidden: User role ${currentUserRole} has no deletion privileges`);
      return res.status(403).json({ message: 'Not authorized to delete users' });
    }

    // Cascading deletion for specialized profiles
    const companions = [];
    try {
      if (userToDeleteRole === 'doctor') {
        const Doctor = mongoose.model('Doctor');
        const deletedDoctor = await Doctor.findOneAndDelete({ $or: [{ doctorId: userId }, { _id: userId }, { mobile: userToDelete.mobile, organizationId: userToDelete.organizationId }] });
        if (deletedDoctor) companions.push({ modelName: 'Doctor', doc: deletedDoctor });
      } else if (userToDeleteRole === 'receptionist') {
        const Receptionist = mongoose.model('Receptionist');
        const deletedRecep = await Receptionist.findOneAndDelete({ $or: [{ receptionistId: userId }, { _id: userId }, { phone: userToDelete.mobile, organizationId: userToDelete.organizationId }] });
        if (deletedRecep) companions.push({ modelName: 'Receptionist', doc: deletedRecep });
      } else if (userToDeleteRole === 'patient') {
        const Patient = mongoose.model('Patient');
        const patientOr = [{ patientId: userId }, { _id: userId }];
        if (userToDelete.mobile && userToDelete.organizationId) {
          patientOr.push({ mobile: userToDelete.mobile, organizationId: userToDelete.organizationId });
        }
        const deletedPatient = await Patient.findOneAndDelete({
          ...(userToDelete.organizationId ? { organizationId: userToDelete.organizationId } : {}),
          $or: patientOr
        });
        if (deletedPatient) companions.push({ modelName: 'Patient', doc: deletedPatient });
      }
    } catch (profileDelError) {
      console.warn('[DeleteUser] Associated profile deletion failed or not found:', profileDelError.message);
    }

    await moveToTrash({
      req,
      organizationId: userToDelete.organizationId || req.tenantId,
      category: userToDeleteRole === 'patient' ? 'Patients' : 'Doctors & Staff',
      itemType: userToDeleteRole ? userToDeleteRole.charAt(0).toUpperCase() + userToDeleteRole.slice(1) : 'User',
      title: userToDelete.name || userToDelete.email || 'User',
      subtitle: [userToDelete.email, userToDelete.mobile].filter(Boolean).join(' • '),
      location: 'Users & Staff',
      modelName: 'User',
      doc: userToDelete,
      companions,
    });

    await User.findByIdAndDelete(userId);
    console.log(`[DeleteUser] Successfully deleted user ${userId} and their associated profile`);
    
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('[DeleteUser] Critical Error:', error);
    res.status(500).json({ message: error.message });
  }
};

// GET Current User Sessions
export const getUserSessions = async (req, res) => {
  try {
    const sessions = await Session.find({ 
      userId: req.user.id,
      isRevoked: false 
    }).sort({ lastActive: -1 });

    const authHeader = req.headers['authorization'];
    const currentToken = authHeader && authHeader.split(' ')[1];

    res.json(sessions.map(session => ({
      id: session._id,
      device: session.deviceInfo || 'Unknown Device',
      ip: session.ipAddress || '0.0.0.0',
      lastActive: session.lastActive,
      isCurrent: session.token === currentToken
    })));
  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({ message: 'Failed to fetch sessions' });
  }
};

// Revoke a specific session
export const revokeSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = await Session.findOne({ _id: sessionId, userId: req.user.id });

    if (!session) {
      return res.status(404).json({ message: 'Session not found' });
    }

    session.isRevoked = true;
    await session.save();

    res.json({ message: 'Session revoked successfully' });
  } catch (error) {
    console.error('Error revoking session:', error);
    res.status(500).json({ message: 'Failed to revoke session' });
  }
};

// Save per-user New Year celebration / Trash dismissal state (scoped per year)
export const updateNewYearCelebration = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const { celebratedYear, trashedYear } = req.body || {};
    const parseYear = (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const num = Number(val);
      return Number.isInteger(num) && num >= 2020 && num <= 2100 ? num : undefined;
    };

    const nextCelebratedYear = parseYear(celebratedYear);
    const nextTrashedYear = parseYear(trashedYear);

    const existingCelebrated = user.newYearCelebration?.celebratedYear ?? null;
    const existingTrashed = user.newYearCelebration?.trashedYear ?? null;

    user.newYearCelebration = {
      celebratedYear:
        nextCelebratedYear === undefined
          ? existingCelebrated
          : nextCelebratedYear === null
          ? null
          : Math.max(existingCelebrated || 0, nextCelebratedYear),
      trashedYear:
        nextTrashedYear === undefined
          ? existingTrashed
          : nextTrashedYear === null
          ? null
          : Math.max(existingTrashed || 0, nextTrashedYear),
    };

    await user.save();

    return res.json({
      success: true,
      newYearCelebration: {
        celebratedYear: user.newYearCelebration?.celebratedYear ?? null,
        trashedYear: user.newYearCelebration?.trashedYear ?? null,
      },
    });
  } catch (error) {
    console.error('Error updating New Year celebration state:', error);
    return res.status(500).json({ success: false, message: 'Failed to update New Year celebration state' });
  }
};
