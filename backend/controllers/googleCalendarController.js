import Organization from '../models/Organization.js';
import {
  createOAuth2Client,
  decryptToken,
  encryptToken,
  generateGoogleAuthUrl,
  isGoogleCalendarConfigured,
  isOrganizationOwner,
  listExternalGoogleCalendarEvents,
  resolveFrontendOrigin,
  resolveRedirectUri,
  syncExistingUpcomingAppointments,
  verifyOAuthState,
} from '../services/googleCalendarService.js';
import { google } from 'googleapis';

const resolveOrgId = (req) =>
  req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;

const ALLOWED_RETURN_TABS = new Set(['Get Started', 'Calendar View', 'Connected Apps']);

const sanitizeReturnTab = (tab) =>
  ALLOWED_RETURN_TABS.has(tab) ? tab : 'Calendar View';

const buildGoogleRedirectUrl = (origin, returnTab, querySuffix) => {
  if (returnTab === 'Connected Apps') {
    return `${origin}/admin-profile-page?profileTab=connected-apps&${querySuffix}`;
  }
  return `${origin}/admin-dashboard?tab=${encodeURIComponent(returnTab)}&${querySuffix}`;
};

export const getGoogleCalendarStatus = async (req, res) => {
  try {
    const orgId = resolveOrgId(req);
    if (!orgId) {
      return res.json({
        configured: isGoogleCalendarConfigured(),
        canManage: false,
        connected: false,
      });
    }

    const org = await Organization.findById(orgId).select('ownerId googleCalendar settings');
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    const canManage = isOrganizationOwner(req.user, org);
    const gcal = org.googleCalendar || {};

    return res.json({
      configured: isGoogleCalendarConfigured(),
      canManage,
      connected: Boolean(gcal.connected),
      googleEmail: canManage ? gcal.googleEmail || '' : '',
      syncEnabled: gcal.syncEnabled !== false,
      connectedAt: gcal.connectedAt || null,
      lastSyncedAt: gcal.lastSyncedAt || null,
      lastSyncCount: gcal.lastSyncCount || 0,
      lastSyncError: canManage ? gcal.lastSyncError || '' : '',
    });
  } catch (error) {
    console.error('[GoogleCalendar] getStatus error:', error);
    return res.status(500).json({ message: error.message });
  }
};

export const getGoogleCalendarEvents = async (req, res) => {
  try {
    const orgId = resolveOrgId(req);
    if (!orgId) {
      return res.json({ connected: false, events: [] });
    }

    const org = await Organization.findById(orgId).select('ownerId googleCalendar');
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!isOrganizationOwner(req.user, org) || !org.googleCalendar?.connected) {
      return res.json({ connected: false, events: [] });
    }

    const { timeMin, timeMax } = req.query || {};
    const result = await listExternalGoogleCalendarEvents(org._id, { timeMin, timeMax });
    return res.json(result);
  } catch (error) {
    console.error('[GoogleCalendar] getEvents error:', error);
    return res.status(500).json({ message: error.message });
  }
};

