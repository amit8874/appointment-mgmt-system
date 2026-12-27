import express from 'express';
import multer from 'multer';
import {
  getPharmacyDashboard,
  getAllMedicines,
  getFullInventory,
  addMedicine,
  updateMedicine,
  bulkUploadMedicines,
  addOpeningStock,
  createPurchase,
  createPharmacyBill,
  getSuppliers,
  addSupplier,
  updateSupplier,
  deleteSupplier,
  getPharmacyReports,
  getMedicineBatches,
  updateMedicineBatch
} from '../controllers/InternalPharmacyController.js';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import { isAllowedSpreadsheetFile } from '../utils/securityHelpers.js';

const router = express.Router();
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

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

router.get('/dashboard', requireTeamPermission('billing', 'view'), getPharmacyDashboard);
router.get('/medicines/all', getAllMedicines);
router.get('/inventory', getFullInventory);
router.post('/medicine', requireTeamPermission('billing', 'create'), addMedicine);
router.put('/medicine/:id', requireTeamPermission('billing', 'edit'), updateMedicine);
router.post('/inventory/bulk-upload', requireTeamPermission('billing', 'create'), upload.single('file'), bulkUploadMedicines);
router.post('/inventory/opening-stock', requireTeamPermission('billing', 'create'), addOpeningStock);
router.get('/medicine/:id/batches', getMedicineBatches);
router.put('/batch/:id', requireTeamPermission('billing', 'edit'), updateMedicineBatch);
router.post('/purchase', requireTeamPermission('billing', 'create'), createPurchase);
router.post('/billing', requireTeamPermission('billing', 'create'), createPharmacyBill);
router.get('/suppliers', getSuppliers);
router.post('/suppliers', requireTeamPermission('billing', 'create'), addSupplier);
router.put('/suppliers/:id', requireTeamPermission('billing', 'edit'), updateSupplier);
router.delete('/suppliers/:id', requireTeamPermission('billing', 'delete'), deleteSupplier);
router.get('/reports', requireTeamPermission('billing', 'view'), getPharmacyReports);

export default router;
