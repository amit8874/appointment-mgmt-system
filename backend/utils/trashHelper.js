import mongoose from 'mongoose';
import TrashItem from '../models/TrashItem.js';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const extractObjectId = (val) => {
  if (!val) return null;
  if (val instanceof mongoose.Types.ObjectId) return val;
  if (typeof val === 'object' && val._id) {
    return extractObjectId(val._id);
  }
  const str = String(val).trim();
  return mongoose.Types.ObjectId.isValid(str) ? new mongoose.Types.ObjectId(str) : null;
};

export const toPlainDoc = (doc) => {
  if (!doc) return null;
  if (typeof doc.toObject === 'function') {
    return doc.toObject({ depopulate: true });
  }
  return doc;
};

export const formatShortDate = (dateVal, timeStr = '') => {
  if (!dateVal) return timeStr || '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) {
    return [String(dateVal), timeStr].filter(Boolean).join(' • ');
  }
  const datePart = d.toLocaleDateString('en-GB');
  return timeStr ? `${datePart} • ${timeStr}` : datePart;
};

export const extractDeletedBy = (req) => {
  const user = req?.user;
  if (!user) {
    return { userId: null, name: 'System', role: '' };
  }
  const fullName =
    (user.name || [user.firstName, user.lastName].filter(Boolean).join(' ')).trim() ||
    user.email ||
    'Staff';
  return {
    userId: user._id || null,
    name: fullName,
    role: user.role || '',
  };
};

/**
 * Archive any deleted document (and optional cascading companion docs) into TrashItem.
 * MongoDB TTL index on TrashItem.expiresAt automatically purges it after 30 days.
 */
export const moveToTrash = async ({
  req,
  organizationId,
  category,
  itemType,
  title,
  subtitle = '',
  clientName = '',
  patientId = null,
  location,
  modelName,
  doc,
  isSoftDeleted = false,
  companions = [],
  s3KeysToDeleteOnPurge = [],
}) => {
  try {
    const plain = toPlainDoc(doc);
    if (!plain || !plain._id) return null;

    const resolvedOrgId =
      extractObjectId(organizationId) ||
      extractObjectId(plain.organizationId) ||
      extractObjectId(req?.tenantId) ||
      extractObjectId(req?.user?.organizationId);

    if (!resolvedOrgId) {
      console.warn(`[TrashHelper] Skipping moveToTrash for ${modelName}:${plain._id} — missing organizationId`);
      return null;
    }

    const normalizedCompanions = (companions || [])
      .map((c) => {
        const compPlain = toPlainDoc(c.doc || c.document);
        if (!compPlain || !compPlain._id || !c.modelName) return null;
        return {
          modelName: c.modelName,
          originalId: extractObjectId(compPlain._id) || compPlain._id,
          document: compPlain,
          isSoftDeleted: Boolean(c.isSoftDeleted),
        };
      })
      .filter(Boolean);

    const rawActor = extractDeletedBy(req);
    const now = new Date();
    const trashItem = await TrashItem.create({
      organizationId: resolvedOrgId,
      category,
      itemType,
      title: String(title || 'Untitled item').trim() || 'Untitled item',
      subtitle: String(subtitle || '').trim(),
      clientName: String(clientName || '').trim(),
      patientId: patientId ?? plain.patientId ?? null,
      location: String(location || category),
      modelName,
      originalId: extractObjectId(plain._id) || plain._id,
      document: plain,
      isSoftDeleted,
      companions: normalizedCompanions,
      s3KeysToDeleteOnPurge: (s3KeysToDeleteOnPurge || []).filter(Boolean),
      deletedBy: {
        userId: extractObjectId(rawActor.userId),
        name: rawActor.name,
        role: rawActor.role,
      },
      deletedAt: now,
      expiresAt: new Date(now.getTime() + THIRTY_DAYS_MS),
    });

    return trashItem;
  } catch (error) {
    console.error(`[TrashHelper] Failed to archive ${modelName}:`, error);
    return null;
  }
};
