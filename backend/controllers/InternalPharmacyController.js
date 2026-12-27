import mongoose from 'mongoose';
import Medicine from '../models/Medicine.js';
import MedicineBatch from '../models/MedicineBatch.js';
import Supplier from '../models/Supplier.js';
import Manufacturer from '../models/Manufacturer.js';
import Purchase from '../models/Purchase.js';
import PurchaseItem from '../models/PurchaseItem.js';
import StockTransaction from '../models/StockTransaction.js';
import StockAdjustment from '../models/StockAdjustment.js';
import Billing from '../models/Billing.js';
import PharmacyBillItem from '../models/PharmacyBillItem.js';
import Counter from '../models/Counter.js';
import * as XLSX from 'xlsx';
import { calculatePharmacyInvoice } from '../utils/pharmacyInvoiceCalculator.js';
import { moveToTrash } from '../utils/trashHelper.js';
import { getIstDateYMD } from '../utils/dateUtils.js';
import { escapeRegex, pickAllowedFields } from '../utils/securityHelpers.js';
import {
  deductFefoMedicineBatches,
  rollbackMedicineBatchDeductions,
} from '../utils/inventoryStockHelper.js';

// --- Dashboard ---
export const getPharmacyDashboard = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Get unique medicine IDs that have active batches in this organization
    const medicineIdsWithBatches = await MedicineBatch.distinct('medicineId', { organizationId, status: 'Active' });

    const [
      totalMedicinesCount,
      batches,
      lowStockMeds,
      todaySales,
      recentPurchases,
      recentBills
    ] = await Promise.all([
      Medicine.countDocuments({ 
        $or: [
          { organizationId },
          { _id: { $in: medicineIdsWithBatches } }
        ]
      }),
      MedicineBatch.find({ organizationId, status: 'Active' }),
      Medicine.find({ 
        $or: [
          { organizationId },
          { _id: { $in: medicineIdsWithBatches } }
        ]
      }).lean(),
      Billing.aggregate([
        { $match: { organizationId: new mongoose.Types.ObjectId(organizationId), billType: 'Pharmacy', date: { $gte: today } } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Purchase.find({ organizationId }).sort({ createdAt: -1 }).limit(5),
      Billing.find({ organizationId, billType: 'Pharmacy' }).sort({ createdAt: -1 }).limit(5)
    ]);

    // Process batch data
    let totalStockQty = 0;
    let totalStockValue = 0;
    let expiredCount = 0;
    let expiringSoonCount = 0;
    const ninetyDaysFromNow = new Date();
    ninetyDaysFromNow.setDate(ninetyDaysFromNow.getDate() + 90);

    const batchStockMap = {}; // medicineId -> totalStock
    batches.forEach(batch => {
      const hasStock = (batch.stockQuantity || 0) > 0;
      const isExpired = batch.expiryDate < new Date();
      const isExpiringSoon = !isExpired && batch.expiryDate < ninetyDaysFromNow;
      
      if (isExpired && hasStock) {
        expiredCount++;
      } else if (isExpiringSoon && hasStock) {
        expiringSoonCount++;
      }

      // User requirement: Inventory total stock from non-expired active batches
      if (!isExpired && batch.status === 'Active') {
        totalStockQty += batch.stockQuantity;
        totalStockValue += (batch.stockQuantity * batch.purchasePrice);
        
        const medId = batch.medicineId.toString();
        batchStockMap[medId] = (batchStockMap[medId] || 0) + batch.stockQuantity;
      }
    });

    const lowStockItems = lowStockMeds.filter(med => {
      const stock = batchStockMap[med._id.toString()] || 0;
      return stock <= (med.minimumStockAlert || 10);
    });

    const outOfStockItems = lowStockMeds.filter(med => (batchStockMap[med._id.toString()] || 0) === 0);

    res.json({
      summary: {
        totalMedicines: totalMedicinesCount,
        totalStockQuantity: totalStockQty,
        totalStockValue,
        lowStockItems: lowStockItems.length,
        outOfStockItems: outOfStockItems.length,
        expiringSoon: expiringSoonCount,
        expiredMedicines: expiredCount,
        todayPharmacySales: todaySales[0]?.total || 0
      },
      lowStockMedicines: lowStockItems,
      outOfStockMedicines: outOfStockItems,
      expiredMedicines: batches.filter(b => b.expiryDate < new Date() && (b.stockQuantity || 0) > 0),
      expiringSoonMedicines: batches.filter(b => b.expiryDate > new Date() && b.expiryDate < ninetyDaysFromNow && (b.stockQuantity || 0) > 0),
      recentPurchases,
      recentPharmacyBills: recentBills
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllMedicines = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const medicineIdsWithBatches = await MedicineBatch.distinct('medicineId', { organizationId, status: 'Active' });
    const medicines = await Medicine.find({
      $or: [
        { organizationId },
        { _id: { $in: medicineIdsWithBatches } }
      ]
    }).sort({ name: 1 }).lean();

    // Fetch the latest batch for each medicine to provide auto-fill defaults
    const medicinesWithLastBatch = await Promise.all(medicines.map(async (med) => {
      const lastBatch = await MedicineBatch.findOne({ organizationId, medicineId: med._id })
        .sort({ createdAt: -1 })
        .lean();
      
      return {
        ...med,
        lastBatchNo: lastBatch?.batchNo || '',
        lastMrp: lastBatch?.mrp || 0,
        lastPurchasePrice: lastBatch?.purchasePrice || 0,
        lastSellingPrice: lastBatch?.sellingPrice || 0,
        lastExpiryDate: lastBatch?.expiryDate ? getIstDateYMD(lastBatch.expiryDate) : ''
      };
    }));

    res.json(medicinesWithLastBatch);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// --- Inventory ---
export const getFullInventory = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { search, manufacturer, type, category, stockStatus, expiryStatus } = req.query;

    // Defensive tenantId handling with validation
    let tenantIdObj = null;
    if (organizationId && mongoose.Types.ObjectId.isValid(organizationId)) {
      tenantIdObj = new mongoose.Types.ObjectId(organizationId);
    }

    const orgFilter = tenantIdObj || organizationId;

    // Get unique medicine IDs that have batches in this organization
    let medicineIdsWithBatches = [];
    try {
      medicineIdsWithBatches = await MedicineBatch.distinct('medicineId', { organizationId: orgFilter });
    } catch (e) {
      console.error('Error fetching batches:', e);
    }

    // BROAD visibility filter to catch ALL medicines the user should see
    const visibilityFilter = {
      $or: [
        { organizationId: orgFilter },
        { _id: { $in: medicineIdsWithBatches } }
      ]
    };

    let query = visibilityFilter;
    console.log('Pharmacy Inventory Query:', JSON.stringify(query));

    if (search) {
      query = {
        $and: [
          visibilityFilter,
          {
            $or: [
              { name: { $regex: search, $options: 'i' } },
              { genericName: { $regex: search, $options: 'i' } },
              { manufacturer: { $regex: search, $options: 'i' } },
              { category: { $regex: search, $options: 'i' } }
            ]
          }
        ]
      };
    }
    
    // Explicitly add organizationId to query if we are filtering by it
    // but the visibility filter already covers it.

    if (manufacturer) query.manufacturer = manufacturer;
    if (type) query.type = type;
    if (category) query.category = category;

    const medicines = await Medicine.find(query).lean();
    console.log(`Found ${medicines.length} medicines for query`);
    const medIds = medicines.map(m => m._id);

    const batches = await MedicineBatch.find({ organizationId: orgFilter, medicineId: { $in: medIds } }).lean();
    console.log(`Found ${batches.length} batches for those medicines`);

    const now = new Date();
    const result = medicines.map(med => {
      const medBatches = batches.filter(b => b.medicineId.toString() === med._id.toString());
      
      // Sort batches by expiryDate ascending (FEFO)
      const sortedBatches = [...medBatches].sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));

      // Sellable batches: active, non-expired, and stock > 0
      const sellableBatches = sortedBatches.filter(b => b.status === 'Active' && new Date(b.expiryDate) > now && (b.stockQuantity || 0) > 0);
      const totalStock = sellableBatches.reduce((acc, b) => acc + (b.stockQuantity || 0), 0);
      
      let status = 'In Stock';
      if (totalStock === 0) status = 'Out of Stock';
      else if (totalStock <= (med.minimumStockAlert || 10)) status = 'Low Stock';

      // Batches that currently have stock remaining
      const batchesWithStock = sortedBatches.filter(b => (b.stockQuantity || 0) > 0);

      let expiryStatusText = 'Valid';
      if (batchesWithStock.length > 0) {
        // If all batches that currently have stock are expired
        if (batchesWithStock.every(b => new Date(b.expiryDate) <= now)) {
          expiryStatusText = 'Expired';
        } else if (batchesWithStock.some(b => {
          const soon = new Date();
          soon.setDate(soon.getDate() + 90);
          return new Date(b.expiryDate) > now && new Date(b.expiryDate) <= soon;
        })) {
          expiryStatusText = 'Expiring Soon';
        } else {
          expiryStatusText = 'Valid';
        }
      } else if (sortedBatches.length > 0) {
        // If no stock left, look at latest batch's expiry
        const latestBatch = [...sortedBatches].sort((a, b) => new Date(b.expiryDate) - new Date(a.expiryDate))[0];
        if (latestBatch && new Date(latestBatch.expiryDate) <= now) {
          expiryStatusText = 'Expired';
        } else {
          expiryStatusText = 'Valid';
        }
      }

      // Best batch for display info (sellingPrice, mrp, expiryDate)
      const displayBatch = sellableBatches[0] || sortedBatches[sortedBatches.length - 1] || null;

      return {
        ...med,
        totalStock,
        batchCount: medBatches.length,
        mrp: displayBatch?.mrp || 0,
        purchasePrice: displayBatch?.purchasePrice || 0,
        sellingPrice: displayBatch?.sellingPrice || 0,
        batchNo: displayBatch?.batchNo || '',
        expiryDate: displayBatch?.expiryDate ? getIstDateYMD(displayBatch.expiryDate) : '',
        stockStatus: status,
        expiryStatus: expiryStatusText,
        batches: sortedBatches
      };
    });

    // Apply post-fetch filters for stockStatus and expiryStatus if needed
    let filteredResult = result;
    if (stockStatus) filteredResult = filteredResult.filter(r => r.stockStatus === stockStatus);
    if (expiryStatus) filteredResult = filteredResult.filter(r => r.expiryStatus === expiryStatus);

    res.json(filteredResult);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const ALLOWED_MEDICINE_FIELDS = [
  'name',
  'genericName',
  'manufacturer',
  'category',
  'type',
  'dose',
  'packSize',
  'unit',
  'hsnCode',
  'gstPercentage',
  'minimumStockAlert',
  'medicineImage',
  'description',
  'status',
  'salt',
];

const ALLOWED_SUPPLIER_FIELDS = [
  'name',
  'contactPerson',
  'email',
  'phone',
  'gstNumber',
  'address',
  'openingBalance',
  'status',
];

// --- Medicine CRUD ---
export const addMedicine = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { name } = req.body;

    const existing = await Medicine.findOne({ organizationId, name: { $regex: new RegExp(`^${escapeRegex(String(name || '').trim())}$`, 'i') } });
    if (existing) {
      return res.status(400).json({ message: 'Medicine with this name already exists in your pharmacy.' });
    }

    const safeData = pickAllowedFields(req.body, ALLOWED_MEDICINE_FIELDS);
    const medicine = new Medicine({ ...safeData, organizationId });
    await medicine.save();
    res.status(201).json(medicine);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateMedicine = async (req, res) => {
  try {
    const { id } = req.params;
    const safeUpdate = pickAllowedFields(req.body, ALLOWED_MEDICINE_FIELDS);
    const medicine = await Medicine.findOneAndUpdate(
      { _id: id, organizationId: req.tenantId },
      { $set: safeUpdate },
      { new: true, runValidators: true }
    );
    if (!medicine) return res.status(404).json({ message: 'Medicine not found' });
    res.json(medicine);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// --- Bulk Upload ---
export const bulkUploadMedicines = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { preview } = req.query;
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const data = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);

    const results = { added: 0, updated: 0, errors: [], previewRows: [] };

    for (const row of data) {
      try {
        const name = row['Medicine Name'] || row['name'];
        if (!name) {
          results.errors.push({ name: 'Unknown', error: 'Missing Medicine Name' });
          continue;
        }

        // Search within the organization since the global unique index is now removed
        const existing = await Medicine.findOne({ organizationId, name: { $regex: new RegExp(`^${escapeRegex(String(name || '').trim())}$`, 'i') } });
        
        if (preview === 'true') {
          results.previewRows.push({
            ...row,
            name,
            isDuplicate: !!existing,
            isValid: true,
            status: existing ? 'Update' : 'New'
          });
          continue;
        }

        let med;
        const medicineUpdateData = {
          name: name,
          genericName: row['Generic Name'] || row['genericName'],
          manufacturer: row['Manufacturer'] || row['manufacturer'],
          category: row['Category'] || row['category'],
          type: row['Type'] || row['type'],
          dose: row['Dose'] || row['dose'],
          packSize: row['Pack Size'] || row['packSize'],
          unit: row['Unit'] || row['unit'],
          hsnCode: row['HSN Code'] || row['hsnCode'],
          gstPercentage: row['GST %'] || row['gstPercentage'] || 0,
          minimumStockAlert: row['Minimum Stock Alert'] || row['minimumStockAlert'] || 10
        };

        if (existing) {
          med = await Medicine.findByIdAndUpdate(existing._id, medicineUpdateData, { new: true });
          results.updated++;
        } else {
          med = new Medicine({ ...medicineUpdateData, organizationId });
          await med.save();
          results.added++;
        }

        // Handle Opening Stock if provided
        const batchNo = row['Batch No'] || row['batchNo'];
        const openingStock = row['Opening Stock'] || row['stockQuantity'];
        if (openingStock && batchNo) {
          // Check if this batch already exists for this medicine in this organization
          let batch = await MedicineBatch.findOne({
            organizationId,
            medicineId: med._id,
            batchNo: String(batchNo)
          });

          if (batch) {
            // Update existing batch stock and details
            batch.stockQuantity += Number(openingStock);
            batch.initialStock += Number(openingStock);
            if (row['Expiry Date']) batch.expiryDate = new Date(row['Expiry Date']);
            if (row['MRP']) batch.mrp = Number(row['MRP']);
            if (row['Purchase Price']) batch.purchasePrice = Number(row['Purchase Price']);
            if (row['Selling Price']) batch.sellingPrice = Number(row['Selling Price']);
            if (new Date(batch.expiryDate) > new Date() && batch.status === 'Expired') {
              batch.status = 'Active';
            }
            await batch.save();
            
            await StockTransaction.create({
              organizationId,
              medicineId: med._id,
              batchId: batch._id,
              transactionType: 'Opening Stock Added',
              quantity: Number(openingStock),
              date: new Date()
            });
          } else {
            // Create new batch
            const expDate = row['Expiry Date'] ? new Date(row['Expiry Date']) : new Date();
            batch = new MedicineBatch({
              organizationId,
              medicineId: med._id,
              batchNo: String(batchNo),
              expiryDate: expDate,
              mrp: row['MRP'] || 0,
              purchasePrice: row['Purchase Price'] || 0,
              sellingPrice: row['Selling Price'] || 0,
              stockQuantity: Number(openingStock),
              initialStock: Number(openingStock),
              status: expDate > new Date() ? 'Active' : 'Expired'
            });
            await batch.save();

            await StockTransaction.create({
              organizationId,
              medicineId: med._id,
              batchId: batch._id,
              transactionType: 'Opening Stock Added',
              quantity: Number(openingStock),
              date: new Date()
            });
          }
        }
      } catch (e) {
        results.errors.push({ name: row['Medicine Name'], error: e.message });
      }
    }

    res.json(results);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// --- Opening Stock ---
export const addOpeningStock = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const { medicineId, batches } = req.body;

    if (!medicineId || !mongoose.Types.ObjectId.isValid(medicineId)) {
      return res.status(400).json({ message: 'Valid Medicine ID is required' });
    }
    if (!Array.isArray(batches) || batches.length === 0) {
      return res.status(400).json({ message: 'At least one batch is required' });
    }

    const medicineExists = await Medicine.exists({
      _id: medicineId,
      $or: [{ organizationId }, { isGlobal: true }],
    });
    if (!medicineExists) {
      return res.status(404).json({ message: 'Medicine not found for this clinic' });
    }

    for (const b of batches) {
      if (!b.batchNo) continue;
      const batchNoTrimmed = String(b.batchNo).trim();
      const expiry = b.expiryDate ? new Date(b.expiryDate) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      if (Number.isNaN(expiry.getTime())) {
        return res.status(400).json({ message: `Invalid expiry date for batch ${batchNoTrimmed}` });
      }
      const isExpired = expiry <= new Date();

      let batch = null;
      if (b._id && mongoose.Types.ObjectId.isValid(b._id)) {
        batch = await MedicineBatch.findOne({ _id: b._id, organizationId });
      }
      if (!batch) {
        batch = await MedicineBatch.findOne({
          organizationId,
          medicineId,
          batchNo: batchNoTrimmed
        });
      }

      if (batch) {
        const prevStock = Number(batch.stockQuantity) || 0;
        const parsedTarget = b.stockQuantity !== undefined ? Number(b.stockQuantity) : prevStock;
        if (!Number.isFinite(parsedTarget) || parsedTarget < 0) {
          return res.status(400).json({ message: `Invalid negative or non-numeric stock for batch ${batchNoTrimmed}` });
        }
        const targetStock = parsedTarget;

        batch.batchNo = batchNoTrimmed;
        batch.expiryDate = expiry;
        if (b.mrp !== undefined) {
          const mrpVal = Number(b.mrp);
          if (!Number.isFinite(mrpVal) || mrpVal < 0) return res.status(400).json({ message: 'Invalid MRP' });
          batch.mrp = mrpVal;
        }
        if (b.purchasePrice !== undefined) {
          const pVal = Number(b.purchasePrice);
          if (!Number.isFinite(pVal) || pVal < 0) return res.status(400).json({ message: 'Invalid purchase price' });
          batch.purchasePrice = pVal;
        }
        if (b.sellingPrice !== undefined) {
          const sVal = Number(b.sellingPrice);
          if (!Number.isFinite(sVal) || sVal < 0) return res.status(400).json({ message: 'Invalid selling price' });
          batch.sellingPrice = sVal;
        }
        batch.stockQuantity = Math.max(0, targetStock);
        batch.initialStock = Math.max(batch.initialStock || 0, targetStock);
        batch.status = isExpired ? 'Expired' : 'Active';
        await batch.save();

        const diff = targetStock - prevStock;
        if (diff !== 0) {
          await StockTransaction.create({
            organizationId,
            medicineId,
            batchId: batch._id,
            transactionType: diff > 0 ? 'Stock Adjustment (Increase)' : 'Stock Adjustment (Decrease)',
            quantity: diff,
            date: new Date()
          });
        }
      } else {
        const newStock = Number(b.stockQuantity) || 0;
        const mrpVal = Number(b.mrp) || 0;
        const purchaseVal = Number(b.purchasePrice) || 0;
        const sellingVal = Number(b.sellingPrice) || 0;
        if (!Number.isFinite(newStock) || newStock < 0 || mrpVal < 0 || purchaseVal < 0 || sellingVal < 0) {
          return res.status(400).json({ message: `Negative stock or pricing is not allowed for batch ${batchNoTrimmed}` });
        }
        const newBatch = new MedicineBatch({
          organizationId,
          medicineId,
          batchNo: batchNoTrimmed,
          expiryDate: expiry,
          mrp: mrpVal,
          purchasePrice: purchaseVal,
          sellingPrice: sellingVal,
          stockQuantity: Math.max(0, newStock),
          initialStock: Math.max(0, newStock),
          status: isExpired ? 'Expired' : 'Active'
        });
        await newBatch.save();

        await StockTransaction.create({
          organizationId,
          medicineId,
          batchId: newBatch._id,
          transactionType: 'Opening Stock Added',
          quantity: newStock,
          date: new Date()
        });
      }
    }

    res.json({ message: 'Stock and expiry updated successfully' });
  } catch (error) {
    console.error('Error adding/updating opening stock:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getMedicineBatches = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId;
    const batches = await MedicineBatch.find({ organizationId, medicineId: id })
      .sort({ expiryDate: 1 })
      .lean();
    res.json(batches);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateMedicineBatch = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId;
    const { batchNo, expiryDate, mrp, purchasePrice, sellingPrice, stockQuantity, status } = req.body;

    const batch = await MedicineBatch.findOne({ _id: id, organizationId });
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found' });
    }

    if (batchNo) batch.batchNo = String(batchNo).trim();
    if (expiryDate) {
      const parsedExpiry = new Date(expiryDate);
      if (Number.isNaN(parsedExpiry.getTime())) {
        return res.status(400).json({ message: 'Invalid expiry date' });
      }
      batch.expiryDate = parsedExpiry;
      batch.status = batch.expiryDate > new Date() ? 'Active' : 'Expired';
    }
    if (mrp !== undefined) {
      const v = Number(mrp);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ message: 'MRP must be non-negative' });
      batch.mrp = v;
    }
    if (purchasePrice !== undefined) {
      const v = Number(purchasePrice);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ message: 'Purchase price must be non-negative' });
      batch.purchasePrice = v;
    }
    if (sellingPrice !== undefined) {
      const v = Number(sellingPrice);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ message: 'Selling price must be non-negative' });
      batch.sellingPrice = v;
    }
    if (stockQuantity !== undefined) {
      const targetQty = Number(stockQuantity);
      if (!Number.isFinite(targetQty) || targetQty < 0) {
        return res.status(400).json({ message: 'Stock quantity must be non-negative' });
      }
      const prev = batch.stockQuantity;
      batch.stockQuantity = targetQty;
      const diff = batch.stockQuantity - prev;
      if (diff !== 0) {
        await StockTransaction.create({
          organizationId,
          medicineId: batch.medicineId,
          batchId: batch._id,
          transactionType: diff > 0 ? 'Stock Adjustment (Increase)' : 'Stock Adjustment (Decrease)',
          quantity: diff,
          date: new Date()
        });
      }
    }
    if (status && ['Active', 'Inactive', 'Expired'].includes(status)) batch.status = status;

    await batch.save();
    res.json({ message: 'Batch updated successfully', batch });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// --- Purchase ---
