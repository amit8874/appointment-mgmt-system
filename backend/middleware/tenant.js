import mongoose from 'mongoose';
import Organization from '../models/Organization.js';

/**
 * Tenant Detection Middleware
 * Detects tenant from:
 * 1. Subdomain (clinicname.myapp.com)
 * 2. X-Tenant-ID header
 * 3. Query parameter ?tenant=slug
 * 4. User's organizationId (from JWT token)
 */
export const detectTenant = async (req, res, next) => {
  try {
    let tenantId = null;
    let tenantSlug = null;

    // Skip tenant detection for internal socket.io requests
    if (req.path.startsWith('/socket.io/')) {
      return next();
    }

    // Method 1: Extract from subdomain (supports API host, Origin, and Referer)
    const host = req.get('host') || '';
    const origin = req.get('origin') || '';
    const referer = req.get('referer') || '';
    
    // Determine the source domain to extract the subdomain from
    let sourceUrl = '';
    if (origin) {
      sourceUrl = origin.replace(/^https?:\/\//, '');
    } else if (referer) {
      sourceUrl = referer.replace(/^https?:\/\//, '').split('/')[0];
    } else {
      sourceUrl = host;
    }

    // Skip 'www' and common subdomains, and definitely skip IP addresses
    const isIP = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(sourceUrl);
    const subdomain = sourceUrl.includes('.') ? sourceUrl.split('.')[0] : null;
    
    if (!isIP && subdomain && !['www', 'api', 'app', 'localhost', '127'].includes(subdomain.toLowerCase())) {
      const org = await Organization.findOne({ subdomain: subdomain });
      if (org) {
        tenantId = org._id;
        tenantSlug = org.slug;
        console.log(`[TENANT] Detected tenant from subdomain: ${tenantSlug} (${tenantId})`);
      }
    }

    // Method 2: Check X-Tenant-ID header
    const tenantHeader = req.headers['x-tenant-id'];
    if (!tenantId && tenantHeader && tenantHeader !== 'null' && tenantHeader !== 'undefined' && tenantHeader !== '[object Object]') {
      // Check if it's a valid MongoDB ObjectId or a slug
      if (tenantHeader.match(/^[0-9a-fA-F]{24}$/)) {
        // It's an ObjectId, use directly
        tenantId = tenantHeader;
      } else {
        // It's a slug, look up the organization
        const org = await Organization.findOne({ slug: tenantHeader });
        if (org) {
          tenantId = org._id;
          tenantSlug = org.slug;
        }
      }
    }

    // Method 3: Check query parameter
    if (!tenantId && req.query.tenant) {
      const org = await Organization.findOne({ slug: req.query.tenant });
      if (org) {
        tenantId = org._id;
        tenantSlug = org.slug;
      }
    }

    // Method 4: Use user's organizationId (if authenticated)
    // Authenticated non-superadmin users MUST stay bound to their own clinic or verified sister clinics.
    const authUserOrgId = req.user?.organizationId?._id || req.user?.organizationId || null;
    if (req.user && req.user.role !== 'superadmin') {
      if (req.jwtTenantId) {
        req.tenantId = req.jwtTenantId;
      } else if (tenantId && authUserOrgId && String(tenantId) !== String(authUserOrgId)) {
        const [userOrg, targetOrg] = await Promise.all([
          Organization.findById(authUserOrgId).select('ownerId').lean(),
          Organization.findById(tenantId).select('ownerId').lean(),
        ]);
        const isSisterOrOwned = Boolean(
          targetOrg?.ownerId &&
          (String(targetOrg.ownerId) === String(req.user._id) ||
            (userOrg?.ownerId && String(targetOrg.ownerId) === String(userOrg.ownerId)))
        );
        req.tenantId = isSisterOrOwned ? tenantId : authUserOrgId;
      } else {
        req.tenantId = authUserOrgId || null;
      }
      req.tenantSlug = tenantSlug;
      return next();
    }

    if (!tenantId && authUserOrgId) {
      tenantId = authUserOrgId;
    }

    // Store tenant info in request
    req.tenantId = tenantId;
    req.tenantSlug = tenantSlug;

    // For superadmin, tenantId can be null
    if (req.user && req.user.role === 'superadmin') {
      // Superadmin can access all tenants or no tenant
      return next();
    }

    // For organization routes, tenantId is required (except superadmin)
    if (!tenantId && req.path.startsWith('/api/organizations')) {
      // Allow organization creation without tenant
      if (req.method === 'POST' && req.path === '/api/organizations') {
        return next();
      }
    }

    next();
  } catch (error) {
    console.error('Tenant detection error:', error);
    res.status(500).json({ message: 'Error detecting tenant', error: error.message });
  }
};

/**
 * Require Tenant Middleware
 * Ensures tenant is detected before proceeding
 */
export const requireTenant = async (req, res, next) => {
  try {
    // Superadmin can bypass tenant requirement
    if (req.user && req.user.role === 'superadmin') {
      return next();
    }

    const userOrgId = req.user?.organizationId?._id || req.user?.organizationId || null;

    if (req.user) {
      // Re-assert authenticated user's clinic context when spoofed or missing
      if (req.jwtTenantId) {
        req.tenantId = req.jwtTenantId;
      } else if (!req.tenantId && userOrgId) {
        req.tenantId = userOrgId;
      } else if (req.tenantId && userOrgId && String(req.tenantId) !== String(userOrgId)) {
        const [userOrg, targetOrg] = await Promise.all([
          Organization.findById(userOrgId).select('ownerId').lean(),
          Organization.findById(req.tenantId).select('ownerId').lean(),
        ]);
        const isAllowed = Boolean(
          targetOrg?.ownerId &&
          (String(targetOrg.ownerId) === String(req.user._id) ||
            (userOrg?.ownerId && String(targetOrg.ownerId) === String(userOrg.ownerId)))
        );
        if (!isAllowed) {
          return res.status(403).json({ message: 'Forbidden: cross-tenant access denied.' });
        }
      } else if (req.tenantId && !userOrgId) {
        const owned = await Organization.exists({ _id: req.tenantId, ownerId: req.user._id });
        if (!owned) {
          return res.status(403).json({ message: 'Forbidden: organization context mismatch.' });
        }
      }
    }

    if (!req.tenantId) {
      return res.status(400).json({
        message: 'Tenant not detected. Please provide tenant information via subdomain, header, or query parameter.'
      });
    }

    next();
  } catch (err) {
    console.error('Require tenant error:', err);
    return res.status(500).json({ message: 'Error verifying tenant context' });
  }
};

/**
 * Load Tenant Organization Middleware
 * Loads full organization document into req.organization
 */
export const loadTenant = async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return next();
    }
    const tenantIdStr = String(req.tenantId);
    if (!mongoose.Types.ObjectId.isValid(tenantIdStr)) {
      return res.status(400).json({ message: 'Invalid organization ID' });
    }

    const organization = await Organization.findById(tenantIdStr)
      .populate('ownerId', 'name email')
      .populate('subscriptionId');

    if (!organization) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    // Check if organization is active
    if (organization.status === 'suspended') {
      return res.status(403).json({ message: 'Organization account is suspended' });
    }

    req.organization = organization;
    next();
  } catch (error) {
    console.error('Load tenant error:', error);
    res.status(500).json({ message: 'Error loading tenant', error: error.message });
  }
};
