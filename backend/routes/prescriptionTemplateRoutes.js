import express from 'express';
import { saveTemplate, listTemplates, getDefaultTemplate, generatePdf, deleteTemplate } from '../controllers/prescriptionTemplateController.js';
import { authenticateToken, requireAdminOrDoctor, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import multer from 'multer';

const router = express.Router();

// Configure Multer for memory storage (S3 upload handled in controller)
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
      cb(new Error('Not a supported image! Only JPEG, PNG, or WebP images are allowed.'), false);
    }
  }
});

const uploadFields = upload.fields([
  { name: 'headerImage', maxCount: 1 },
  { name: 'bodyImage', maxCount: 1 },
  { name: 'footerImage', maxCount: 1 }
]);

router.use(authenticateToken);
router.use(requireTenant);

router.post('/save', requireAdminOrDoctor, uploadFields, saveTemplate);
router.get('/list/:organizationId', requireAdminOrReceptionistOrDoctor, listTemplates);
router.get('/default/:organizationId', requireAdminOrReceptionistOrDoctor, getDefaultTemplate);
router.post('/generate-pdf', requireAdminOrReceptionistOrDoctor, generatePdf);
router.delete('/:id', requireAdminOrDoctor, deleteTemplate);

export default router;
