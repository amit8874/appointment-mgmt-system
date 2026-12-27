import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  getPatientByPatientId,
  getPatientByMobile,
  getAllPatients,
  getPatientCount,
  getTodayPatientStats,
  createPatient,
  getPatientById,
  updatePatient,
  deletePatient,
  getNewPatientId,
  getPatientAISummary,
  searchAvailablePatients
} from '../controllers/patientController.js';
import { bulkImportPatients } from '../controllers/bulkImportController.js';
import { isAllowedSpreadsheetFile } from '../utils/securityHelpers.js';
import multer from 'multer';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (isAllowedSpreadsheetFile(file)) {
      cb(null, true);
    } else {
      cb(new Error('Only .xlsx, .xls, or .csv spreadsheet files are allowed.'), false);
    }
  },
});

const router = express.Router();

// Apply authentication and tenant middleware to all routes
router.use(authenticateToken);
router.use(requireTenant);

// New route to get patient by patientId (string) instead of _id (ObjectId)
router.get('/by-patient-id', requireTeamPermission('patients', 'view'), getPatientByPatientId);

// Search for patients available to have a user account created
router.get('/search-available', requireTeamPermission('patients', 'view'), searchAvailablePatients);

// Route to generate a new sequential Patient ID
router.get('/generate-id', requireTeamPermission('patients', 'create'), getNewPatientId);

// Get patient by mobile number
router.get("/by-mobile/:mobile", requireTeamPermission('patients', 'view'), getPatientByMobile);

// Get all patients
router.get('/', requireTeamPermission('patients', 'view'), getAllPatients);

// Get patient count
router.get('/count', requireTeamPermission('patients', 'view'), getPatientCount);

// Get today's registered patient count
router.get('/stats/today', requireTeamPermission('patients', 'view'), getTodayPatientStats);

// Create new patient
router.post('/', requireTeamPermission('patients', 'create'), createPatient);

// Bulk import patients
router.post('/bulk-import', requireTeamPermission('patients', 'create'), upload.single('file'), bulkImportPatients);

// Get patient by ID
router.get('/:id', requireTeamPermission('patients', 'view'), getPatientById);

// Get patient AI summary
router.get('/:id/ai-summary', requireTeamPermission('patients', 'view'), getPatientAISummary);

// Update patient profile
router.put('/:id', requireTeamPermission('patients', 'edit'), updatePatient);

// Delete patient by ID (OFF by default for non-admin staff unless granted; moves to Trash)
router.delete('/:id', requireTeamPermission('patients', 'delete'), deletePatient);

export default router;
