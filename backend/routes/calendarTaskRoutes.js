import express from 'express';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  getClinicTeamMembers,
  getCalendarTasks,
  createCalendarTask,
  updateCalendarTask,
  deleteCalendarTask,
} from '../controllers/calendarTaskController.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/team-members', getClinicTeamMembers);
router.get('/', getCalendarTasks);
router.post('/', createCalendarTask);
router.put('/:id', updateCalendarTask);
router.delete('/:id', deleteCalendarTask);

export default router;
