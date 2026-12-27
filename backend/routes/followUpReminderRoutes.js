import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  createFollowUpReminder,
  getFollowUpReminders,
  getTodayFollowUpReminders,
  getDueFollowUpReminders,
  markReminderPopupShown,
  completeFollowUpReminder,
  snoozeFollowUpReminder,
  rescheduleFollowUpReminder,
  updateFollowUpReminder,
  cancelFollowUpReminder,
  deleteFollowUpReminder
} from '../controllers/followUpReminderController.js';

const router = express.Router();

// All routes require authentication and tenant detection
router.use(authenticateToken);
router.use(requireTenant);

router.route('/')
  .post(requireTeamPermission('followup', 'create'), createFollowUpReminder)
  .get(requireTeamPermission('followup', 'view'), getFollowUpReminders);

router.get('/today', requireTeamPermission('followup', 'view'), getTodayFollowUpReminders);
router.get('/due', requireTeamPermission('followup', 'view'), getDueFollowUpReminders);

router.route('/:id')
  .put(requireTeamPermission('followup', 'edit'), updateFollowUpReminder)
  .delete(requireTeamPermission('followup', 'delete'), deleteFollowUpReminder);

router.patch('/:id/popup-shown', requireTeamPermission('followup', 'edit'), markReminderPopupShown);
router.patch('/:id/complete', requireTeamPermission('followup', 'edit'), completeFollowUpReminder);
router.patch('/:id/snooze', requireTeamPermission('followup', 'edit'), snoozeFollowUpReminder);
router.patch('/:id/reschedule', requireTeamPermission('followup', 'edit'), rescheduleFollowUpReminder);
router.patch('/:id/cancel', requireTeamPermission('followup', 'edit'), cancelFollowUpReminder);

export default router;
