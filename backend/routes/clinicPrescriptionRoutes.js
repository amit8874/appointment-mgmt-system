import express from 'express';
import multer from 'multer';
import { 
  getSettings, 
  updateSettings,
  uploadTemplate,
  deleteTemplate,
  analyzeTemplateWithAI
} from '../controllers/clinicPrescriptionController.js';
import { authenticateToken, requireAdminOrDoctor, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';

const router = express.Router();

// Configure multer for memory storage since we process with sharp before S3
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
    if (ALLOWED_IMAGE_MIMES.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, or WebP images are allowed'));
    }
  }
});

// All routes are protected & tenant-scoped
router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/', getSettings);
router.put('/settings', requireAdminOrDoctor, updateSettings);
router.post('/upload', requireAdminOrDoctor, upload.single('image'), uploadTemplate);
router.post('/ai-analyze', requireAdminOrDoctor, upload.single('image'), analyzeTemplateWithAI);
router.delete('/', requireAdminOrDoctor, deleteTemplate);

export default router;
