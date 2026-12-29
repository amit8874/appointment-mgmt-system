import mongoose from 'mongoose';
import Patient from '../models/PaitentEditProfile.js';
import SkinPackage from '../models/SkinPackage.js';
import SkinChartMarker from '../models/SkinChartMarker.js';
import DermatologyProcedureLog from '../models/DermatologyProcedureLog.js';
import { computePackageMetrics, applyConsumeSitting } from '../utils/dermatologyPackageHelper.js';

const resolvePatientObjectId = async (patientIdParam, organizationId) => {
  if (!patientIdParam || !organizationId) return null;
  if (mongoose.Types.ObjectId.isValid(patientIdParam)) {
    const byObjId = await Patient.findOne({ _id: patientIdParam, organizationId }).select('_id').lean();
    if (byObjId) return byObjId._id;
  }
  const byPatientId = await Patient.findOne({ patientId: patientIdParam, organizationId }).select('_id').lean();
  return byPatientId ? byPatientId._id : null;
};

// ============================================================================
// 1. TREATMENT PACKAGES & SITTING TRACKER
// ============================================================================

export const getPatientSkinPackages = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const patientObjId = await resolvePatientObjectId(req.params.patientId, organizationId);
    if (!patientObjId) {
      return res.status(404).json({ message: 'Patient not found in clinic' });
    }

    const packages = await SkinPackage.find({ organizationId, patientId: patientObjId })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json(packages);
  } catch (error) {
    console.error('[Dermatology] Error fetching skin packages:', error);
    res.status(500).json({ message: 'Error fetching treatment packages', error: error.message });
  }
};

export const createSkinPackage = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const patientObjId = await resolvePatientObjectId(req.params.patientId, organizationId);
    if (!patientObjId) {
      return res.status(404).json({ message: 'Patient not found in clinic' });
    }

    const {
      packageName,
      category,
      treatmentArea,
      totalSessions,
      usedSessions = 0,
      packagePrice = 0,
      paidAmount = 0,
      paymentMode = 'UPI',
      startDate,
      expiryDate,
      doctorName,
      notes,
    } = req.body;

    if (!packageName || !String(packageName).trim()) {
      return res.status(400).json({ message: 'Package name is required' });
    }

    const metrics = computePackageMetrics({
      totalSessions,
      usedSessions,
      packagePrice,
      paidAmount,
      expiryDate,
      status: 'Active',
    });

    const newPkg = new SkinPackage({
      organizationId,
      patientId: patientObjId,
      doctorId: req.body.doctorId && mongoose.Types.ObjectId.isValid(req.body.doctorId) ? req.body.doctorId : undefined,
      doctorName: String(doctorName || req.user?.name || '').trim(),
      packageName: String(packageName).trim(),
      category: category || 'General',
      treatmentArea: String(treatmentArea || '').trim(),
      ...metrics,
      paymentMode: String(paymentMode || 'UPI').trim(),
      startDate: startDate ? new Date(startDate) : new Date(),
      expiryDate: expiryDate ? new Date(expiryDate) : null,
      notes: String(notes || '').trim(),
      createdBy: req.user?._id || req.user?.id,
    });

    await newPkg.save();
    res.status(201).json(newPkg);
  } catch (error) {
    console.error('[Dermatology] Error creating skin package:', error);
    res.status(500).json({ message: 'Error creating treatment package', error: error.message });
  }
};

export const updateSkinPackage = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { packageId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ message: 'Invalid package ID' });
    }

    const pkg = await SkinPackage.findOne({ _id: packageId, organizationId });
    if (!pkg) {
      return res.status(404).json({ message: 'Treatment package not found' });
    }

    const {
      packageName,
      category,
      treatmentArea,
      totalSessions,
      packagePrice,
      paidAmount,
      paymentMode,
      expiryDate,
      doctorName,
      notes,
      status,
    } = req.body;

    if (packageName !== undefined && String(packageName).trim()) pkg.packageName = String(packageName).trim();
    if (category !== undefined) pkg.category = category;
    if (treatmentArea !== undefined) pkg.treatmentArea = String(treatmentArea || '').trim();
    if (paymentMode !== undefined) pkg.paymentMode = String(paymentMode || 'UPI').trim();
    if (doctorName !== undefined) pkg.doctorName = String(doctorName || '').trim();
    if (notes !== undefined) pkg.notes = String(notes || '').trim();
    if (expiryDate !== undefined) pkg.expiryDate = expiryDate ? new Date(expiryDate) : null;

    const metrics = computePackageMetrics({
      totalSessions: totalSessions !== undefined ? totalSessions : pkg.totalSessions,
      usedSessions: pkg.usedSessions,
      packagePrice: packagePrice !== undefined ? packagePrice : pkg.packagePrice,
      paidAmount: paidAmount !== undefined ? paidAmount : pkg.paidAmount,
      expiryDate: pkg.expiryDate,
      status: status !== undefined ? status : pkg.status,
    });

    Object.assign(pkg, metrics);
    await pkg.save();
    res.status(200).json(pkg);
  } catch (error) {
    console.error('[Dermatology] Error updating skin package:', error);
    res.status(500).json({ message: 'Error updating treatment package', error: error.message });
  }
};

