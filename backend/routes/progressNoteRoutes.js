import express from 'express';
import { saveNote, listNotes, updateNote, deleteNote, incrementUsage } from '../controllers/progressNoteController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.post('/save', requireTeamPermission('notes', 'create'), saveNote);
router.get('/list/:organizationId', requireTeamPermission('notes', 'view'), listNotes);
router.put('/:id', requireTeamPermission('notes', 'edit'), updateNote);
router.delete('/:id', requireTeamPermission('notes', 'delete'), deleteNote);
router.post('/:id/usage', requireTeamPermission('notes', 'view'), incrementUsage);

export default router;
