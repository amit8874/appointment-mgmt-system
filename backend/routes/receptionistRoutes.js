import express from 'express';
import multer from 'multer';
import { authenticateToken, requireAdmin, requireAdminOrReceptionist } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  getAllReceptionists,
  getReceptionistCount,
  addReceptionist,
  updateReceptionist,
  deleteReceptionist
} from '../controllers/receptionistController.js';

const router = express.Router();

// Apply authentication and tenant middleware to all routes
router.use(authenticateToken);
router.use(requireTenant);

// Configure Multer for memory storage (S3 upload handled in controller)
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
    if (ALLOWED_IMAGE_MIMES.has(mime)) return cb(null, true);
    return cb(new Error('Only JPEG, PNG, WebP, or GIF images are allowed!'), false);
  }
});

// GET /api/receptionists - Get all receptionists (staff view)
router.get('/', requireAdminOrReceptionist, getAllReceptionists);

// GET /api/receptionists/count - Get receptionist count
router.get('/count', requireAdminOrReceptionist, getReceptionistCount);

// POST /api/receptionists - Add a new receptionist
router.post('/', requireAdmin, upload.single('profilePhoto'), addReceptionist);

// PUT /api/receptionists/:id - Update a receptionist
router.put('/:id', requireAdmin, upload.single('profilePhoto'), updateReceptionist);

// DELETE /api/receptionists/:id - Delete a receptionist
router.delete('/:id', requireAdmin, deleteReceptionist);

export default router;
