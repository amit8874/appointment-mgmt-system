import DentalTreatment from '../models/DentalTreatment.js';
import DentalImage from '../models/DentalImage.js';
import Patient from '../models/PaitentEditProfile.js';
import Appointment from '../models/Appointment.js';
import Billing from '../models/Billing.js';
import DentalProcedureMaster from '../models/DentalProcedureMaster.js';
import mongoose from 'mongoose';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import {
  getMergedServicesForOrganization,
  upsertServiceAndOrgPrice,
  upsertServicesBulk,
  updateOrganizationService,
  deleteOrganizationService,
} from '../utils/serviceCatalogHelper.js';

const resolveDoctorUserId = async (doctorIdStr, tenantId) => {
  if (!doctorIdStr) return null;
  
  try {
    const User = mongoose.model('User');
    const Doctor = mongoose.model('Doctor');

    // 1. If it's a valid ObjectId
    if (mongoose.Types.ObjectId.isValid(doctorIdStr)) {
      const oid = new mongoose.Types.ObjectId(doctorIdStr);
      
      // Check if it's already a User ID
      const userExists = await User.exists({ _id: oid });
      if (userExists) {
        return oid;
      }

      // If not, check if it's a Doctor ID
      const docDoc = await Doctor.findById(oid).lean();
      if (docDoc) {
        const queryOr = [];
        if (docDoc.phone) queryOr.push({ mobile: docDoc.phone });
        if (docDoc.email) queryOr.push({ email: docDoc.email });
        if (queryOr.length > 0) {
          const userDoc = await User.findOne({
            role: 'doctor',
            organizationId: tenantId,
            $or: queryOr
          }).lean();
          if (userDoc) {
            return userDoc._id;
          }
        }
      }
      return oid; // fallback
    }

    // 2. If it's a custom string (like "DOC663C92")
    const docDoc = await Doctor.findOne({ doctorId: doctorIdStr, organizationId: tenantId }).lean();
    if (docDoc) {
      const queryOr = [];
      if (docDoc.phone) queryOr.push({ mobile: docDoc.phone });
      if (docDoc.email) queryOr.push({ email: docDoc.email });
      if (queryOr.length > 0) {
        const userDoc = await User.findOne({
          role: 'doctor',
          organizationId: tenantId,
          $or: queryOr
        }).lean();
        if (userDoc) {
          return userDoc._id;
        }
      }

      // Suffix regex fallback if user isn't found by mobile/email
      if (doctorIdStr.startsWith('DOC')) {
        const hexSuffix = doctorIdStr.substring(3).toLowerCase();
        if (hexSuffix.length === 6) {
          const userDocBySuffix = await User.findOne({
            role: 'doctor',
            organizationId: tenantId,
            _id: { $regex: new RegExp(`${hexSuffix}$`, 'i') }
          }).lean();
          if (userDocBySuffix) {
            return userDocBySuffix._id;
          }
        }
      }
    }
  } catch (err) {
    console.error('Error resolving doctor user ID:', err);
  }
  return null;
};

/**
 * Resolves a patient identifier (either a MongoDB ObjectId or a display
 * patientId like "000020") to the actual Patient document's _id.
 * Returns the ObjectId if already valid, otherwise looks up by display ID.
 */
const resolvePatientObjectId = async (patientId, organizationId) => {
  // If it already looks like a valid ObjectId, use it directly
  if (mongoose.Types.ObjectId.isValid(patientId) && String(new mongoose.Types.ObjectId(patientId)) === patientId) {
    return patientId;
  }
  // Otherwise treat it as a display patientId (e.g. "000020") and look up the real _id
  const patient = await Patient.findOne({ patientId, organizationId }).select('_id').lean();
  if (!patient) {
    return null;
  }
  return patient._id;
};

// ==========================================
// DENTIST DASHBOARD ENDPOINTS
// ==========================================

