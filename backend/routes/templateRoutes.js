import express from 'express';
import { authenticateToken, requireAdminOrReceptionist, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  getTemplates,
  createTemplate,
  updateTemplate,
  setDefaultTemplate,
  deleteTemplate,
  seedTemplates
} from '../controllers/templateController.js';
import multer from 'multer';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
    if (ALLOWED_IMAGE_MIMES.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Not a supported image! Only JPEG, PNG, or WebP are allowed.'), false);
    }
  }
});

const uploadFields = upload.fields([
  { name: 'headerImage', maxCount: 1 },
  { name: 'bodyImage', maxCount: 1 },
  { name: 'footerImage', maxCount: 1 }
]);

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

// Template Management
router.get('/', getTemplates);
router.post('/', requireAdminOrReceptionist, uploadFields, createTemplate);
router.put('/:id', requireAdminOrReceptionist, uploadFields, updateTemplate);
router.put('/:id/default', requireAdminOrReceptionist, setDefaultTemplate);
router.delete('/:id', requireAdminOrReceptionist, deleteTemplate);

// Seed initial templates
router.post('/seed', requireAdminOrReceptionist, seedTemplates);

export default router;
