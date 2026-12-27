import MedicalRecord from '../models/MedicalRecord.js';
import Patient from '../models/PaitentEditProfile.js';
import mongoose from 'mongoose';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import { normalizeMobileLast10 } from '../utils/phoneUtils.js';

const CLINIC_STAFF_ROLES = new Set(['superadmin', 'orgadmin', 'admin', 'doctor', 'receptionist']);

const resolvePatientOwnership = async (patientIdParam, user, orgId) => {
  const userRole = String(user?.role || '').toLowerCase();
  const orgFilter = orgId && userRole !== 'superadmin' ? { organizationId: orgId } : {};

  let patientDoc = null;
  if (mongoose.Types.ObjectId.isValid(patientIdParam)) {
    patientDoc = await Patient.findOne({ _id: patientIdParam, ...orgFilter }).lean();
  }
  if (!patientDoc) {
    patientDoc = await Patient.findOne({ patientId: patientIdParam, ...orgFilter }).lean();
  }

  if (userRole === 'patient') {
    const userMobile = normalizeMobileLast10(user?.mobile || '');
    const patientMobile = normalizeMobileLast10(patientDoc?.mobile || '');
    const ownsRecord =
      String(user?._id) === String(patientIdParam) ||
      (patientDoc &&
        ((patientDoc.userId && String(patientDoc.userId) === String(user?._id)) ||
          (userMobile && patientMobile && userMobile === patientMobile)));
    if (!ownsRecord) {
      return { authorized: false, patientDoc: null };
    }
  }

  return { authorized: true, patientDoc };
};

// Get medical records for a specific patient
export const getPatientRecords = async (req, res) => {
  try {
    const { patientId } = req.params;
    const role = String(req.user?.role || '').toLowerCase();
    if (!CLINIC_STAFF_ROLES.has(role) && role !== 'patient') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const organizationId = req.tenantId || req.user?.organizationId;
    const isIndependentPatient = !organizationId && role === 'patient';

    if (!organizationId && role !== 'superadmin' && !isIndependentPatient) {
      return res.status(400).json({ message: 'Organization context is required' });
    }

    const { authorized, patientDoc } = await resolvePatientOwnership(patientId, req.user, organizationId);
    if (!authorized) {
      return res.status(403).json({ message: 'Not authorized to view these medical records' });
    }

    const matchIds = [patientId];
    if (patientDoc) {
      if (patientDoc._id) {
        matchIds.push(patientDoc._id.toString());
        matchIds.push(patientDoc._id);
      }
      if (patientDoc.patientId) {
        matchIds.push(patientDoc.patientId);
      }
    }

    const records = await MedicalRecord.find({
      ...(organizationId ? { organizationId } : {}),
      patientId: { $in: matchIds }
    }).sort({ date: -1 }).lean();

    const doctorIds = [...new Set(records.map(r => r.doctorId).filter(Boolean))];
    if (doctorIds.length > 0) {
      const Doctor = (await import('../models/Doctor.js')).default;
      const doctors = await Doctor.find({
        $or: [
          { doctorId: { $in: doctorIds } },
          { _id: { $in: doctorIds.filter(id => mongoose.Types.ObjectId.isValid(id)) } }
        ]
      }).select('doctorId qualification specialization department name').lean();

      const docMap = {};
      doctors.forEach(d => {
        if (d.doctorId) docMap[d.doctorId] = d;
        if (d._id) docMap[d._id.toString()] = d;
      });

      records.forEach(r => {
        if (r.doctorId && docMap[r.doctorId]) {
          r.doctorQualification = r.doctorQualification || docMap[r.doctorId].qualification || '';
          r.doctorSpecialization = r.doctorSpecialization || docMap[r.doctorId].specialization || docMap[r.doctorId].department || '';
        }
      });
    }

    res.status(200).json(records);
  } catch (error) {
    console.error('Error fetching medical records:', error);
    res.status(500).json({ message: 'Error fetching medical records', error: error.message });
  }
};

