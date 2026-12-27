import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Organization from '../models/Organization.js';
import Session from '../models/Session.js';
import { getJwtSecret } from '../utils/jwtConfig.js';

// Middleware to verify JWT token
export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({ message: 'Access token required' });
    }

    const jwtSecret = getJwtSecret();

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

    // Verify active non-revoked session in database (never auto-recreate deleted/revoked sessions)
    const session = await Session.findOne({ token: token, userId: user._id });

    if (!session) {
      return res.status(401).json({ message: 'Session expired or invalid. Please login again.' });
    }

    if (session.isRevoked) {
      console.log(`[AUTH] Session explicitly revoked for user ${user.name}`);
      return res.status(401).json({ message: 'Session revoked. Please login again.' });
    }

    // Throttle lastActive writes to once every 60s to reduce unnecessary DB writes
    if (!session.lastActive || Date.now() - new Date(session.lastActive).getTime() > 60000) {
      Session.updateOne({ _id: session._id }, { $set: { lastActive: new Date() } }).catch((err) =>
        console.error('[AUTH] Failed to update session lastActive:', err.message)
      );
    }

    // Check if password was changed after this token was issued
    if (user.passwordLastChanged) {
      const passwordChangedTime = Math.floor(user.passwordLastChanged.getTime() / 1000);
      if (decoded.iat < passwordChangedTime - 2) {
        console.log(`[AUTH] Token invalidated for user ${user.name}: Password changed after token issuance.`);
        return res.status(401).json({ message: 'Session expired due to password change. Please login again.' });
      }
    }

    // Resolve authoritative organization ID (superadmin may choose tenant via X-Tenant-ID)
    const userOrgId = user.organizationId?._id || user.organizationId || null;
    const activeOrgId =
      user.role === 'superadmin'
        ? req.tenantId || decoded.organizationId || null
        : decoded.organizationId || userOrgId;

    // Verify user belongs to decoded org or a sister clinic of same owner
    if (user.role !== 'superadmin' && decoded.organizationId && userOrgId && String(decoded.organizationId) !== String(userOrgId)) {
      const [userOrg, tokenOrg] = await Promise.all([
        Organization.findById(userOrgId).select('ownerId').lean(),
        Organization.findById(decoded.organizationId).select('ownerId').lean(),
      ]);
      const sameOwner =
        Boolean(tokenOrg?.ownerId) &&
        (String(tokenOrg.ownerId) === String(user._id) ||
          (userOrg?.ownerId && String(tokenOrg.ownerId) === String(userOrg.ownerId)));
      if (!sameOwner) {
        return res.status(403).json({ message: 'Organization access mismatch.' });
      }
    }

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
          const now = new Date();
          const trialEnd = org.trialEndDate ? new Date(org.trialEndDate) : null;
          
          if (trialEnd && trialEnd <= now) {
            // Expired trial allows frontend TrialLockdown / billing flow
          } else {
            console.log(`[AUTH] Organization ${org.name} is inactive (deactivated) for user ${user.name}`);
            return res.status(403).json({ 
              message: 'account_deactivated',
              details: 'Your account has been deactivated. Please contact support for more details.'
            });
          }
        }
      } catch (orgError) {
        console.error('[AUTH] Organization lookup failed:', orgError.message);
        return res.status(503).json({ message: 'Unable to verify organization status' });
      }
    }

    req.user = user;
    req.authToken = token;

    if (user.role !== 'superadmin') {
      req.tenantId = activeOrgId || null;
      req.jwtTenantId = activeOrgId || null;
    } else if (activeOrgId) {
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
