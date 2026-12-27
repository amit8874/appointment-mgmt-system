import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { requireTeamPermission } from '../utils/teamPermissionsHelper.js';
import {
  getAllBills,
  getBillingStats,
  getBillingPermissions,
  createBill,
  updateBillStatus,
  deleteBill,
  getBillById,
  createPOSBill,
  sendWhatsAppInvoice,
  sendEmailInvoice,
  getBillsByPatient,
  downloadInvoicePDF,
  updateBill,
  generatePatientStatement,
  sendWhatsAppStatement,
  getDailyCaseRegisterData,
  downloadDailyCaseRegisterPDF
} from '../controllers/billingController.js';

const router = express.Router();

// Apply authentication and tenant middleware to all routes
router.use(authenticateToken);
router.use(requireTenant);

// GET all billing records
router.get('/', requireTeamPermission('billing', 'view'), getAllBills);

// GET billing stats
router.get('/stats', requireTeamPermission('billing', 'view'), getBillingStats);

// GET clinic billing permissions (e.g. custom Bill/Invoice/Receipt number editing)
router.get('/permissions', requireTeamPermission('billing', 'view'), getBillingPermissions);

// GET billing records for a specific patient
router.get('/patient/:patientId', requireTeamPermission('billing', 'view'), getBillsByPatient);

// CREATE new POS bill (Fast checkout, stock deduction)
router.post('/pos', requireTeamPermission('billing', 'create'), createPOSBill);

// CREATE new standard bill
router.post('/', requireTeamPermission('billing', 'create'), createBill);

// UPDATE bill (Full update)
router.put('/:id', requireTeamPermission('billing', 'edit'), updateBill);

// DELETE bill
router.delete('/:id', requireTeamPermission('billing', 'delete'), deleteBill);

// GET Daily Case Register JSON data
router.get('/daily-case-register', requireTeamPermission('billing', 'view'), getDailyCaseRegisterData);

// GET Daily Case Register PDF
router.get('/daily-case-register/pdf', requireTeamPermission('billing', 'view'), downloadDailyCaseRegisterPDF);

// GET single bill by ID
router.get('/:id', requireTeamPermission('billing', 'view'), getBillById);

// SEND Invoice via WhatsApp
router.post('/:id/send-whatsapp', requireTeamPermission('billing', 'view'), sendWhatsAppInvoice);

// SEND Invoice via Email
router.post('/:id/send-email', requireTeamPermission('billing', 'view'), sendEmailInvoice);

// GET/GENERATE Invoice PDF
router.get('/:id/pdf', requireTeamPermission('billing', 'view'), downloadInvoicePDF);

// Patient Statement Routes
router.post('/patient/:patientId/statement', requireTeamPermission('billing', 'view'), generatePatientStatement);
router.post('/patient/:patientId/statement/whatsapp', requireTeamPermission('billing', 'view'), sendWhatsAppStatement);

export default router;
