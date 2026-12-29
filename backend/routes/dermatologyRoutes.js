import express from 'express';
import { authenticateToken, requireAdminOrReceptionistOrDoctor } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import {
  getPatientSkinPackages,
  createSkinPackage,
  updateSkinPackage,
  consumeSkinPackageSession,
  deleteSkinPackage,
  getPatientSkinChart,
  createSkinChartMarker,
  updateSkinChartMarker,
  deleteSkinChartMarker,
  getPatientDermProcedures,
  createDermProcedureLog,
  updateDermProcedureLog,
  deleteDermProcedureLog,
} from '../controllers/dermatologyController.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireTenant);
router.use(requireAdminOrReceptionistOrDoctor);

// Treatment packages & multi-sitting tracker
router.get('/patient/:patientId/packages', getPatientSkinPackages);
router.post('/patient/:patientId/packages', createSkinPackage);
router.put('/packages/:packageId', updateSkinPackage);
router.post('/packages/:packageId/consume', consumeSkinPackageSession);
router.delete('/packages/:packageId', deleteSkinPackage);

// Interactive Face / Scalp / Body skin map pins
router.get('/patient/:patientId/chart', getPatientSkinChart);
router.post('/patient/:patientId/chart', createSkinChartMarker);
router.put('/chart/:markerId', updateSkinChartMarker);
router.delete('/chart/:markerId', deleteSkinChartMarker);

// Laser, Peel & Injectable procedure flowsheet logs
router.get('/patient/:patientId/procedures', getPatientDermProcedures);
router.post('/patient/:patientId/procedures', createDermProcedureLog);
router.put('/procedures/:logId', updateDermProcedureLog);
router.delete('/procedures/:logId', deleteDermProcedureLog);

export default router;