export const getDentistDashboard = async (req, res) => {
  try {
    const organizationId = req.tenantId;

    // 1. KPI Counts
    const treatments = await DentalTreatment.find({ organizationId });
    
    let rcts = 0;
    let extractions = 0;
    let ortho = 0;
    let planned = 0;
    let inProgress = 0;
    let completed = 0;
    let totalEstimated = 0;
    let totalPaid = 0;
    let totalDue = 0;

    treatments.forEach(t => {
      const proc = t.procedure.toLowerCase();
      if (proc.includes('rct') || proc.includes('canal')) rcts++;
      if (proc.includes('extraction') || proc.includes('extract') || proc.includes('removal')) extractions++;
      if (proc.includes('ortho') || proc.includes('brace') || proc.includes('alignment')) ortho++;

      if (t.status === 'Planned') planned++;
      else if (t.status === 'In Progress') inProgress++;
      else if (t.status === 'Completed') completed++;

      totalEstimated += t.estimatedCost || 0;
      totalPaid += t.paidAmount || 0;
      totalDue += t.dueAmount || 0;
    });

    // 2. Today's Dental Appointments
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const todayAppointments = await Appointment.find({
      organizationId,
      date: { $gte: startOfDay, $lte: endOfDay }
    }).populate('patientId', 'name mobile gender age isOviaanBooked bookingSource');

    // Filter appointments for doctors who are dentists or organizations with dental-specific notes
    // For dashboard simplicity, list all dental appointments or first 10
    const dentalAppointments = todayAppointments.slice(0, 10);

    // 3. High-Priority Dental Cases
    const highPriorityCases = await DentalTreatment.find({
      organizationId,
      $or: [
        { priority: 'High', status: { $ne: 'Completed' } },
        { dueAmount: { $gt: 1000 } }
      ]
    })
      .populate('patientId', 'name patientId mobile isOviaanBooked bookingSource')
      .sort({ dueAmount: -1, priority: 1 })
      .limit(10);

    // 4. Treatment progress trend (last 6 months)
    // Create an elegant chart payload
    const progressTrend = [
      { month: 'Jan', completed: 0, planned: 0 },
      { month: 'Feb', completed: 0, planned: 0 },
      { month: 'Mar', completed: 0, planned: 0 },
      { month: 'Apr', completed: 0, planned: 0 },
      { month: 'May', completed: 0, planned: 0 },
      { month: 'Jun', completed: 0, planned: 0 },
    ];

    res.json({
      kpis: {
        totalCases: treatments.length,
        rcts,
        extractions,
        ortho,
        planned,
        inProgress,
        completed,
        totalEstimated,
        totalPaid,
        totalDue
      },
      todayAppointments: dentalAppointments,
      highPriorityCases,
      progressTrend
    });
  } catch (error) {
    console.error('Error fetching dentist dashboard:', error);
    res.status(500).json({ message: 'Error fetching dentist dashboard statistics', error: error.message });
  }
};


// ==========================================
// DENTAL TREATMENTS CRUD API
// ==========================================

// List all treatments for a patient
export const getPatientTreatments = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;

    // Resolve display patientId (e.g. "000020") to actual MongoDB ObjectId
    const resolvedId = await resolvePatientObjectId(patientId, organizationId);
    if (!resolvedId) {
      return res.json([]); // Patient not found — return empty, not a crash
    }

    const treatments = await DentalTreatment.find({ 
      organizationId,
      patientId: resolvedId 
    }).sort({ date: -1, createdAt: -1 });

    res.json(treatments);
  } catch (error) {
    console.error('Error fetching patient treatments:', error);
    res.status(500).json({ message: 'Error fetching patient dental treatments', error: error.message });
  }
};

