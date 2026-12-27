import express from 'express';
import multer from 'multer';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  uploadProgressImage,
  getPatientProgressImages,
  getProgressImageSignedUrl,
  updateProgressImage,
  deleteProgressImage
} from '../controllers/patientProgressImageController.js';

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

// All routes require authentication, tenant context, and clinical staff access
router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.post('/:patientId/progress-images', requireTeamPermission('patients', 'edit'), upload.single('image'), uploadProgressImage);
router.get('/:patientId/progress-images', requireTeamPermission('patients', 'view'), getPatientProgressImages);
router.get('/:patientId/progress-images/:imageId/signed-url', requireTeamPermission('patients', 'view'), getProgressImageSignedUrl);
router.put('/:patientId/progress-images/:imageId', requireTeamPermission('patients', 'edit'), updateProgressImage);
router.delete('/:patientId/progress-images/:imageId', requireTeamPermission('patients', 'delete'), deleteProgressImage);

export default router;
