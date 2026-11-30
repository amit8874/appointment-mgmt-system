import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Organization from '../models/Organization.js';
import Session from '../models/Session.js';

// Middleware to verify JWT token
export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({ message: 'Access token required' });
    }

    const jwtSecret = process.env.JWT_SECRET || 'your-secret-key';

    let decoded;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch (jwtError) {
      console.log(`[AUTH] Token verification failed for ${req.method} ${req.url}:`, jwtError.message);
      if (jwtError.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Token expired. Please login again.' });
      }
      return res.status(401).json({ message: 'Invalid token. Please login again.' });
    }

    const user = await User.findById(decoded.id).populate('organizationId');
    if (!user) {
      console.log(`[AUTH] User not found for decoded ID: ${decoded.id} (Role: ${decoded.role}) at ${req.method} ${req.url}`);
      return res.status(401).json({ message: 'Session invalid - user record not found' });
    }

    // Verify session in the database
    let session = await Session.findOne({ token: token, userId: user._id });
    
    if (session && session.isRevoked) {
      console.log(`[AUTH] Session explicitly revoked for user ${user.name}`);
      return res.status(401).json({ message: 'Session revoked. Please login again.' });
    }

    if (!session) {
      // Auto-recreate session for valid JWTs
      try {
        session = await Session.create({
          userId: user._id,
          organizationId: user.organizationId?._id || user.organizationId || null,
          token: token,
          userAgent: req.get('User-Agent') || 'Legacy/Unknown',
          ipAddress: req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress,
          deviceInfo: 'Restored Session',
          lastActive: new Date()
        });
        console.log(`[AUTH] Auto-created session for ${user.name} (Org: ${user.organizationId?._id || 'None'})`);
      } catch (sessionError) {
        // If it's a duplicate key error (code 11000), it means another request created the session simultaneously
        if (sessionError.code === 11000) {
          session = await Session.findOne({ token: token });
        } else {
          console.error('[AUTH] Failed to auto-create session:', sessionError.message);
        }
      }
    } else if (session) {
      // Update session last active time
      session.lastActive = new Date();
      session.save().catch(err => console.error('[AUTH] Failed to update session lastActive:', err));
    }

    // Check if password was changed after this token was issued
    if (user.passwordLastChanged) {
      const passwordChangedTime = Math.floor(user.passwordLastChanged.getTime() / 1000);
      // Add a 60-second grace period to account for clock drift between servers
      if (decoded.iat < (passwordChangedTime - 60)) {
        console.log(`[AUTH] Token invalidated for user ${user.name}: Password changed after token issuance.`);
        return res.status(401).json({ message: 'Session expired due to password change. Please login again.' });
      }
    }

    // For non-superadmin users, verify active organization is active (from token or user profile)
    const activeOrgId = decoded.organizationId || user.organizationId?._id || user.organizationId;
    if (user.role !== 'superadmin' && activeOrgId) {
      try {
        const org = await Organization.findById(activeOrgId);
        if (!org) {
          console.log(`[AUTH] Organization ${activeOrgId} not found for user ${user.name}`);
          return res.status(403).json({ message: 'Your organization account is suspended or inactive' });
        }
        if (org.status === 'suspended') {
          console.log(`[AUTH] Organization ${org.name} is suspended for user ${user.name}`);
          return res.status(403).json({ 
            message: 'account_deactivated',
            details: 'Your account has been suspended by the administrator. Please contact support for more details.'
          });
        }

        if (org.status === 'inactive') {
          // Check if this is an expired trial - if so, allow access so the 
          // TrialLockdown blur can show up and give the user payment options
          const now = new Date();
          const trialEnd = org.trialEndDate ? new Date(org.trialEndDate) : null;
          
          if (trialEnd && trialEnd <= now) {
            // It's an expired trial. Allow request to proceed.
            // The frontend TrialNotification component will handle the UI lock.
          } else {
            // It's a manual deactivation
            console.log(`[AUTH] Organization ${org.name} is inactive (deactivated) for user ${user.name}`);
            return res.status(403).json({ 
              message: 'account_deactivated',
              details: 'Your account has been deactivated. Please contact support for more details.'
            });
          }
        }
      } catch (orgError) {
        // If organization lookup fails, allow the request to proceed
        console.warn('[AUTH] Organization lookup failed:', orgError.message);
      }
    }

    req.user = user;
    
    // Set tenantId - decoded token organization takes precedence for dynamic switching support;
    // preserve detectTenant's req.tenantId when activeOrgId is null (e.g. superadmin with X-Tenant-ID)
    if (activeOrgId) {
      req.tenantId = activeOrgId;
    }
    
    next();
  } catch (error) {
    console.error('[AUTH] Unhandled error in auth middleware:', error);
    res.status(401).json({ message: 'Authentication failed' });
  }
};

// Middleware to check if user has admin role (doctor/admin)
export const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'orgadmin') {
    return res.status(403).json({ message: 'Admin access required' });
  }

  next();
};

// Middleware to check if user has admin or doctor role
export const requireAdminOrDoctor = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'orgadmin' && req.user.role !== 'doctor') {
    return res.status(403).json({ message: 'Admin or Doctor access required' });
  }

  next();
};

// Middleware to check if user is organization admin
export const requireOrgAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (req.user.role !== 'orgadmin' && req.user.role !== 'superadmin') {
    return res.status(403).json({ message: 'Organization admin access required' });
  }

  next();
};

// Middleware to check if user has admin or receptionist role
export const requireAdminOrReceptionist = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'superadmin' && req.user.role !== 'orgadmin' && req.user.role !== 'receptionist') {
    return res.status(403).json({ message: 'Admin or Receptionist access required' });
  }

  next();
};

// Middleware to check if user has admin, receptionist or doctor role
export const requireAdminOrReceptionistOrDoctor = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  const role = req.user.role?.toLowerCase();
  if (role !== 'admin' && role !== 'superadmin' && role !== 'orgadmin' && role !== 'receptionist' && role !== 'doctor') {
    return res.status(403).json({ message: 'Admin, Receptionist or Doctor access required' });
  }

  next();
};

// Middleware to check if user has superadmin role
export const requireSuperAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (req.user.role !== 'superadmin') {
    return res.status(403).json({ message: 'Super admin access required' });
  }

  next();
};

// Middleware to check if user has pharmacy role
export const requirePharmacy = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (req.user.role !== 'pharmacy') {
    return res.status(403).json({ message: 'Pharmacy access required' });
  }

  next();
};