export const createPurchase = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const {
      supplierId,
      supplierName,
      purchaseInvoiceNo,
      purchaseDate,
      taxAmount = 0,
      discountAmount = 0,
      paymentStatus = 'Unpaid',
      notes,
      items,
    } = req.body;

    if (!supplierId || !mongoose.Types.ObjectId.isValid(supplierId)) {
      return res.status(400).json({ message: 'Valid supplierId is required' });
    }
    if (!purchaseInvoiceNo || !String(purchaseInvoiceNo).trim()) {
      return res.status(400).json({ message: 'Purchase invoice number is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one purchase item is required' });
    }

    const supplierDoc = await Supplier.findOne({ _id: supplierId, organizationId }).lean();
    if (!supplierDoc) {
      return res.status(404).json({ message: 'Supplier not found for this clinic' });
    }

    let computedTotal = 0;
    const validatedItems = [];
    for (const item of items) {
      if (!item.medicineId || !mongoose.Types.ObjectId.isValid(item.medicineId)) {
        return res.status(400).json({ message: 'Each purchase item must have a valid medicineId' });
      }
      const batchNo = String(item.batchNo || '').trim();
      if (!batchNo) {
        return res.status(400).json({ message: 'Each purchase item must specify a batchNo' });
      }
      const qty = Number(item.quantity);
      const freeQty = Number(item.freeQuantity || 0);
      const mrp = Number(item.mrp || 0);
      const purchasePrice = Number(item.purchasePrice || 0);
      const sellingPrice = Number(item.sellingPrice || 0);
      const expiryDate = item.expiryDate ? new Date(item.expiryDate) : null;
      if (
        !Number.isFinite(qty) || qty <= 0 ||
        !Number.isFinite(freeQty) || freeQty < 0 ||
        !Number.isFinite(mrp) || mrp < 0 ||
        !Number.isFinite(purchasePrice) || purchasePrice < 0 ||
        !Number.isFinite(sellingPrice) || sellingPrice < 0 ||
        !expiryDate || Number.isNaN(expiryDate.getTime())
      ) {
        return res.status(400).json({ message: `Invalid quantity, pricing, or expiry date on batch ${batchNo}` });
      }
      const medExists = await Medicine.exists({
        _id: item.medicineId,
        $or: [{ organizationId }, { isGlobal: true }],
      });
      if (!medExists) {
        return res.status(404).json({ message: `Medicine ${item.medicineId} not found for this clinic` });
      }
      const lineTotal = qty * purchasePrice;
      computedTotal += lineTotal;
      validatedItems.push({
        medicineId: item.medicineId,
        batchNo,
        expiryDate,
        quantity: qty,
        freeQuantity: freeQty,
        mrp,
        purchasePrice,
        sellingPrice,
        gstPercentage: Math.max(0, Number(item.gstPercentage || 0)),
        discountPercentage: Math.max(0, Number(item.discountPercentage || 0)),
        totalAmount: Number.isFinite(Number(item.totalAmount)) && Number(item.totalAmount) >= 0 ? Number(item.totalAmount) : lineTotal,
      });
    }

    const safeTax = Math.max(0, Number(taxAmount) || 0);
    const safeDisc = Math.max(0, Number(discountAmount) || 0);
    const safeNet = Math.max(0, computedTotal - safeDisc + safeTax);
    const allowedPaymentStatuses = ['Paid', 'Unpaid', 'Partial'];

    const purchase = new Purchase({
      organizationId,
      supplierId,
      supplierName: supplierName || supplierDoc.name || '',
      purchaseInvoiceNo: String(purchaseInvoiceNo).trim(),
      purchaseDate: purchaseDate ? new Date(purchaseDate) : new Date(),
      totalAmount: computedTotal,
      taxAmount: safeTax,
      discountAmount: safeDisc,
      netAmount: safeNet,
      paymentStatus: allowedPaymentStatuses.includes(paymentStatus) ? paymentStatus : 'Unpaid',
      notes: notes || '',
    });
    await purchase.save();

    for (const item of validatedItems) {
      const pItem = new PurchaseItem({
        organizationId,
        purchaseId: purchase._id,
        medicineId: item.medicineId,
        batchNo: item.batchNo,
        expiryDate: item.expiryDate,
        quantity: item.quantity,
        freeQuantity: item.freeQuantity,
        mrp: item.mrp,
        purchasePrice: item.purchasePrice,
        sellingPrice: item.sellingPrice,
        gstPercentage: item.gstPercentage,
        discountPercentage: item.discountPercentage,
        totalAmount: item.totalAmount,
      });
      await pItem.save();

      const addedQty = item.quantity + item.freeQuantity;
      const isNotExpired = item.expiryDate > new Date();

      const batch = await MedicineBatch.findOneAndUpdate(
        { organizationId, medicineId: item.medicineId, batchNo: item.batchNo },
        {
          $inc: { stockQuantity: addedQty },
          $set: {
            expiryDate: item.expiryDate,
            mrp: item.mrp,
            purchasePrice: item.purchasePrice,
            sellingPrice: item.sellingPrice,
            supplierId,
            ...(isNotExpired ? { status: 'Active' } : {}),
          },
          $setOnInsert: {
            organizationId,
            medicineId: item.medicineId,
            batchNo: item.batchNo,
            initialStock: addedQty,
          },
        },
        { new: true, upsert: true }
      );

      await StockTransaction.create({
        organizationId,
        medicineId: item.medicineId,
        batchId: batch._id,
        transactionType: 'Purchase Stock Added',
        quantity: addedQty,
        referenceId: purchase._id,
        referenceType: 'Purchase',
        date: new Date()
      });
    }

    res.status(201).json(purchase);
  } catch (error) {
    res.status(error.code === 11000 ? 409 : 500).json({ message: error.message });
  }
};