// Create a new treatment
export const createTreatment = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;
    const { toothNumber, procedure, notes, estimatedCost, discount, paidAmount, status, priority, nextVisitDate, date } = req.body;

    if (!toothNumber || !procedure) {
      return res.status(400).json({ message: 'Tooth number and procedure name are required' });
    }

    // Resolve display patientId to actual MongoDB ObjectId
    const resolvedId = await resolvePatientObjectId(patientId, organizationId);
    if (!resolvedId) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    const resolvedDoctorId = await resolveDoctorUserId(req.body.doctorId, organizationId) || req.user?._id;
    const newTreatment = new DentalTreatment({
      organizationId,
      patientId: resolvedId,
      doctorId: resolvedDoctorId,
      toothNumber,
      procedure,
      notes,
      date: date ? new Date(date) : new Date(),
      estimatedCost: estimatedCost || 0,
      discount: discount || 0,
      paidAmount: paidAmount !== undefined ? paidAmount : (estimatedCost || 0),
      status: status || 'Planned',
      priority: priority || 'Medium',
      nextVisitDate
    });

    await newTreatment.save();

    // Auto-upsert service in global catalog and save per-organization price
    if (procedure) {
      await upsertServiceAndOrgPrice(organizationId, procedure, estimatedCost);
    }

    res.status(201).json(newTreatment);
  } catch (error) {
    console.error('Error creating dental treatment:', error);
    res.status(500).json({ message: 'Error saving new dental treatment plan', error: error.message });
  }
};

// Update an existing treatment
export const updateTreatment = async (req, res) => {
  try {
    const { treatmentId } = req.params;
    const organizationId = req.tenantId;
    const { toothNumber, procedure, notes, estimatedCost, discount, paidAmount, status, priority, nextVisitDate, date } = req.body;

    const treatment = await DentalTreatment.findOne({ _id: treatmentId, organizationId });
    if (!treatment) {
      return res.status(404).json({ message: 'Dental treatment record not found' });
    }

    if (toothNumber !== undefined) treatment.toothNumber = toothNumber;
    if (procedure !== undefined) treatment.procedure = procedure;
    if (notes !== undefined) treatment.notes = notes;
    if (estimatedCost !== undefined) treatment.estimatedCost = estimatedCost;
    if (discount !== undefined) treatment.discount = discount;
    if (paidAmount !== undefined) treatment.paidAmount = paidAmount;
    if (status !== undefined) treatment.status = status;
    if (priority !== undefined) treatment.priority = priority;
    if (nextVisitDate !== undefined) treatment.nextVisitDate = nextVisitDate;
    if (date !== undefined) treatment.date = date ? new Date(date) : new Date();

    await treatment.save();

    // Auto-upsert service in global catalog and save per-organization price on update
    const activeProcedure = procedure !== undefined ? procedure : treatment.procedure;
    const activeCost = estimatedCost !== undefined ? estimatedCost : treatment.estimatedCost;
    if (activeProcedure && activeCost !== undefined) {
      await upsertServiceAndOrgPrice(organizationId, activeProcedure, activeCost);
    }

    res.json(treatment);
  } catch (error) {
    console.error('Error updating dental treatment:', error);
    res.status(500).json({ message: 'Error updating dental treatment record', error: error.message });
  }
};

// Delete a treatment
export const deleteTreatment = async (req, res) => {
  try {
    const { treatmentId } = req.params;
    const organizationId = req.tenantId;

    const treatment = await DentalTreatment.findOneAndDelete({ _id: treatmentId, organizationId });
    if (!treatment) {
      return res.status(404).json({ message: 'Dental treatment record not found' });
    }

    await moveToTrash({
      req,
      organizationId: treatment.organizationId || organizationId,
      category: 'Dental & Lab',
      itemType: 'Dental Treatment',
      title: treatment.treatmentName || treatment.procedure || `Tooth ${treatment.toothNumber || ''}`.trim() || 'Dental Treatment',
      subtitle: [treatment.toothNumber ? `Tooth #${treatment.toothNumber}` : '', treatment.cost ? `₹${treatment.cost}` : ''].filter(Boolean).join(' • '),
      patientId: treatment.patientId || null,
      location: 'Dental Treatments',
      modelName: 'DentalTreatment',
      doc: treatment,
    });

    res.json({ message: 'Dental treatment plan deleted successfully' });
  } catch (error) {
    console.error('Error deleting dental treatment:', error);
    res.status(500).json({ message: 'Error deleting dental treatment record', error: error.message });
  }
};