export const getGoogleAuthUrl = async (req, res) => {
  try {
    if (!isGoogleCalendarConfigured()) {
      return res.status(503).json({
        message:
          'Google Calendar OAuth is not configured on the server. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      });
    }

    const orgId = resolveOrgId(req);
    if (!orgId) {
      return res.status(400).json({ message: 'Organization context is required' });
    }

    const org = await Organization.findById(orgId).select('ownerId name');
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!isOrganizationOwner(req.user, org)) {
      return res.status(403).json({
        message: 'Only the organization owner/admin can connect Google Calendar.',
      });
    }

    const frontendOrigin = resolveFrontendOrigin(req);
    const redirectUri = resolveRedirectUri(req);
    const returnTab = sanitizeReturnTab(req.query?.returnTab);
    const url = generateGoogleAuthUrl({
      organizationId: org._id,
      userId: req.user._id,
      frontendOrigin,
      redirectUri,
      returnTab,
    });

    return res.json({ url });
  } catch (error) {
    console.error('[GoogleCalendar] getAuthUrl error:', error);
    return res.status(500).json({ message: error.message });
  }
};

export const handleGoogleCallback = async (req, res) => {
  let fallbackOrigin = resolveFrontendOrigin(req);
  let targetTab = 'Calendar View';

  try {
    const { code, state, error: oauthError } = req.query;

    if (state) {
      try {
        const parsedPreview = verifyOAuthState(String(state));
        if (parsedPreview?.frontendOrigin) {
          fallbackOrigin = parsedPreview.frontendOrigin;
        }
        if (parsedPreview?.returnTab) {
          targetTab = sanitizeReturnTab(parsedPreview.returnTab);
        }
      } catch {
        // Verified again below
      }
    }

    if (oauthError) {
      return res.redirect(buildGoogleRedirectUrl(fallbackOrigin, targetTab, 'gcal=denied'));
    }

    if (!code || !state) {
      return res.redirect(buildGoogleRedirectUrl(fallbackOrigin, targetTab, 'gcal=error'));
    }

    const decodedState = verifyOAuthState(String(state));
    const { organizationId, userId, frontendOrigin, redirectUri, returnTab } = decodedState;
    if (frontendOrigin) {
      fallbackOrigin = frontendOrigin;
    }
    if (returnTab) {
      targetTab = sanitizeReturnTab(returnTab);
    }

    const org = await Organization.findById(organizationId).select(
      'ownerId settings +googleCalendar.refreshToken'
    );
    if (!org) {
      return res.redirect(buildGoogleRedirectUrl(fallbackOrigin, targetTab, 'gcal=error'));
    }

    const oauth2Client = createOAuth2Client(redirectUri || resolveRedirectUri(req));
    const { tokens } = await oauth2Client.getToken(String(code));
    oauth2Client.setCredentials(tokens);

    let googleEmail = '';
    try {
      const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
      const userInfo = await oauth2.userinfo.get();
      googleEmail = userInfo?.data?.email || '';
    } catch (infoErr) {
      console.warn('[GoogleCalendar] Could not fetch Google email:', infoErr.message);
    }

    const existingRefreshToken = org.googleCalendar?.refreshToken || '';
    const encryptedRefresh = tokens.refresh_token
      ? encryptToken(tokens.refresh_token)
      : existingRefreshToken;

    await Organization.findByIdAndUpdate(org._id, {
      $set: {
        'googleCalendar.connected': true,
        'googleCalendar.googleEmail': googleEmail,
        'googleCalendar.calendarId': 'primary',
        'googleCalendar.accessToken': tokens.access_token ? encryptToken(tokens.access_token) : '',
        'googleCalendar.refreshToken': encryptedRefresh,
        'googleCalendar.tokenExpiry': tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        'googleCalendar.syncEnabled': true,
        'googleCalendar.connectedBy': userId,
        'googleCalendar.connectedAt': new Date(),
        'googleCalendar.lastSyncError': '',
      },
    });

    // Push already-scheduled upcoming appointments right after connecting
    let syncedCount = 0;
    try {
      const result = await syncExistingUpcomingAppointments(org._id);
      syncedCount = result.syncedCount || 0;
    } catch (syncErr) {
      console.warn('[GoogleCalendar] Initial upcoming sync warning:', syncErr.message);
    }

    return res.redirect(
      buildGoogleRedirectUrl(fallbackOrigin, targetTab, `gcal=connected&synced=${syncedCount}`)
    );
  } catch (error) {
    console.error('[GoogleCalendar] Callback error:', error);
    return res.redirect(buildGoogleRedirectUrl(fallbackOrigin, targetTab, 'gcal=error'));
  }
};

export const toggleGoogleCalendarSync = async (req, res) => {
  try {
    const orgId = resolveOrgId(req);
    const org = await Organization.findById(orgId).select('ownerId googleCalendar');
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!isOrganizationOwner(req.user, org)) {
      return res.status(403).json({
        message: 'Only the organization owner/admin can manage Google Calendar sync.',
      });
    }

    const nextState =
      typeof req.body?.syncEnabled === 'boolean'
        ? req.body.syncEnabled
        : !org.googleCalendar?.syncEnabled;

    await Organization.findByIdAndUpdate(org._id, {
      $set: { 'googleCalendar.syncEnabled': nextState },
    });

    return res.json({
      success: true,
      syncEnabled: nextState,
    });
  } catch (error) {
    console.error('[GoogleCalendar] toggle error:', error);
    return res.status(500).json({ message: error.message });
  }
};

export const syncUpcomingAppointmentsNow = async (req, res) => {
  try {
    const orgId = resolveOrgId(req);
    const org = await Organization.findById(orgId).select('ownerId googleCalendar');
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!isOrganizationOwner(req.user, org)) {
      return res.status(403).json({
        message: 'Only the organization owner/admin can trigger Google Calendar sync.',
      });
    }

    if (!org.googleCalendar?.connected) {
      return res.status(400).json({ message: 'Google Calendar is not connected.' });
    }

    const { syncedCount, skippedCount } = await syncExistingUpcomingAppointments(org._id);
    return res.json({
      success: true,
      syncedCount,
      skippedCount,
      message: `Synced ${syncedCount} upcoming appointment${syncedCount === 1 ? '' : 's'} to Google Calendar.`,
    });
  } catch (error) {
    console.error('[GoogleCalendar] syncUpcoming error:', error);
    return res.status(500).json({ message: error.message });
  }
};

export const disconnectGoogleCalendar = async (req, res) => {
  try {
    const orgId = resolveOrgId(req);
    const org = await Organization.findById(orgId).select(
      'ownerId +googleCalendar.accessToken +googleCalendar.refreshToken'
    );
    if (!org) {
      return res.status(404).json({ message: 'Organization not found' });
    }

    if (!isOrganizationOwner(req.user, org)) {
      return res.status(403).json({
        message: 'Only the organization owner/admin can disconnect Google Calendar.',
      });
    }

    const tokenToRevoke =
      decryptToken(org.googleCalendar?.refreshToken) ||
      decryptToken(org.googleCalendar?.accessToken);

    if (tokenToRevoke && isGoogleCalendarConfigured()) {
      try {
        const oauth2Client = createOAuth2Client();
        await oauth2Client.revokeToken(tokenToRevoke);
      } catch (revokeErr) {
        console.warn('[GoogleCalendar] Token revoke warning:', revokeErr.message);
      }
    }

    await Organization.findByIdAndUpdate(org._id, {
      $set: {
        'googleCalendar.connected': false,
        'googleCalendar.googleEmail': '',
        'googleCalendar.accessToken': '',
        'googleCalendar.refreshToken': '',
        'googleCalendar.tokenExpiry': null,
        'googleCalendar.syncEnabled': true,
        'googleCalendar.connectedBy': null,
        'googleCalendar.connectedAt': null,
        'googleCalendar.lastSyncError': '',
      },
    });

    return res.json({
      success: true,
      message: 'Google Calendar disconnected successfully.',
    });
  } catch (error) {
    console.error('[GoogleCalendar] disconnect error:', error);
    return res.status(500).json({ message: error.message });
  }
};
