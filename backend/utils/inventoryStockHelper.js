import MedicineBatch from '../models/MedicineBatch.js';
import Product from '../models/Product.js';

/**
 * Restores MedicineBatch stock after a failed bill creation or bill cancellation/deletion.
 */
export const rollbackMedicineBatchDeductions = async (deductions = [], organizationId) => {
  for (const d of deductions) {
    const qty = Number(d?.quantity || d?.takeFromBatch || 0);
    if (!d?.batchId || !(qty > 0)) continue;
    await MedicineBatch.findOneAndUpdate(
      { _id: d.batchId, organizationId },
      { $inc: { stockQuantity: qty } }
    ).catch((err) =>
      console.error('[InventoryStockHelper] Failed medicine batch rollback:', d.batchId, err.message)
    );
  }
};

/**
 * Restores Product stock after a failed POS checkout or POS bill deletion.
 */
export const rollbackProductStockDeductions = async (deductions = [], organizationId) => {
  for (const d of deductions) {
    const qty = Number(d?.qty || d?.quantity || 0);
    if (!d?.productId || !(qty > 0)) continue;
    await Product.findOneAndUpdate(
      { _id: d.productId, organizationId },
      { $inc: { stock: qty } }
    ).catch((err) =>
      console.error('[InventoryStockHelper] Failed product stock rollback:', d.productId, err.message)
    );
  }
};

/**
 * Atomically deducts unexpired medicine stock in FEFO order using conditional $inc.
 * Automatically rolls back partial deductions for this item if concurrent requests exhaust stock.
 */
export const deductFefoMedicineBatches = async ({
  organizationId,
  medicineId,
  quantity,
  medicineName = 'Medicine',
}) => {
  const reqQty = Number(quantity);
  if (!Number.isFinite(reqQty) || reqQty <= 0) {
    const err = new Error(`Invalid quantity for ${medicineName}`);
    err.statusCode = 400;
    throw err;
  }

  let remainingQty = reqQty;
  const itemDeductions = [];
  const candidateBatches = await MedicineBatch.find({
    organizationId,
    medicineId,
    status: 'Active',
    expiryDate: { $gt: new Date() },
    stockQuantity: { $gt: 0 },
  }).sort({ expiryDate: 1 });

  for (const candidate of candidateBatches) {
    if (remainingQty <= 0) break;
    const takeFromBatch = Math.min(candidate.stockQuantity, remainingQty);
    if (takeFromBatch <= 0) continue;

    const updatedBatch = await MedicineBatch.findOneAndUpdate(
      {
        _id: candidate._id,
        organizationId,
        status: 'Active',
        expiryDate: { $gt: new Date() },
        stockQuantity: { $gte: takeFromBatch },
      },
      { $inc: { stockQuantity: -takeFromBatch } },
      { new: true }
    );

    if (!updatedBatch) {
      continue;
    }

    itemDeductions.push({
      batchId: updatedBatch._id,
      batch: updatedBatch,
      quantity: takeFromBatch,
    });
    remainingQty -= takeFromBatch;
  }

  if (remainingQty > 0) {
    await rollbackMedicineBatchDeductions(itemDeductions, organizationId);
    const stockErr = new Error(
      `Insufficient unexpired stock for ${medicineName}. Short by ${remainingQty} units.`
    );
    stockErr.statusCode = 400;
    throw stockErr;
  }

  return itemDeductions;
};