// ==========================================
// TOOTH CHART ENDPOINTS
// ==========================================

export const getToothChart = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;

    // Resolve display patientId to actual MongoDB ObjectId
    const resolvedId = await resolvePatientObjectId(patientId, organizationId);
    if (!resolvedId) {
      return res.json({}); // No patient found — return empty chart
    }

    // Aggregate treatments to list active conditions per tooth
    const treatments = await DentalTreatment.find({ organizationId, patientId: resolvedId });
    
    // Group treatments by toothNumber
    const chartData = {};
    treatments.forEach(t => {
      const tooth = t.toothNumber;
      if (!chartData[tooth]) {
        chartData[tooth] = [];
      }
      chartData[tooth].push(t);
    });

    res.json(chartData);
  } catch (error) {
    console.error('Error fetching tooth chart:', error);
    res.status(500).json({ message: 'Error retrieving tooth chart condition logs', error: error.message });
  }
};


// ==========================================
// DENTAL IMAGES ENDPOINTS
// ==========================================

// Get all dental images for a patient
export const getPatientImages = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;

    // Resolve display patientId (e.g. "000020") to actual MongoDB ObjectId
    const resolvedId = await resolvePatientObjectId(patientId, organizationId);
    if (!resolvedId) {
      return res.json([]); // Patient not found — return empty, not a crash
    }

    const images = await DentalImage.find({ organizationId, patientId: resolvedId }).sort({ date: -1 });

    // Refresh signed URLs on-the-fly so images remain accessible indefinitely
    const resolvedImages = await Promise.all(
      images.map(async (img) => {
        const item = img.toObject();
        try {
          if (item.imageUrl) {
            item.imageUrl = await resolveS3UrlIfNeeded(item.imageUrl, 86400 * 7);
          }
        } catch (err) {
          console.warn('[getPatientImages] Failed to resolve S3 URL for item:', err.message);
        }
        return item;
      })
    );

    res.json(resolvedImages);
  } catch (error) {
    console.error('Error fetching patient dental images:', error);
    res.status(500).json({ message: 'Error retrieving dental clinical images', error: error.message });
  }
};

// Upload a dental image
export const uploadDentalImage = async (req, res) => {
  try {
    const { patientId } = req.params;
    const organizationId = req.tenantId;
    const { imageType, imageUrl, publicId, s3Key, notes, date } = req.body;

    if (!imageType || !imageUrl) {
      return res.status(400).json({ message: 'Image type and Image URL are required' });
    }

    // Resolve display patientId to actual MongoDB ObjectId
    const resolvedId = await resolvePatientObjectId(patientId, organizationId);
    if (!resolvedId) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    // Extract S3 key if not directly provided
    let resolvedS3Key = s3Key || publicId || '';
    if (!resolvedS3Key && typeof imageUrl === 'string' && imageUrl.startsWith('http')) {
      try {
        const parsed = new URL(imageUrl);
        let pathKey = parsed.pathname.replace(/^\//, '');
        if (pathKey) resolvedS3Key = pathKey.split('?')[0];
      } catch (e) {}
    }

    const newImage = new DentalImage({
      organizationId,
      patientId: resolvedId,
      imageType,
      imageUrl,
      publicId: publicId || '',
      s3Key: resolvedS3Key,
      notes: notes || '',
      date: date || new Date()
    });

    await newImage.save();
    res.status(201).json(newImage);
  } catch (error) {
    console.error('Error uploading dental image:', error);
    res.status(500).json({ message: 'Error saving patient dental image log', error: error.message });
  }
};

// Delete a dental image
export const deleteDentalImage = async (req, res) => {
  try {
    const { imageId } = req.params;
    const organizationId = req.tenantId;

    const image = await DentalImage.findOneAndDelete({ _id: imageId, organizationId });
    if (!image) {
      return res.status(404).json({ message: 'Dental image record not found' });
    }

    const keyToDelete = image.s3Key || image.publicId;
    await moveToTrash({
      req,
      organizationId: image.organizationId || organizationId,
      category: 'Dental & Lab',
      itemType: 'Dental Image',
      title: image.imageType || 'Dental Image',
      subtitle: formatShortDate(image.date || image.createdAt),
      patientId: image.patientId || null,
      location: 'Dental Images',
      modelName: 'DentalImage',
      doc: image,
      s3KeysToDeleteOnPurge: keyToDelete ? [keyToDelete] : [],
    });

    res.json({ message: 'Dental image deleted successfully' });
  } catch (error) {
    console.error('Error deleting dental image:', error);
    res.status(500).json({ message: 'Error deleting patient dental image log', error: error.message });
  }
};

// ==========================================
// CUSTOM PROCEDURES MASTER ENDPOINTS
// ==========================================

// Get merged global + current organization procedures master list
export const getCustomProcedures = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const mergedProcedures = await getMergedServicesForOrganization(organizationId);
    res.json(mergedProcedures);
  } catch (error) {
    console.error('Error fetching custom dental procedures:', error);
    res.status(500).json({ message: 'Error fetching custom dental procedures', error: error.message });
  }
};

