import mongoose from 'mongoose';
import TrashItem from '../models/TrashItem.js';

// Import restorable models so mongoose.model(...) is guaranteed registered
import '../models/PaitentEditProfile.js';
import '../models/Billing.js';
import '../models/Appointment.js';
import '../models/ConfirmedAppointment.js';
import '../models/PendingAppointment.js';
import '../models/CancelledAppointment.js';
import '../models/PatientClinicalNote.js';
import '../models/PatientNote.js';
import '../models/PatientProgressImage.js';
import '../models/PatientProgressComparison.js';
import '../models/ProgressNoteMaster.js';
import '../models/MedicalRecord.js';
import '../models/Doctor.js';
import '../models/Receptionist.js';
import '../models/User.js';
import '../models/CalendarTask.js';
import '../models/FollowUpReminder.js';
import '../models/DentalEquipmentExpense.js';
import '../models/DentalConsumerProductExpense.js';
import '../models/DentalLabExpense.js';
import '../models/OtherExpense.js';
import '../models/ExpenseRecord.js';
import '../models/ConsultationVisit.js';
import '../models/DentalLaboratory.js';
import '../models/DentalLabCase.js';
import '../models/DentalTreatment.js';
import '../models/DentalQuotation.js';
import '../models/DentalImage.js';
import '../models/Product.js';
import '../models/Supplier.js';
import '../models/PrescriptionTemplate.js';
import '../models/PrescriptionContentTemplate.js';
import '../models/InvoiceTemplate.js';
import '../models/ServiceRequest.js';
import '../models/Notification.js';

import { deleteFileFromS3 } from '../services/s3Service.js';
import {
  syncAppointmentToGoogleCalendar,
  syncCalendarTaskToGoogleCalendar,
} from '../services/googleCalendarService.js';

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const restoreSingleRecord = async ({ modelName, originalId, document, isSoftDeleted, organizationId }) => {
  if (!modelName || !document) return null;
  const Model = mongoose.models[modelName] || mongoose.model(modelName);
  if (!Model) {
    throw new Error(`Unknown model for restore: ${modelName}`);
  }

  const orgScope = organizationId ? { organizationId } : {};

  if (isSoftDeleted && originalId) {
    const updated = await Model.findOneAndUpdate(
      { _id: originalId, ...orgScope },
      { $set: { isDeleted: false } },
      { new: true }
    );
    if (updated) return updated;
  }

  const targetId = originalId || document._id;
  if (targetId) {
    const existing = await Model.findOne({ _id: targetId, ...orgScope }).lean();
    if (existing) {
      if (isSoftDeleted) {
        return Model.findOneAndUpdate({ _id: targetId, ...orgScope }, { $set: { isDeleted: false } }, { new: true });
      }
      return existing;
    }
  }

  const payload = { ...document };
  delete payload.__v;
  if (organizationId) payload.organizationId = organizationId;
  const created = await Model.create(payload);
  return created || null;
};

const postRestoreSideEffects = async (item, restoredDoc) => {
  if (!restoredDoc) return;
  try {
    if (
      item.modelName === 'ConfirmedAppointment' ||
      item.modelName === 'PendingAppointment' ||
      item.modelName === 'Appointment'
    ) {
      try {
        const CancelledModel = mongoose.models.CancelledAppointment || mongoose.model('CancelledAppointment');
        if (CancelledModel && restoredDoc._id) {
          await CancelledModel.deleteOne({ _id: restoredDoc._id });
        }
      } catch (_) {}
      await syncAppointmentToGoogleCalendar(restoredDoc);
    } else if (item.modelName === 'CalendarTask') {
      await syncCalendarTaskToGoogleCalendar(restoredDoc);
    }
  } catch (err) {
    console.warn(`[TrashController] Post-restore Google Calendar sync skipped for ${item.modelName}:`, err.message);
  }
};

