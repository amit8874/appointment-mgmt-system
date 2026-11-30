import MedicalRecord from '../models/MedicalRecord.js';
import Patient from '../models/PaitentEditProfile.js';
import mongoose from 'mongoose';

// Get medical records for a specific patient
export const getPatientRecords = async (req, res) => {
  try {
    const { patientId } = req.params;

    const organizationId = req.tenantId || req.user?.organizationId;
    const isIndependentPatient = !organizationId && req.user?.role === 'patient';

    if (!organizationId && req.user?.role !== 'superadmin' && !isIndependentPatient) {
      return res.status(400).json({ message: 'Organization context is required' });
    }

    let patientDoc = null;
    if (mongoose.Types.ObjectId.isValid(patientId)) {
      patientDoc = await Patient.findOne({
        _id: patientId,
        ...(organizationId ? { organizationId } : {})
      }).lean();
    }
    if (!patientDoc) {
      patientDoc = await Patient.findOne({
        patientId: patientId,
        ...(organizationId ? { organizationId } : {})
      }).lean();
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

// Create a new medical record (e.g. from patient upload)
export const createRecord = async (req, res) => {
  try {
    const { 
      patientId, 
      organizationId, 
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

    let resolvedPatientId = patientId;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      const pDoc = await Patient.findOne({
        patientId,
        ...(req.tenantId ? { organizationId: req.tenantId } : {})
      }).select('_id').lean();
      if (pDoc && pDoc._id) {
        resolvedPatientId = pDoc._id;
      }
    }

    const newRecord = new MedicalRecord({
      patientId: resolvedPatientId,
      organizationId: organizationId?._id || organizationId,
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
    const updateData = req.body;
    const organizationId = req.tenantId || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(organizationId && req.user?.role !== 'superadmin' ? { organizationId } : {})
    };

    const updatedRecord = await MedicalRecord.findOneAndUpdate(filter, updateData, { new: true });
    
    if (!updatedRecord) {
      return res.status(404).json({ message: 'Record not found' });
    }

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
    const organizationId = req.tenantId || req.user?.organizationId;
    const filter = {
      _id: id,
      ...(organizationId && req.user?.role !== 'superadmin' ? { organizationId } : {})
    };
    const deletedRecord = await MedicalRecord.findOneAndDelete(filter);

    if (!deletedRecord) {
      return res.status(404).json({ message: 'Record not found' });
    }

    res.status(200).json({ message: 'Record deleted successfully' });
  } catch (error) {
    console.error('Error deleting medical record:', error);
    res.status(500).json({ message: 'Error deleting medical record', error: error.message });
  }
};