// Create or update a service globally + per-organization price/color/description override
export const createCustomProcedure = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { name, defaultCost, color, description } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Procedure name is required' });
    }

    const trimmedName = name.trim();
    const hasMeta =
      (typeof color === 'string' && color.trim().length > 0) ||
      (typeof description === 'string' && description.trim().length > 0);
    const updatedProcedure = await upsertServiceAndOrgPrice(
      organizationId,
      trimmedName,
      defaultCost,
      {
        allowZeroOverwrite: hasMeta,
        color: typeof color === 'string' ? color : undefined,
        description: typeof description === 'string' ? description : undefined,
      }
    );

    res.status(200).json(
      updatedProcedure || {
        name: trimmedName,
        defaultCost: Number(defaultCost) || 0,
        color: color || '',
        description: description || '',
      }
    );
  } catch (error) {
    console.error('Error saving custom dental procedure:', error);
    res.status(500).json({ message: 'Error saving custom dental procedure', error: error.message });
  }
};

// Update an organization's service (price, color, description, name)
export const updateCustomProcedure = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { id } = req.params;
    const { name, defaultCost, color, description, previousName } = req.body;

    const updated = await updateOrganizationService(organizationId, id, {
      name,
      defaultCost,
      color,
      description,
      previousName,
    });

    if (!updated) {
      return res.status(404).json({ message: 'Service not found or name missing' });
    }

    res.status(200).json(updated);
  } catch (error) {
    console.error('Error updating custom dental procedure:', error);
    res.status(500).json({ message: 'Error updating custom dental procedure', error: error.message });
  }
};

// Remove/hide a service for this organization only
export const deleteCustomProcedure = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { id } = req.params;
    const serviceName = req.query?.name || req.body?.name || '';

    const result = await deleteOrganizationService(organizationId, id, serviceName);
    if (result?.protected) {
      return res.status(400).json({ message: result.message || 'Consultation Fee cannot be deleted.' });
    }
    if (!result?.deleted) {
      return res.status(404).json({ message: 'Service not found' });
    }

    res.status(200).json({ message: 'Service removed from clinic' });
  } catch (error) {
    console.error('Error deleting custom dental procedure:', error);
    res.status(500).json({ message: 'Error deleting custom dental procedure', error: error.message });
  }
};

// Bulk sync services globally + per-organization price overrides
export const syncCustomProceduresBulk = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { procedures = [] } = req.body;
    const saved = await upsertServicesBulk(organizationId, procedures);
    res.status(200).json({ success: true, count: saved.length });
  } catch (error) {
    console.error('Error bulk syncing dental procedures:', error);
    res.status(500).json({ message: 'Error syncing dental procedures', error: error.message });
  }
};