const purgeTrashDocsAndAssets = async (items, organizationId = null) => {
  const orgScope = organizationId ? { organizationId } : {};
  for (const item of items) {
    const itemScope = item.organizationId ? { organizationId: item.organizationId } : orgScope;
    // Permanently remove soft-deleted primary/companion records from their collections
    if (item.isSoftDeleted && item.modelName && item.originalId) {
      try {
        const Model = mongoose.models[item.modelName] || mongoose.model(item.modelName);
        if (Model) await Model.deleteOne({ _id: item.originalId, ...itemScope });
      } catch (err) {
        console.warn(`[TrashController] Soft-delete purge failed for ${item.modelName}:${item.originalId}:`, err.message);
      }
    }

    if (Array.isArray(item.companions)) {
      for (const comp of item.companions) {
        if (comp.isSoftDeleted && comp.modelName && comp.originalId) {
          try {
            const CompModel = mongoose.models[comp.modelName] || mongoose.model(comp.modelName);
            if (CompModel) await CompModel.deleteOne({ _id: comp.originalId, ...itemScope });
          } catch (err) {
            console.warn(`[TrashController] Companion purge failed for ${comp.modelName}:${comp.originalId}:`, err.message);
          }
        }
      }
    }

    // Delete any deferred S3 objects now that the item is permanently deleted
    if (Array.isArray(item.s3KeysToDeleteOnPurge) && item.s3KeysToDeleteOnPurge.length > 0) {
      for (const key of item.s3KeysToDeleteOnPurge) {
        if (!key) continue;
        try {
          await deleteFileFromS3(key);
        } catch (s3Err) {
          console.warn(`[TrashController] Deferred S3 delete failed for key ${key}:`, s3Err.message);
        }
      }
    }
  }
};

// GET /api/trash
export const getTrashItems = async (req, res) => {
  try {
    const rawOrgId = req.tenantId?._id || req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const { category = 'All', search = '', sort = 'desc' } = req.query;

    const orgObjectId =
      rawOrgId && mongoose.Types.ObjectId.isValid(String(rawOrgId))
        ? new mongoose.Types.ObjectId(String(rawOrgId))
        : null;

    if (!orgObjectId && req.user?.role !== 'superadmin') {
      return res.status(400).json({ success: false, message: 'Organization context is required' });
    }

    const baseFilter = orgObjectId ? { organizationId: orgObjectId } : {};

    // Category summary counts across all trash items in this org
    const groupedCounts = await TrashItem.aggregate([
      { $match: baseFilter },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]);

    const categoryCounts = {};
    let total = 0;
    for (const row of groupedCounts) {
      categoryCounts[row._id] = row.count;
      total += row.count;
    }

    const queryFilter = { ...baseFilter };
    if (category && category !== 'All') {
      queryFilter.category = category;
    }

    if (search && String(search).trim()) {
      const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
      queryFilter.$or = [
        { title: rx },
        { subtitle: rx },
        { clientName: rx },
        { itemType: rx },
        { location: rx },
        { 'deletedBy.name': rx },
      ];
    }

    const sortDir = sort === 'asc' ? 1 : -1;
    const items = await TrashItem.find(queryFilter)
      .select('-document -companions')
      .sort({ deletedAt: sortDir, createdAt: sortDir })
      .lean();

    res.json({
      success: true,
      items,
      total,
      filteredTotal: items.length,
      categoryCounts,
    });
  } catch (error) {
    console.error('[TrashController] getTrashItems error:', error);
    res.status(500).json({ success: false, message: 'Failed to load trash items' });
  }
};

// POST /api/trash/:id/restore
export const restoreTrashItem = async (req, res) => {
  try {
    const { id } = req.params;
    const item = await TrashItem.findOne({ _id: id, organizationId: req.tenantId });
    if (!item) {
      return res.status(404).json({ success: false, message: 'Trash item not found' });
    }

    const orgScopeId = item.organizationId || req.tenantId;
    const restoredDoc = await restoreSingleRecord({
      modelName: item.modelName,
      originalId: item.originalId,
      document: item.document,
      isSoftDeleted: item.isSoftDeleted,
      organizationId: orgScopeId,
    });

    if (Array.isArray(item.companions) && item.companions.length > 0) {
      for (const comp of item.companions) {
        try {
          await restoreSingleRecord({ ...comp, organizationId: orgScopeId });
        } catch (compErr) {
          console.warn(`[TrashController] Companion restore warning (${comp.modelName}):`, compErr.message);
        }
      }
    }

    await postRestoreSideEffects(item, restoredDoc);
    await TrashItem.deleteOne({ _id: item._id });

    res.json({
      success: true,
      message: `${item.itemType} restored successfully`,
      restoredId: item.originalId,
    });
  } catch (error) {
    console.error('[TrashController] restoreTrashItem error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to restore item' });
  }
};