// Create a new medical record (e.g. from patient upload or staff entry)
export const createRecord = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    if (!CLINIC_STAFF_ROLES.has(role) && role !== 'patient') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const { 
      patientId, 
      organizationId: bodyOrgId, 
      doctorId,
      type, 
      title, 
      description, 
      status, 
      date, 
      attachmentUrl, 
      doctorName 
    } = req.body;

    if (!patientId || !type || !title) {
      console.warn('[MedicalRecord] Missing required fields:', { patientId, type, title });
      return res.status(400).json({ message: 'patientId, type, and title are required' });
    }

    const authoritativeOrgId =
      role === 'superadmin'
        ? (req.tenantId || bodyOrgId)
        : (req.tenantId || req.user?.organizationId || null);

    const { authorized, patientDoc } = await resolvePatientOwnership(patientId, req.user, authoritativeOrgId);
    if (!authorized) {
      return res.status(403).json({ message: 'Not authorized to create records for another patient' });
    }

    let resolvedPatientId = patientDoc?._id || patientId;
    if (!patientDoc && !mongoose.Types.ObjectId.isValid(patientId)) {
      const pDoc = await Patient.findOne({
        patientId,
        ...(authoritativeOrgId ? { organizationId: authoritativeOrgId } : {})
      }).select('_id').lean();
      if (pDoc && pDoc._id) {
        resolvedPatientId = pDoc._id;
      }
    }

    const newRecord = new MedicalRecord({
      patientId: resolvedPatientId,
      organizationId: authoritativeOrgId,
      doctorId: doctorId?._id || doctorId,
      type,
      title,
      description,
      status: status || 'Pending',
      date: date || Date.now(),
      attachmentUrl,
      doctorName: doctorName || 'Self Upload'
    });

    const savedRecord = await newRecord.save();
    console.log(`[MedicalRecord] Saved successfully: ${savedRecord._id} (${type})`);
    res.status(201).json(savedRecord);
  } catch (error) {
    console.error('[MedicalRecord] Create Error:', error);
    res.status(500).json({ 
      message: 'Error creating medical record', 
      error: error.message,
      details: error.errors ? Object.keys(error.errors).map(k => error.errors[k].message) : []
    });
  }
};

// Update a medical record
export const updateRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const role = String(req.user?.role || '').toLowerCase();
    if (!CLINIC_STAFF_ROLES.has(role) && role !== 'patient') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const organizationId = req.tenantId || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(organizationId && role !== 'superadmin' ? { organizationId } : {})
    };

    const existing = await MedicalRecord.findOne(filter);
    if (!existing) {
      return res.status(404).json({ message: 'Record not found' });
    }

    if (role === 'patient') {
      const { authorized } = await resolvePatientOwnership(String(existing.patientId), req.user, organizationId);
      if (!authorized) {
        return res.status(403).json({ message: 'Not authorized to update this medical record' });
      }
    }

    const ALLOWED_FIELDS = ['title', 'description', 'type', 'date', 'attachmentUrl', 'status', 'doctorName', 'notes', 'prescription'];
    const safeUpdate = {};
    for (const key of ALLOWED_FIELDS) {
      if (req.body?.[key] !== undefined) {
        safeUpdate[key] = req.body[key];
      }
    }

    const updatedRecord = await MedicalRecord.findOneAndUpdate(filter, { $set: safeUpdate }, { new: true });
    res.status(200).json(updatedRecord);
  } catch (error) {
    console.error('Error updating medical record:', error);
    res.status(500).json({ message: 'Error updating medical record', error: error.message });
  }
};

// Delete a medical record
export const deleteRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const role = String(req.user?.role || '').toLowerCase();
    if (!CLINIC_STAFF_ROLES.has(role) && role !== 'patient') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const organizationId = req.tenantId || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(organizationId && role !== 'superadmin' ? { organizationId } : {})
    };

    const existing = await MedicalRecord.findOne(filter);
    if (!existing) {
      return res.status(404).json({ message: 'Record not found' });
    }

    if (role === 'patient') {
      const { authorized } = await resolvePatientOwnership(String(existing.patientId), req.user, organizationId);
      if (!authorized) {
        return res.status(403).json({ message: 'Not authorized to delete this medical record' });
      }
    }

    const deletedRecord = await MedicalRecord.findOneAndDelete(filter);
    if (!deletedRecord) {
      return res.status(404).json({ message: 'Record not found' });
    }

    await moveToTrash({
      req,
      organizationId: deletedRecord.organizationId || organizationId,
      category: 'Notes & Documents',
      itemType: 'Medical Record',
      title: deletedRecord.title || deletedRecord.diagnosis || 'Medical Record',
      subtitle: formatShortDate(deletedRecord.visitDate || deletedRecord.createdAt),
      patientId: deletedRecord.patientId || null,
      location: 'Medical Records',
      modelName: 'MedicalRecord',
      doc: deletedRecord,
    });

    res.status(200).json({ message: 'Record deleted successfully' });
  } catch (error) {
    console.error('Error deleting medical record:', error);
    res.status(500).json({ message: 'Error deleting medical record', error: error.message });
  }
};