// --- Billing (Internal) ---
export const createPharmacyBill = async (req, res) => {
  const organizationId = req.tenantId;
  const deductions = [];
  const createdBillItemIds = [];
  const createdTxIds = [];
  try {
    const {
      items,
      patientId,
      patientName,
      patientPhone,
      patientAddress,
      age,
      gender,
      doctorId,
      doctorName,
      paymentMethod,
      paidAmount,
      transactionId,
      notes,
      invoiceNumber,
      receiptNumber,
      date,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one medicine item is required' });
    }

    // 1. Validate every requested item upfront before mutating any inventory
    const preparedItems = [];
    for (const rawItem of items) {
      if (!rawItem?.medicineId || !mongoose.Types.ObjectId.isValid(rawItem.medicineId)) {
        return res.status(400).json({ message: 'Each bill item requires a valid medicineId' });
      }
      const reqQty = Number(rawItem.quantity ?? rawItem.qty ?? 0);
      if (!Number.isFinite(reqQty) || reqQty <= 0) {
        return res.status(400).json({ message: `Invalid quantity for ${rawItem.medicineName || rawItem.name || 'Medicine'}` });
      }
      const medicineDoc = await Medicine.findOne({
        _id: rawItem.medicineId,
        $or: [{ organizationId }, { isGlobal: true }],
      }).lean();
      if (!medicineDoc) {
        return res.status(404).json({ message: `Medicine not found for ID ${rawItem.medicineId}` });
      }
      const discPct = Number(rawItem.discountPercentage ?? 0);
      const gstOverride = Number(rawItem.gstPercentage);
      const safeDiscPct = Number.isFinite(discPct) ? Math.min(100, Math.max(0, discPct)) : 0;
      const safeGstPct = medicineDoc.gstPercentage !== undefined && medicineDoc.gstPercentage !== null
        ? Math.min(100, Math.max(0, Number(medicineDoc.gstPercentage) || 0))
        : (Number.isFinite(gstOverride) ? Math.min(100, Math.max(0, gstOverride)) : 0);

      preparedItems.push({
        medicineId: rawItem.medicineId,
        medicineName: medicineDoc.name || rawItem.medicineName || rawItem.name || 'Medicine',
        requestedQty: reqQty,
        discountPercentage: safeDiscPct,
        gstPercentage: safeGstPct,
        fallbackPrice: Number(rawItem.sellingPrice) > 0 ? Number(rawItem.sellingPrice) : 0,
      });
    }

    // 2. Generate billId and atomically deduct FEFO unexpired stock with compensating rollback on failure
    const counter = await Counter.findOneAndUpdate(
      { name: `billId_${organizationId}` },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const billId = `BIL${String(counter.value).padStart(6, '0')}`;

    const bill = new Billing({
      billId,
      invoiceNumber: invoiceNumber || billId,
      receiptNumber: receiptNumber || `RCPT-${String(counter.value).padStart(6, '0')}`,
      date: date ? new Date(date) : new Date(),
      organizationId: new mongoose.Types.ObjectId(organizationId),
      billType: 'Pharmacy',
      patientId: patientId || 'WALKIN',
      patientName: patientName || 'Walk-in Patient',
      patientPhone: patientPhone || '',
      patientAddress: patientAddress || '',
      age: age ? String(age) : '',
      gender: gender || '',
      doctorId: doctorId || '',
      doctorName: doctorName || '',
      transactionId: transactionId || null,
      notes: notes || '',
      items: [],
    });

    const serverCalcInputItems = [];

    for (const item of preparedItems) {
      const batchDeductions = await deductFefoMedicineBatches({
        organizationId,
        medicineId: item.medicineId,
        quantity: item.requestedQty,
        medicineName: item.medicineName,
      });

      for (const { batch: updatedBatch, quantity: takeFromBatch } of batchDeductions) {
        deductions.push({ batchId: updatedBatch._id, quantity: takeFromBatch });

        // Trust server-stored batch selling price / MRP over client-submitted rates
        const trustedRate = Number(updatedBatch.sellingPrice) > 0
          ? Number(updatedBatch.sellingPrice)
          : (Number(updatedBatch.mrp) > 0 ? Number(updatedBatch.mrp) : item.fallbackPrice);

        const itemGross = trustedRate * takeFromBatch;
        const itemDisc = itemGross * (item.discountPercentage / 100);
        const itemTaxable = Math.max(0, itemGross - itemDisc);
        const itemTax = itemTaxable * (item.gstPercentage / 100);
        const itemNet = itemTaxable + itemTax;

        serverCalcInputItems.push({
          sellingPrice: trustedRate,
          quantity: takeFromBatch,
          discountPercentage: item.discountPercentage,
          gstPercentage: item.gstPercentage,
        });

        bill.items.push({
          description: item.medicineName,
          medicineName: item.medicineName,
          qty: Number(takeFromBatch),
          quantity: Number(takeFromBatch),
          unitPrice: trustedRate,
          sellingPrice: trustedRate,
          subtotal: Number(itemNet.toFixed(2)),
          totalAmount: Number(itemNet.toFixed(2)),
          tax: item.gstPercentage,
          batchNo: String(updatedBatch.batchNo || 'N/A'),
          expiryDate: updatedBatch.expiryDate ? new Date(updatedBatch.expiryDate).toLocaleDateString('en-GB') : 'N/A',
          mrp: Number(updatedBatch.mrp) || 0,
          discountPercentage: item.discountPercentage,
          gstPercentage: item.gstPercentage,
        });

        const pItem = new PharmacyBillItem({
          medicineId: item.medicineId,
          medicineName: item.medicineName,
          organizationId,
          billId: bill._id,
          batchId: updatedBatch._id,
          batchNo: updatedBatch.batchNo,
          expiryDate: updatedBatch.expiryDate,
          quantity: takeFromBatch,
          sellingPrice: trustedRate,
          mrp: Number(updatedBatch.mrp) || 0,
          discountPercentage: item.discountPercentage,
          gstPercentage: item.gstPercentage,
          totalAmount: Number(itemNet.toFixed(2)),
        });
        await pItem.save();
        createdBillItemIds.push(pItem._id);

        const tx = await StockTransaction.create({
          organizationId,
          medicineId: item.medicineId,
          batchId: updatedBatch._id,
          transactionType: 'Sale Stock Reduced',
          quantity: -takeFromBatch,
          referenceId: bill._id,
          referenceType: 'Bill',
          date: new Date(),
        });
        createdTxIds.push(tx._id);
      }
    }

    const totals = calculatePharmacyInvoice(serverCalcInputItems, {
      method: paymentMethod || 'Cash',
      isManualPaid: paidAmount !== undefined && paidAmount !== null && paidAmount !== '',
      manualPaidAmount: Number(paidAmount || 0),
    });

    bill.grossAmount = totals.grossAmount;
    bill.discountAmount = totals.discountAmount;
    bill.taxableAmount = totals.taxableAmount;
    bill.taxAmount = totals.taxAmount;
    bill.grandTotal = totals.grandTotal;
    bill.totalAmount = totals.grossAmount;
    bill.netAmount = totals.grandTotal;
    bill.amount = totals.grandTotal;
    bill.paidAmount = totals.paidAmount;
    bill.dueAmount = totals.dueAmount;
    bill.paymentMethod = totals.paymentMode;
    bill.status = totals.dueAmount > 0 ? (totals.paidAmount > 0 ? 'Partial' : 'Pending') : 'Paid';

    await bill.save();
    res.status(201).json(bill);
  } catch (error) {
    await rollbackMedicineBatchDeductions(deductions, organizationId);
    if (createdBillItemIds.length > 0) {
      await PharmacyBillItem.deleteMany({ _id: { $in: createdBillItemIds }, organizationId }).catch(() => {});
    }
    if (createdTxIds.length > 0) {
      await StockTransaction.deleteMany({ _id: { $in: createdTxIds }, organizationId }).catch(() => {});
    }
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

// --- Suppliers ---
export const getSuppliers = async (req, res) => {
  try {
    const suppliers = await Supplier.find({ organizationId: req.tenantId });
    res.json(suppliers);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const addSupplier = async (req, res) => {
  try {
    const safeData = pickAllowedFields(req.body, ALLOWED_SUPPLIER_FIELDS);
    const supplier = new Supplier({ ...safeData, organizationId: req.tenantId });
    await supplier.save();
    res.status(201).json(supplier);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// --- Reports ---
export const getPharmacyReports = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const orgId = new mongoose.Types.ObjectId(organizationId);
    const { type, startDate, endDate } = req.query;
    
    console.log(`BACKEND DEBUG: Generating ${type} | Start: ${startDate} | End: ${endDate} | Org: ${organizationId}`);

    const start = new Date(startDate || new Date(0));
    const end = new Date(endDate || new Date());
    end.setHours(23, 59, 59, 999);

    let data = [];
    const normalizedType = type?.toLowerCase().trim();

    if (normalizedType === 'stock report' || normalizedType === 'stock') {
      data = await MedicineBatch.find({ organizationId: organizationId })
        .populate('medicineId', 'name genericName manufacturer')
        .sort({ createdAt: -1 });
    } else if (normalizedType === 'sales report' || normalizedType === 'sales' || normalizedType === 'sales report') {
      const salesQuery = { 
        organizationId: organizationId, 
        billType: 'Pharmacy', 
        date: { $gte: start, $lte: end } 
      };
      if (req.query.paymentMethod) salesQuery.paymentMethod = req.query.paymentMethod;
      if (req.query.status) salesQuery.status = req.query.status;

      data = await Billing.find(salesQuery).populate('patientId', 'name phone').sort({ date: -1 });
    } else if (normalizedType === 'purchase report' || normalizedType === 'purchase') {
      data = await Purchase.aggregate([
        { $match: { 
          organizationId: orgId, 
          purchaseDate: { $gte: start, $lte: end } 
        }},
        { $lookup: {
          from: 'suppliers',
          localField: 'supplierId',
          foreignField: '_id',
          as: 'supplierId'
        }},
        { $unwind: { path: '$supplierId', preserveNullAndEmptyArrays: true } },
        { $lookup: {
          from: 'purchaseitems',
          localField: '_id',
          foreignField: 'purchaseId',
          as: 'items'
        }},
        { $sort: { purchaseDate: -1 } }
      ]);
    } else if (normalizedType === 'expiry report' || normalizedType === 'expiry') {
      data = await MedicineBatch.find({ 
        organizationId: organizationId, 
        expiryDate: { $lte: end } 
      }).populate('medicineId', 'name manufacturer').sort({ expiryDate: 1 });
    } else if (type === 'Low Stock Report') {
      const medicines = await Medicine.find({ organizationId: organizationId }).lean();
      const medIds = medicines.map(m => m._id);
      const batches = await MedicineBatch.find({ organizationId: organizationId, medicineId: { $in: medIds }, status: 'Active' }).lean();
      
      data = medicines.map(med => {
        const totalStock = batches.filter(b => b.medicineId.toString() === med._id.toString())
                                  .reduce((acc, b) => acc + b.stockQuantity, 0);
        return { ...med, totalStock };
      }).filter(med => med.totalStock <= (med.minimumStockAlert || 10));
    } else if (type === 'GST Report') {
      data = await PharmacyBillItem.find({
        organizationId: organizationId,
        createdAt: { $gte: start, $lte: end }
      }).populate({
        path: 'billId',
        populate: { path: 'patientId', select: 'name' }
      }).populate('medicineId', 'name');
    } else if (type === 'Profit Report') {
      data = await StockTransaction.aggregate([
        { $match: { 
          organizationId: new mongoose.Types.ObjectId(organizationId), 
          transactionType: 'Sale Stock Reduced',
          date: { $gte: start, $lte: end }
        }},
        { $lookup: {
          from: 'medicinebatches',
          localField: 'batchId',
          foreignField: '_id',
          as: 'batch'
        }},
        { $unwind: '$batch' },
        { $lookup: {
          from: 'medicines',
          localField: 'medicineId',
          foreignField: '_id',
          as: 'medicine'
        }},
        { $unwind: '$medicine' },
        { $project: {
          medicineName: '$medicine.name',
          quantity: { $abs: '$quantity' },
          purchasePrice: '$batch.purchasePrice',
          sellingPrice: '$batch.sellingPrice',
          profit: { $multiply: [{ $abs: '$quantity' }, { $subtract: ['$batch.sellingPrice', '$batch.purchasePrice'] }] }
        }},
        { $group: {
          _id: '$medicineName',
          totalQuantity: { $sum: '$quantity' },
          totalProfit: { $sum: '$profit' },
          avgMargin: { $avg: { $subtract: ['$sellingPrice', '$purchasePrice'] } }
        }}
      ]);
    }

    res.json(data);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateSupplier = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    const safeUpdate = pickAllowedFields(req.body, ALLOWED_SUPPLIER_FIELDS);
    const updatedSupplier = await Supplier.findOneAndUpdate(
      { _id: id, organizationId },
      { $set: safeUpdate },
      { new: true, runValidators: true }
    );
    if (!updatedSupplier) return res.status(404).json({ message: 'Supplier not found' });
    res.json(updatedSupplier);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteSupplier = async (req, res) => {
  try {
    const { id } = req.params;
    const organizationId = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    
    // Check if supplier has any purchases before deleting
    const hasPurchases = await Purchase.findOne({ organizationId, supplierId: id });
    if (hasPurchases) {
      return res.status(400).json({ message: 'Cannot delete supplier with existing purchase records' });
    }

    const deletedSupplier = await Supplier.findOneAndDelete({ _id: id, organizationId });
    if (!deletedSupplier) return res.status(404).json({ message: 'Supplier not found' });
    await moveToTrash({
      req,
      organizationId: deletedSupplier.organizationId || organizationId,
      category: 'Pharmacy',
      itemType: 'Supplier',
      title: deletedSupplier.name || 'Supplier',
      subtitle: [deletedSupplier.contactPerson, deletedSupplier.phone].filter(Boolean).join(' • '),
      location: 'Pharmacy Suppliers',
      modelName: 'Supplier',
      doc: deletedSupplier,
    });
    res.json({ message: 'Supplier deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
