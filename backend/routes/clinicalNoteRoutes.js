import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  createNote,
  listNotes,
  getNote,
  updateNote,
  deleteNote,
  duplicateNote,
  shareNoteByEmail,
  askClinicalNoteAi,
  getProfileSignature,
  saveProfileSignature,
  clearProfileSignature,
  getAllClinicNotes,
  createStandaloneNote,
} from '../controllers/clinicalNoteController.js';
import { attachScopedNoteRoutes } from './noteRoutesHelper.js';

const router = express.Router();

// All clinical notes require authentication and tenant context
router.use(authenticateToken);
router.use(requireTenant);

// Signature, email sharing, and AI assistant routes must precede wildcard /:noteId routes
router.get('/signature', requireTeamPermission('notes', 'view'), getProfileSignature);
router.put('/signature', requireTeamPermission('notes', 'edit'), saveProfileSignature);
router.delete('/signature', requireTeamPermission('notes', 'edit'), clearProfileSignature);
router.post('/share-email', requireTeamPermission('notes', 'view'), shareNoteByEmail);
router.post('/ai-ask', requireTeamPermission('notes', 'view'), askClinicalNoteAi);

attachScopedNoteRoutes(router, {
  patientSubPath: 'clinical-notes',
  handlers: {
    getAllClinicNotes,
    createStandaloneNote,
    duplicateNote,
    getNote,
    updateNote,
    deleteNote,
    createNote,
    listNotes,
  },
});

export default router;
