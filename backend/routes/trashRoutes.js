import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  getTrashItems,
  restoreTrashItem,
  bulkRestoreTrashItems,
  permanentlyDeleteTrashItem,
  bulkDeleteTrashItems,
  emptyTrash,
} from '../controllers/trashController.js';

const router = express.Router();

// Admin passes automatically; non-admin staff require explicit Trash permissions granted by Admin.
router.use(authenticateToken);
router.use(requireTenant);

router.get('/', requireTeamPermission('trash', 'view'), getTrashItems);
router.post('/bulk-restore', requireTeamPermission('trash', 'restore'), bulkRestoreTrashItems);
router.post('/bulk-delete', requireTeamPermission('trash', 'delete'), bulkDeleteTrashItems);
router.delete('/empty', requireTeamPermission('trash', 'delete'), emptyTrash);
router.post('/:id/restore', requireTeamPermission('trash', 'restore'), restoreTrashItem);
router.delete('/:id', requireTeamPermission('trash', 'delete'), permanentlyDeleteTrashItem);

export default router;