// POST /api/trash/bulk-restore
export const bulkRestoreTrashItems = async (req, res) => {
  try {
    const { ids = [] } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'No items selected for restore' });
    }

    const items = await TrashItem.find({
      _id: { $in: ids },
      organizationId: req.tenantId,
    });

    let restoredCount = 0;
    const failedIds = [];

    for (const item of items) {
      try {
        const itemOrgId = item.organizationId || req.tenantId;
        const restoredDoc = await restoreSingleRecord({
          modelName: item.modelName,
          originalId: item.originalId,
          document: item.document,
          isSoftDeleted: item.isSoftDeleted,
          organizationId: itemOrgId,
        });

        if (Array.isArray(item.companions) && item.companions.length > 0) {
          for (const comp of item.companions) {
            try {
              await restoreSingleRecord({ ...comp, organizationId: itemOrgId });
            } catch (compErr) {
              console.warn(`[TrashController] Bulk companion restore warning (${comp.modelName}):`, compErr.message);
            }
          }
        }

        await postRestoreSideEffects(item, restoredDoc);
        await TrashItem.deleteOne({ _id: item._id });
        restoredCount += 1;
      } catch (err) {
        console.error(`[TrashController] Failed to bulk-restore item ${item._id}:`, err.message);
        failedIds.push(item._id);
      }
    }

    res.json({
      success: true,
      message: `${restoredCount} item(s) restored`,
      restoredCount,
      failedIds,
    });
  } catch (error) {
    console.error('[TrashController] bulkRestoreTrashItems error:', error);
    res.status(500).json({ success: false, message: 'Failed to restore selected items' });
  }
};

// DELETE /api/trash/:id
export const permanentlyDeleteTrashItem = async (req, res) => {
  try {
    const { id } = req.params;
    const item = await TrashItem.findOne({ _id: id, organizationId: req.tenantId }).lean();
    if (!item) {
      return res.status(404).json({ success: false, message: 'Trash item not found' });
    }

    await purgeTrashDocsAndAssets([item], req.tenantId);
    await TrashItem.deleteOne({ _id: item._id });

    res.json({
      success: true,
      message: 'Item permanently deleted',
    });
  } catch (error) {
    console.error('[TrashController] permanentlyDeleteTrashItem error:', error);
    res.status(500).json({ success: false, message: 'Failed to permanently delete item' });
  }
};

// POST /api/trash/bulk-delete
export const bulkDeleteTrashItems = async (req, res) => {
  try {
    const { ids = [] } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'No items selected' });
    }

    const items = await TrashItem.find({
      _id: { $in: ids },
      organizationId: req.tenantId,
    }).lean();

    await purgeTrashDocsAndAssets(items, req.tenantId);
    const result = await TrashItem.deleteMany({
      _id: { $in: items.map((i) => i._id) },
      organizationId: req.tenantId,
    });

    res.json({
      success: true,
      message: `${result.deletedCount || 0} item(s) permanently deleted`,
      deletedCount: result.deletedCount || 0,
    });
  } catch (error) {
    console.error('[TrashController] bulkDeleteTrashItems error:', error);
    res.status(500).json({ success: false, message: 'Failed to permanently delete selected items' });
  }
};

// DELETE /api/trash/empty
export const emptyTrash = async (req, res) => {
  try {
    const { category } = req.query;
    const filter = { organizationId: req.tenantId };
    if (category && category !== 'All') {
      filter.category = category;
    }

    const items = await TrashItem.find(filter).lean();
    if (items.length === 0) {
      return res.json({ success: true, message: 'Trash is already empty', deletedCount: 0 });
    }

    await purgeTrashDocsAndAssets(items, req.tenantId);
    const result = await TrashItem.deleteMany(filter);

    res.json({
      success: true,
      message: `Permanently deleted ${result.deletedCount || 0} item(s)`,
      deletedCount: result.deletedCount || 0,
    });
  } catch (error) {
    console.error('[TrashController] emptyTrash error:', error);
    res.status(500).json({ success: false, message: 'Failed to empty trash' });
  }
};