export const consumeSkinPackageSession = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { packageId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ message: 'Invalid package ID' });
    }

    const pkg = await SkinPackage.findOne({ _id: packageId, organizationId });
    if (!pkg) {
      return res.status(404).json({ message: 'Treatment package not found' });
    }

    const { updatedMetrics, newSessionEntry } = applyConsumeSitting(pkg.toObject(), {
      date: req.body?.date,
      doctorName: req.body?.doctorName || req.user?.name || pkg.doctorName,
      treatmentArea: req.body?.treatmentArea || pkg.treatmentArea,
      parametersSummary: req.body?.parametersSummary,
      notes: req.body?.notes,
      additionalPayment: req.body?.additionalPayment,
    });

    Object.assign(pkg, updatedMetrics);
    pkg.sessions.push({
      ...newSessionEntry,
      loggedBy: req.user?._id || req.user?.id,
    });

    await pkg.save();
    res.status(200).json(pkg);
  } catch (error) {
    const isClientErr =
      error.message.includes('No remaining sessions') ||
      error.message.includes('cancelled package');
    res.status(isClientErr ? 400 : 500).json({
      message: error.message || 'Error logging sitting',
    });
  }
};

export const deleteSkinPackage = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { packageId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(packageId)) {
      return res.status(400).json({ message: 'Invalid package ID' });
    }
    const deleted = await SkinPackage.findOneAndDelete({ _id: packageId, organizationId });
    if (!deleted) {
      return res.status(404).json({ message: 'Treatment package not found' });
    }
    res.status(200).json({ message: 'Treatment package removed' });
  } catch (error) {
    console.error('[Dermatology] Error deleting skin package:', error);
    res.status(500).json({ message: 'Error deleting treatment package', error: error.message });
  }
};

// ============================================================================
// 2. FACE / SCALP / BODY SKIN CHART MARKERS
// ============================================================================

export const getPatientSkinChart = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const patientObjId = await resolvePatientObjectId(req.params.patientId, organizationId);
    if (!patientObjId) {
      return res.status(404).json({ message: 'Patient not found in clinic' });
    }

    const query = { organizationId, patientId: patientObjId };
    if (req.query.view && ['face', 'scalp', 'body'].includes(req.query.view)) {
      query.view = req.query.view;
    }

    const markers = await SkinChartMarker.find(query).sort({ createdAt: -1 }).lean();
    res.status(200).json(markers);
  } catch (error) {
    console.error('[Dermatology] Error fetching skin chart markers:', error);
    res.status(500).json({ message: 'Error fetching skin map', error: error.message });
  }
};

export const createSkinChartMarker = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const patientObjId = await resolvePatientObjectId(req.params.patientId, organizationId);
    if (!patientObjId) {
      return res.status(404).json({ message: 'Patient not found in clinic' });
    }

    const { view, zoneId, zoneLabel, x, y, category, title, severity, status, treatmentApplied, notes, doctorName, recordedDate } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'Finding/lesion title is required' });
    }

    const marker = new SkinChartMarker({
      organizationId,
      patientId: patientObjId,
      doctorName: String(doctorName || req.user?.name || '').trim(),
      view: ['face', 'scalp', 'body'].includes(view) ? view : 'face',
      zoneId: String(zoneId || 'custom').trim(),
      zoneLabel: String(zoneLabel || 'Skin Zone').trim(),
      x: Math.min(100, Math.max(0, Number(x) || 50)),
      y: Math.min(100, Math.max(0, Number(y) || 50)),
      category: category || 'acne',
      title: String(title).trim(),
      severity: severity || 'Moderate',
      status: status || 'Active',
      treatmentApplied: String(treatmentApplied || '').trim(),
      notes: String(notes || '').trim(),
      recordedDate: recordedDate ? new Date(recordedDate) : new Date(),
      createdBy: req.user?._id || req.user?.id,
    });

    await marker.save();
    res.status(201).json(marker);
  } catch (error) {
    console.error('[Dermatology] Error creating skin chart marker:', error);
    res.status(500).json({ message: 'Error saving skin map pin', error: error.message });
  }
};

