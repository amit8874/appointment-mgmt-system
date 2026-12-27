import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';

/**
 * Shared route binder for scoped patient/clinical note CRUD endpoints.
 */
export const attachScopedNoteRoutes = (router, { patientSubPath, handlers }) => {
  const {
    getAllClinicNotes,
    createStandaloneNote,
    duplicateNote,
    getNote,
    updateNote,
    deleteNote,
    createNote,
    listNotes,
  } = handlers;

  router.get('/', requireTeamPermission('notes', 'view'), getAllClinicNotes);
  router.get('/all-notes', requireTeamPermission('notes', 'view'), getAllClinicNotes);

  router.post('/create', requireTeamPermission('notes', 'create'), createStandaloneNote);
  router.post('/notes/create', requireTeamPermission('notes', 'create'), createStandaloneNote);

  router.post('/notes/:noteId/duplicate', requireTeamPermission('notes', 'create'), duplicateNote);

  router.get('/notes/:noteId', requireTeamPermission('notes', 'view'), getNote);
  router.put('/notes/:noteId', requireTeamPermission('notes', 'edit'), updateNote);
  router.delete('/notes/:noteId', requireTeamPermission('notes', 'delete'), deleteNote);

  router.post(`/:patientId/${patientSubPath}`, requireTeamPermission('notes', 'create'), createNote);
  router.get(`/:patientId/${patientSubPath}`, requireTeamPermission('notes', 'view'), listNotes);
  router.get(`/:patientId/${patientSubPath}/:noteId`, requireTeamPermission('notes', 'view'), getNote);
  router.put(`/:patientId/${patientSubPath}/:noteId`, requireTeamPermission('notes', 'edit'), updateNote);
  router.delete(`/:patientId/${patientSubPath}/:noteId`, requireTeamPermission('notes', 'delete'), deleteNote);

  router.get('/:noteId', requireTeamPermission('notes', 'view'), getNote);
  router.put('/:noteId', requireTeamPermission('notes', 'edit'), updateNote);
  router.delete('/:noteId', requireTeamPermission('notes', 'delete'), deleteNote);
};
