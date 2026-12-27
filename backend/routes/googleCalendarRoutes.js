import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  disconnectGoogleCalendar,
  getGoogleAuthUrl,
  getGoogleCalendarEvents,
  getGoogleCalendarStatus,
  handleGoogleCallback,
  syncUpcomingAppointmentsNow,
  toggleGoogleCalendarSync,
} from '../controllers/googleCalendarController.js';

const router = express.Router();

// OAuth callback (invoked by Google redirect)
router.get('/callback', handleGoogleCallback);

// Authenticated endpoints (owner check enforced inside controller)
router.get('/status', authenticateToken, requireTenant, getGoogleCalendarStatus);
router.get('/events', authenticateToken, requireTenant, getGoogleCalendarEvents);
router.get('/auth-url', authenticateToken, requireTenant, getGoogleAuthUrl);
router.patch('/toggle', authenticateToken, requireTenant, toggleGoogleCalendarSync);
router.post('/sync-upcoming', authenticateToken, requireTenant, syncUpcomingAppointmentsNow);
router.post('/disconnect', authenticateToken, requireTenant, disconnectGoogleCalendar);

export default router;
