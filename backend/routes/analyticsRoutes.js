import express from 'express';
import { trackHeartbeat, getSuperAdminUsageStats, getCharts, getDashboard, getPredictiveInsights, getActivityLogs, getClinicAnalytics } from '../controllers/analyticsController.js';
import { authenticateToken, requireSuperAdmin } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

// Chart data for dashboard
router.get('/charts', authenticateToken, requireTenant, getCharts);

// Dashboard specific data (recent appointments, etc.)
router.get('/dashboard', authenticateToken, requireTenant, getDashboard);

// AI Predictive Insights
router.get('/predictive', authenticateToken, requireTenant, getPredictiveInsights);

// Activity Logs
router.get('/activity-logs', authenticateToken, requireTenant, getActivityLogs);
router.get('/clinic', authenticateToken, requireTenant, getClinicAnalytics);

// Public heartbeat tracking (Requires authentication)
router.post('/heartbeat', authenticateToken, trackHeartbeat);

// Superadmin usage stats
router.get('/superadmin/usage-stats', authenticateToken, requireSuperAdmin, getSuperAdminUsageStats);

export default router;
