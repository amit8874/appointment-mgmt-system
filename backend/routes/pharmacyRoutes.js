import express from 'express';
import multer from 'multer';
import { 
  getDashboardStats, 
  getInventory, 
  updateInventory, 
  getOrders, 
  updateOrderStatus,
  createProduct,
  getProducts,
  searchMedicines,
  autoAssignOrder,
  broadcastPrescription,
  getBroadcastedOrders,
  getPharmacyPrescriptions,
  submitQuote,
  getQuotesForUser,
  selectQuote,
  getPatientPrescriptions,
  confirmPrescriptionOrder,
  getPharmacyProfile,
  updatePharmacyProfile,
  getPrescriptionOrderStatus,
  updatePrescriptionOrderStatus,
  cancelPrescriptionOrder,
  bulkUploadInventory,
  dispenseMedicine,
  getInventoryLogs,
  uploadPublicPrescription,
  getPharmacyAnalytics
} from '../controllers/pharmacyController.js';


import { authenticateToken, requirePharmacy } from '../middleware/auth.js';
import {
  createRateLimiter,
  isAllowedSafeImageFile,
  isAllowedSpreadsheetFile,
} from '../utils/securityHelpers.js';

const router = express.Router();
const uploadPrescriptionMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (isAllowedSafeImageFile(file, { allowPdf: true })) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, GIF images or PDF files are allowed.'), false);
    }
  },
});

const uploadBulkSheetMulter = multer({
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

const prescriptionUploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: 'rx-upload',
  message: 'Too many prescription uploads. Please wait a few minutes before trying again.',
});

// Public/Patient routes
router.get('/medicines/search', searchMedicines);
router.post('/prescriptions/upload', prescriptionUploadLimiter, uploadPrescriptionMulter.single('image'), uploadPublicPrescription);
router.post('/prescriptions/broadcast', prescriptionUploadLimiter, broadcastPrescription);
router.get('/prescriptions/:id/status', getPrescriptionOrderStatus);
router.get('/prescriptions/:id/quotes', getQuotesForUser);
router.post('/prescriptions/:id/cancel', cancelPrescriptionOrder);
router.post('/prescriptions/:id/select-quote', selectQuote);
router.put('/prescriptions/:id/status', authenticateToken, requirePharmacy, updatePrescriptionOrderStatus);

// Auth required from here
router.use(authenticateToken);

// Patient/User: Auto-assign pharmacy
router.post('/auto-assign', autoAssignOrder);
router.get('/prescriptions/patient-orders', getPatientPrescriptions);
router.post('/prescriptions/:id/confirm', confirmPrescriptionOrder);

const requirePharmacyOrClinicStaff = (req, res, next) => {
  const role = String(req.user?.role || '').toLowerCase();
  if (['pharmacy', 'admin', 'orgadmin', 'superadmin', 'doctor', 'receptionist'].includes(role)) {
    return next();
  }
  return res.status(403).json({ message: 'Staff or pharmacy access required' });
};

const requirePharmacyOrAdmin = (req, res, next) => {
  const role = String(req.user?.role || '').toLowerCase();
  if (['pharmacy', 'admin', 'orgadmin', 'superadmin'].includes(role)) {
    return next();
  }
  return res.status(403).json({ message: 'Pharmacy or admin access required' });
};

// Products list accessible to authenticated clinic staff and pharmacy users
router.route('/products')
  .get(requirePharmacyOrClinicStaff, getProducts)
  .post(requirePharmacyOrAdmin, createProduct);

// The following routes are for users with 'pharmacy' role only
router.use(requirePharmacy);

// Pharmacy: Broadcasts & Prescriptions
router.get('/prescriptions/broadcasts', getBroadcastedOrders);
router.get('/prescriptions/my-orders', getPharmacyPrescriptions);
router.post('/prescriptions/:id/quote', submitQuote);


router.get('/dashboard/stats', getDashboardStats);
router.get('/analytics', getPharmacyAnalytics);

router.route('/inventory')
  .get(getInventory)
  .post(updateInventory);

router.get('/inventory/:productId/logs', getInventoryLogs);

router.post('/inventory/bulk-upload', uploadBulkSheetMulter.single('file'), bulkUploadInventory);
router.post('/inventory/dispense', dispenseMedicine);

router.route('/orders')
  .get(getOrders);

router.patch('/orders/:id/status', updateOrderStatus);



router.route('/profile')
  .get(getPharmacyProfile)
  .put(updatePharmacyProfile);

export default router;
