import express from 'express';
import { trackHeartbeat, getSuperAdminUsageStats, getCharts, getDashboard, getPredictiveInsights, getActivityLogs, getClinicAnalytics } from '../controllers/analyticsController.js';
import { authenticateToken, requireSuperAdmin, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';

const router = express.Router();

// Chart data for dashboard
router.get('/charts', authenticateToken, requireTenant, requireTeamPermission('analytics', 'view'), getCharts);

// Dashboard specific data (staff only)
router.get('/dashboard', authenticateToken, requireTenant, requireAdminOrReceptionistOrDoctor, getDashboard);

// AI Predictive Insights
router.get('/predictive', authenticateToken, requireTenant, requireTeamPermission('analytics', 'view'), getPredictiveInsights);

// Activity Logs
router.get('/activity-logs', authenticateToken, requireTenant, requireTeamPermission('analytics', 'view'), getActivityLogs);
router.get('/clinic', authenticateToken, requireTenant, requireTeamPermission('analytics', 'view'), getClinicAnalytics);

// Public heartbeat tracking (Requires authentication)
router.post('/heartbeat', authenticateToken, trackHeartbeat);

// Superadmin usage stats
router.get('/superadmin/usage-stats', authenticateToken, requireSuperAdmin, getSuperAdminUsageStats);

export default router;
