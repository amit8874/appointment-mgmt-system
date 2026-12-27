import express from 'express';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  getNotifications,
  getPatientNotifications,
  getDoctorNotifications,
  getPatientUnreadCount,
  getUnreadCount,
  markRead,
  markAllRead,
  markPatientAllRead,
  createNotification,
  deleteNotification
} from '../controllers/notificationController.js';

const router = express.Router();

// Apply authentication to all routes (authenticateToken resolves tenant context safely)
router.use(authenticateToken);

// Get all notifications (staff only - returns tenant notifications)
router.get('/', requireTenant, requireAdminOrReceptionistOrDoctor, getNotifications);

// Get notifications for a specific patient (patient self or same-tenant staff)
router.get('/patient/:patientId', getPatientNotifications);

// Get notifications for a specific doctor (that doctor or admin within tenant)
router.get('/doctor/:doctorId', requireTenant, requireAdminOrReceptionistOrDoctor, getDoctorNotifications);

// Get unread count for a specific patient (patient self or same-tenant staff)
router.get('/patient/:patientId/unread-count', getPatientUnreadCount);

// Get unread notifications count (staff only)
router.get('/unread-count', requireTenant, requireAdminOrReceptionistOrDoctor, getUnreadCount);

// Mark notification as read
router.put('/:id/read', requireTenant, markRead);

// Mark all notifications as read
router.put('/mark-all-read', requireTenant, markAllRead);

// Mark all notifications as read for a specific patient
router.put('/patient/:patientId/mark-all-read', markPatientAllRead);

// Create a new notification (clinic staff only)
router.post('/', requireTenant, requireAdminOrReceptionistOrDoctor, createNotification);

// Delete a notification (clinic staff only)
router.delete('/:id', requireTenant, requireAdminOrReceptionistOrDoctor, deleteNotification);

export default router;