export const updateSkinChartMarker = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { markerId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(markerId)) {
      return res.status(400).json({ message: 'Invalid marker ID' });
    }

    const allowed = ['category', 'title', 'severity', 'status', 'treatmentApplied', 'notes', 'zoneLabel', 'x', 'y'];
    const updateObj = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        updateObj[key] = req.body[key];
      }
    }

    const updated = await SkinChartMarker.findOneAndUpdate(
      { _id: markerId, organizationId },
      { $set: updateObj },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ message: 'Skin map marker not found' });
    }
    res.status(200).json(updated);
  } catch (error) {
    console.error('[Dermatology] Error updating skin marker:', error);
    res.status(500).json({ message: 'Error updating skin map pin', error: error.message });
  }
};

export const deleteSkinChartMarker = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { markerId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(markerId)) {
      return res.status(400).json({ message: 'Invalid marker ID' });
    }

    const deleted = await SkinChartMarker.findOneAndDelete({ _id: markerId, organizationId });
    if (!deleted) {
      return res.status(404).json({ message: 'Skin map marker not found' });
    }
    res.status(200).json({ message: 'Skin map pin deleted' });
  } catch (error) {
    console.error('[Dermatology] Error deleting skin marker:', error);
    res.status(500).json({ message: 'Error deleting skin map pin', error: error.message });
  }
};

// ============================================================================
// 3. DERMATOLOGY PROCEDURE FLOWSHEETS (LASER / PEEL / INJECTABLE / PRP)
// ============================================================================

export const getPatientDermProcedures = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const patientObjId = await resolvePatientObjectId(req.params.patientId, organizationId);
    if (!patientObjId) {
      return res.status(404).json({ message: 'Patient not found in clinic' });
    }

    const logs = await DermatologyProcedureLog.find({ organizationId, patientId: patientObjId })
      .sort({ procedureDate: -1, createdAt: -1 })
      .lean();

    res.status(200).json(logs);
  } catch (error) {
    console.error('[Dermatology] Error fetching procedure logs:', error);
    res.status(500).json({ message: 'Error fetching procedure logs', error: error.message });
  }
};

export const createDermProcedureLog = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const patientObjId = await resolvePatientObjectId(req.params.patientId, organizationId);
    if (!patientObjId) {
      return res.status(404).json({ message: 'Patient not found in clinic' });
    }

    const {
      procedureType,
      procedureName,
      treatmentArea,
      procedureDate,
      parameters,
      anesthesia,
      immediateReaction,
      postCareAdvice,
      nextSittingDate,
      doctorName,
    } = req.body;

    if (!procedureName || !String(procedureName).trim()) {
      return res.status(400).json({ message: 'Procedure name is required' });
    }

    const log = new DermatologyProcedureLog({
      organizationId,
      patientId: patientObjId,
      doctorName: String(doctorName || req.user?.name || '').trim(),
      procedureType: procedureType || 'Laser',
      procedureName: String(procedureName).trim(),
      treatmentArea: String(treatmentArea || '').trim(),
      procedureDate: procedureDate ? new Date(procedureDate) : new Date(),
      parameters: parameters && typeof parameters === 'object' ? parameters : {},
      anesthesia: String(anesthesia || '').trim(),
      immediateReaction: String(immediateReaction || '').trim(),
      postCareAdvice: String(postCareAdvice || '').trim(),
      nextSittingDate: nextSittingDate ? new Date(nextSittingDate) : null,
      createdBy: req.user?._id || req.user?.id,
    });

    await log.save();
    res.status(201).json(log);
  } catch (error) {
    console.error('[Dermatology] Error creating procedure log:', error);
    res.status(500).json({ message: 'Error saving procedure log', error: error.message });
  }
};

export const updateDermProcedureLog = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { logId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(logId)) {
      return res.status(400).json({ message: 'Invalid procedure log ID' });
    }

    const allowed = [
      'procedureType',
      'procedureName',
      'treatmentArea',
      'procedureDate',
      'parameters',
      'anesthesia',
      'immediateReaction',
      'postCareAdvice',
      'nextSittingDate',
      'doctorName',
    ];
    const updateObj = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        updateObj[key] = req.body[key];
      }
    }

    const updated = await DermatologyProcedureLog.findOneAndUpdate(
      { _id: logId, organizationId },
      { $set: updateObj },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ message: 'Procedure log not found' });
    }
    res.status(200).json(updated);
  } catch (error) {
    console.error('[Dermatology] Error updating procedure log:', error);
    res.status(500).json({ message: 'Error updating procedure log', error: error.message });
  }
};

export const deleteDermProcedureLog = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { logId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(logId)) {
      return res.status(400).json({ message: 'Invalid procedure log ID' });
    }

    const deleted = await DermatologyProcedureLog.findOneAndDelete({ _id: logId, organizationId });
    if (!deleted) {
      return res.status(404).json({ message: 'Procedure log not found' });
    }
    res.status(200).json({ message: 'Procedure log deleted' });
  } catch (error) {
    console.error('[Dermatology] Error deleting procedure log:', error);
    res.status(500).json({ message: 'Error deleting procedure log', error: error.message });
  }
};
