import express from 'express';
import multer from 'multer';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  createComparison,
  getPatientComparisons,
  getComparisonDetail,
  getComparisonSignedUrls,
  updateComparison,
  replaceComparisonImages,
  deleteComparison,
  generateComparisonPdf
} from '../controllers/patientProgressComparisonController.js';

const router = express.Router();

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: {
    fileSize: (parseFloat(process.env.FILE_UPLOAD_MAX_MB) || 10) * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
    if (ALLOWED_IMAGE_MIMES.has(mime)) return cb(null, true);
    return cb(new Error('Only JPEG, PNG, or WebP images are allowed!'), false);
  }
});

// All routes require authentication, tenant context, and clinic staff access
router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.post('/:patientId/progress-comparisons', requireTeamPermission('patients', 'edit'), upload.fields([
  { name: 'beforeImage', maxCount: 1 },
  { name: 'afterImage', maxCount: 1 }
]), createComparison);

router.get('/:patientId/progress-comparisons', requireTeamPermission('patients', 'view'), getPatientComparisons);
router.get('/:patientId/progress-comparisons/:comparisonId', requireTeamPermission('patients', 'view'), getComparisonDetail);
router.get('/:patientId/progress-comparisons/:comparisonId/signed-urls', requireTeamPermission('patients', 'view'), getComparisonSignedUrls);
router.put('/:patientId/progress-comparisons/:comparisonId', requireTeamPermission('patients', 'edit'), updateComparison);

router.patch('/:patientId/progress-comparisons/:comparisonId/images', requireTeamPermission('patients', 'edit'), upload.fields([
  { name: 'beforeImage', maxCount: 1 },
  { name: 'afterImage', maxCount: 1 }
]), replaceComparisonImages);

router.get('/:patientId/progress-comparisons/:comparisonId/generate-pdf', requireTeamPermission('patients', 'view'), generateComparisonPdf);
router.delete('/:patientId/progress-comparisons/:comparisonId', requireTeamPermission('patients', 'delete'), deleteComparison);

export default router;
