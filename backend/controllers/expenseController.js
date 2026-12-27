import DentalEquipmentExpense from '../models/DentalEquipmentExpense.js';
import DentalConsumerProductExpense from '../models/DentalConsumerProductExpense.js';
import DentalLabExpense from '../models/DentalLabExpense.js';
import ExpenseRecord from '../models/ExpenseRecord.js';
import Organization from '../models/Organization.js';
import OtherExpense from '../models/OtherExpense.js';
import Billing from '../models/Billing.js';
import { generateExpenseReportPDF } from '../services/pdfService.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import mongoose from 'mongoose';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import { escapeRegex } from '../utils/securityHelpers.js';

const pickPositiveIntOrNum = (val, fallback, min = 0) => {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min) return null;
  return n;
};

const pickAllowedFields = (body, keys) => {
  const out = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined) {
      out[key] = body[key];
    }
  }
  return out;
};

// Helper to resolve start/end Date bounds for expense and revenue filters
const getDateRangeBounds = (filterType, startDate, endDate, month, year) => {
  if (!filterType || filterType === 'all') return null;

  const now = new Date();
  let start;
  let end;

  switch (filterType) {
    case 'today':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      break;
    case 'yesterday': {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      start = new Date(yest.getFullYear(), yest.getMonth(), yest.getDate(), 0, 0, 0, 0);
      end = new Date(yest.getFullYear(), yest.getMonth(), yest.getDate(), 23, 59, 59, 999);
      break;
    }
    case 'week': {
      const day = now.getDay();
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - day), 23, 59, 59, 999);
      break;
    }
    case 'month':
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      break;
    case 'lastMonth':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      break;
    case 'specificMonth': {
      const m = month ? parseInt(month, 10) : (now.getMonth() + 1);
      const y = year ? parseInt(year, 10) : now.getFullYear();
      start = new Date(y, m - 1, 1, 0, 0, 0, 0);
      end = new Date(y, m, 0, 23, 59, 59, 999);
      break;
    }
    case 'year': {
      const y = year ? parseInt(year, 10) : now.getFullYear();
      start = new Date(y, 0, 1, 0, 0, 0, 0);
      end = new Date(y, 11, 31, 23, 59, 59, 999);
      break;
    }
    case 'lastYear': {
      const y = year ? parseInt(year, 10) : (now.getFullYear() - 1);
      start = new Date(y, 0, 1, 0, 0, 0, 0);
      end = new Date(y, 11, 31, 23, 59, 59, 999);
      break;
    }
    case 'specificYear': {
      const y = year ? parseInt(year, 10) : now.getFullYear();
      start = new Date(y, 0, 1, 0, 0, 0, 0);
      end = new Date(y, 11, 31, 23, 59, 59, 999);
      break;
    }
    case 'custom':
      if (startDate && endDate) {
        start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
      }
      break;
  }

  if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime())) {
    return null;
  }
  return { start, end };
};

// Helper to construct date filters
const getDateFilter = (filterType, startDate, endDate, dateField, month, year) => {
  const bounds = getDateRangeBounds(filterType, startDate, endDate, month, year);
  if (!bounds) return {};

  const { start, end } = bounds;
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const dateConditions = [
    { [dateField]: { $gte: start, $lte: end } },
    { [dateField]: { $gte: startIso, $lte: endIso } }
  ];

  if (dateField !== 'createdAt') {
    dateConditions.push(
      { [dateField]: { $exists: false }, createdAt: { $gte: start, $lte: end } },
      { [dateField]: null, createdAt: { $gte: start, $lte: end } }
    );
  }

  return { $or: dateConditions };
};

// Helper to aggregate collected clinic revenue across both installment-based and direct bills.
// Only collected (paid) amounts are counted; pending/unpaid portions and Cancelled/Dead bills are excluded.
const aggregateCollectedRevenue = async ({ orgId, dateBounds, interval = null }) => {
  const dateRangeMatch = dateBounds
    ? { effectivePayDate: { $gte: dateBounds.start, $lte: dateBounds.end } }
    : {};

  const groupIdExpr = interval === null
    ? null
    : (interval === 'day'
      ? {
          year: { $year: '$effectivePayDate' },
          month: { $month: '$effectivePayDate' },
          day: { $dayOfMonth: '$effectivePayDate' }
        }
      : {
          year: { $year: '$effectivePayDate' },
          month: { $month: '$effectivePayDate' }
        });

  const safeBillDateExpr = {
    $ifNull: [
      { $cond: [{ $eq: ['$date', ''] }, null, '$date'] },
      '$createdAt'
    ]
  };

  const safeInstallmentDateExpr = {
    $toDate: {
      $ifNull: [
        { $cond: [{ $eq: ['$installments.date', ''] }, null, '$installments.date'] },
        safeBillDateExpr
      ]
    }
  };

  const nonInstPaidAmountExpr = {
    $cond: [
      { $eq: ['$status', 'Paid'] },
      { $cond: [{ $gt: ['$paidAmount', 0] }, '$paidAmount', { $ifNull: ['$amount', 0] }] },
      { $max: [0, { $ifNull: ['$paidAmount', 0] }] }
    ]
  };

  const [instRevenue, nonInstRevenue] = await Promise.all([
    Billing.aggregate([
      {
        $match: {
          organizationId: orgId,
          status: { $nin: ['Cancelled', 'Dead'] },
          'installments.0': { $exists: true }
        }
      },
      { $unwind: '$installments' },
      {
        $addFields: {
          effectivePayDate: safeInstallmentDateExpr
        }
      },
      {
        $match: {
          'installments.amount': { $gt: 0 },
          ...dateRangeMatch
        }
      },
      {
        $group: {
          _id: groupIdExpr,
          total: { $sum: '$installments.amount' }
        }
      }
    ]),
    Billing.aggregate([
      {
        $match: {
          organizationId: orgId,
          status: { $nin: ['Cancelled', 'Dead'] },
          'installments.0': { $exists: false }
        }
      },
      {
        $addFields: {
          effectivePayDate: { $toDate: safeBillDateExpr },
          effectivePaidAmount: nonInstPaidAmountExpr
        }
      },
      {
        $match: {
          effectivePaidAmount: { $gt: 0 },
          ...dateRangeMatch
        }
      },
      {
        $group: {
          _id: groupIdExpr,
          total: { $sum: '$effectivePaidAmount' }
        }
      }
    ])
  ]);

  return [...instRevenue, ...nonInstRevenue];
};

// ==========================================
// 1. DENTAL EQUIPMENT EXPENSES
// ==========================================

export const createEquipmentExpense = async (req, res) => {
  try {
    const {
      equipmentName,
      brand,
      modelNumber,
      vendor,
      purchaseDate,
      invoiceNumber,
      warrantyExpiryDate,
      quantity,
      unitPrice,
      gstAmount,
      paymentMethod,
      paymentStatus,
      notes,
      invoiceUrl,
      invoicePublicId
    } = req.body;

    const qtyNum = pickPositiveIntOrNum(quantity, null, 0.0001);
    const priceNum = pickPositiveIntOrNum(unitPrice, null, 0);
    const gstNum = pickPositiveIntOrNum(gstAmount, 0, 0);
    if (!equipmentName || !purchaseDate || qtyNum === null || priceNum === null || gstNum === null) {
      return res.status(400).json({ message: 'Valid equipmentName, purchaseDate, positive quantity, and non-negative pricing are required.' });
    }

    const calculatedTotal = (qtyNum * priceNum) + gstNum;

    const expense = new DentalEquipmentExpense({
      organizationId: req.tenantId,
      equipmentName,
      brand,
      modelNumber,
      vendor,
      purchaseDate,
      invoiceNumber,
      warrantyExpiryDate,
      quantity: qtyNum,
      unitPrice: priceNum,
      gstAmount: gstNum,
      totalAmount: calculatedTotal,
      paymentMethod,
      paymentStatus,
      notes,
      invoiceUrl,
      invoicePublicId,
      createdBy: req.user.id
    });

    await expense.save();
    res.status(201).json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getEquipmentExpenses = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year, page = 1, limit = 10 } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      query.equipmentName = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    Object.assign(query, dateFilter);

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 10));
    const expenses = await DentalEquipmentExpense.find(query)
      .sort({ purchaseDate: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit);

    const total = await DentalEquipmentExpense.countDocuments(query);

    res.json({
      expenses,
      totalPages: Math.ceil(total / safeLimit),
      currentPage: safePage,
      total
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateEquipmentExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await DentalEquipmentExpense.findOne({ _id: id, organizationId: req.tenantId });
    if (!existing) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const allowed = pickAllowedFields(req.body, [
      'equipmentName', 'brand', 'modelNumber', 'vendor', 'purchaseDate',
      'invoiceNumber', 'warrantyExpiryDate', 'quantity', 'unitPrice',
      'gstAmount', 'paymentMethod', 'paymentStatus', 'notes', 'invoiceUrl', 'invoicePublicId'
    ]);

    const nextQty = pickPositiveIntOrNum(allowed.quantity, existing.quantity, 0.0001);
    const nextPrice = pickPositiveIntOrNum(allowed.unitPrice, existing.unitPrice, 0);
    const nextGst = pickPositiveIntOrNum(allowed.gstAmount, existing.gstAmount || 0, 0);
    if (nextQty === null || nextPrice === null || nextGst === null) {
      return res.status(400).json({ message: 'Quantity must be positive and unitPrice/gstAmount must be non-negative.' });
    }

    allowed.quantity = nextQty;
    allowed.unitPrice = nextPrice;
    allowed.gstAmount = nextGst;
    allowed.totalAmount = (nextQty * nextPrice) + nextGst;

    const expense = await DentalEquipmentExpense.findOneAndUpdate(
      { _id: id, organizationId: req.tenantId },
      { $set: allowed },
      { new: true }
    );

    res.json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteEquipmentExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await DentalEquipmentExpense.findOneAndDelete({ _id: id, organizationId: req.tenantId });

    if (!expense) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    await moveToTrash({
      req,
      organizationId: expense.organizationId || req.tenantId,
      category: 'Expenses',
      itemType: 'Equipment Expense',
      title: expense.equipmentName || 'Equipment Expense',
      subtitle: [expense.totalAmount ? `₹${expense.totalAmount}` : '', formatShortDate(expense.purchaseDate || expense.createdAt)].filter(Boolean).join(' • '),
      location: 'Expenses',
      modelName: 'DentalEquipmentExpense',
      doc: expense,
    });

    res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const sendExpensePdfResponse = async (res, { expenses, title, filenamePrefix, org, filterOptions }) => {
  const pdfRaw = await generateExpenseReportPDF(expenses, title, org, filterOptions);
  const pdfBuffer = Buffer.isBuffer(pdfRaw) ? pdfRaw : Buffer.from(pdfRaw);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=${filenamePrefix}_${Date.now()}.pdf`);
  res.setHeader('Content-Length', pdfBuffer.length);
  return res.send(pdfBuffer);
};

export const exportEquipmentExpensesPDF = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      query.equipmentName = { $regex: search, $options: 'i' };
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    Object.assign(query, dateFilter);

    const expenses = await DentalEquipmentExpense.find(query).sort({ purchaseDate: -1 }).lean();
    const org = await Organization.findById(req.tenantId).lean();

    await sendExpensePdfResponse(res, {
      expenses,
      title: 'Dental Equipment Expenses',
      filenamePrefix: 'Dental_Equipment_Expenses',
      org,
      filterOptions: { filterType, startDate, endDate, month, year, search }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ==========================================
// 2. DENTAL CONSUMABLE PRODUCTS
// ==========================================

export const createConsumerProductExpense = async (req, res) => {
  try {
    const {
      productName,
      category,
      brand,
      vendor,
      supplier,
      expiryDate,
      batchNumber,
      quantity,
      quantityPurchased,
      unit,
      unitPrice,
      gstAmount,
      purchaseDate,
      paymentMethod,
      paymentStatus,
      notes,
      invoiceUrl,
      invoicePublicId
    } = req.body;

    const rawQty = quantityPurchased !== undefined ? quantityPurchased : (quantity !== undefined ? quantity : 1);
    const actualQty = pickPositiveIntOrNum(rawQty, null, 0.0001);
    const priceNum = pickPositiveIntOrNum(unitPrice, null, 0);
    const gstNum = pickPositiveIntOrNum(gstAmount, 0, 0);
    const actualSupplier = supplier || vendor || '';

    if (!productName || !purchaseDate || actualQty === null || priceNum === null || gstNum === null) {
      return res.status(400).json({ message: 'Valid productName, purchaseDate, positive quantity, and non-negative pricing are required.' });
    }

    const calculatedTotal = (actualQty * priceNum) + gstNum;

    const expense = new DentalConsumerProductExpense({
      organizationId: req.tenantId,
      productName,
      category,
      brand,
      vendor: actualSupplier,
      supplier: actualSupplier,
      batchNumber,
      expiryDate,
      quantity: actualQty,
      quantityPurchased: actualQty,
      unit,
      unitPrice: priceNum,
      gstAmount: gstNum,
      totalAmount: calculatedTotal,
      purchaseDate,
      paymentMethod,
      paymentStatus,
      notes,
      invoiceUrl,
      invoicePublicId,
      createdBy: req.user.id
    });

    await expense.save();
    res.status(201).json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getConsumerProductExpenses = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year, page = 1, limit = 10 } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      query.productName = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    Object.assign(query, dateFilter);

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 10));
    const expenses = await DentalConsumerProductExpense.find(query)
      .sort({ purchaseDate: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit);

    const total = await DentalConsumerProductExpense.countDocuments(query);

    res.json({
      expenses,
      totalPages: Math.ceil(total / safeLimit),
      currentPage: safePage,
      total
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateConsumerProductExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await DentalConsumerProductExpense.findOne({ _id: id, organizationId: req.tenantId });
    if (!existing) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const allowed = pickAllowedFields(req.body, [
      'productName', 'category', 'brand', 'vendor', 'supplier', 'expiryDate',
      'batchNumber', 'quantity', 'quantityPurchased', 'unit', 'unitPrice',
      'gstAmount', 'purchaseDate', 'paymentMethod', 'paymentStatus', 'notes', 'invoiceUrl', 'invoicePublicId'
    ]);

    const rawQty = allowed.quantityPurchased !== undefined ? allowed.quantityPurchased : allowed.quantity;
    const nextQty = pickPositiveIntOrNum(rawQty, existing.quantity, 0.0001);
    const nextPrice = pickPositiveIntOrNum(allowed.unitPrice, existing.unitPrice, 0);
    const nextGst = pickPositiveIntOrNum(allowed.gstAmount, existing.gstAmount || 0, 0);
    if (nextQty === null || nextPrice === null || nextGst === null) {
      return res.status(400).json({ message: 'Quantity must be positive and unitPrice/gstAmount must be non-negative.' });
    }

    allowed.quantity = nextQty;
    allowed.quantityPurchased = nextQty;
    allowed.unitPrice = nextPrice;
    allowed.gstAmount = nextGst;
    if (allowed.supplier) {
      allowed.vendor = allowed.supplier;
    } else if (allowed.vendor) {
      allowed.supplier = allowed.vendor;
    }
    allowed.totalAmount = (nextQty * nextPrice) + nextGst;

    const expense = await DentalConsumerProductExpense.findOneAndUpdate(
      { _id: id, organizationId: req.tenantId },
      { $set: allowed },
      { new: true }
    );

    res.json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteConsumerProductExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await DentalConsumerProductExpense.findOneAndDelete({ _id: id, organizationId: req.tenantId });

    if (!expense) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    await moveToTrash({
      req,
      organizationId: expense.organizationId || req.tenantId,
      category: 'Expenses',
      itemType: 'Consumable Expense',
      title: expense.productName || 'Consumable Expense',
      subtitle: [expense.totalAmount ? `₹${expense.totalAmount}` : '', formatShortDate(expense.purchaseDate || expense.createdAt)].filter(Boolean).join(' • '),
      location: 'Expenses',
      modelName: 'DentalConsumerProductExpense',
      doc: expense,
    });

    res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const exportConsumerProductExpensesPDF = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      query.productName = { $regex: search, $options: 'i' };
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    Object.assign(query, dateFilter);

    const expenses = await DentalConsumerProductExpense.find(query).sort({ purchaseDate: -1 }).lean();
    const org = await Organization.findById(req.tenantId).lean();

    await sendExpensePdfResponse(res, {
      expenses,
      title: 'Dental Consumer Product Expenses',
      filenamePrefix: 'Dental_Consumer_Product_Expenses',
      org,
      filterOptions: { filterType, startDate, endDate, month, year, search }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ==========================================
// 3. DENTAL LAB EXPENSES
// ==========================================

export const createLabExpense = async (req, res) => {
  try {
    const {
      labName,
      labTechnician,
      patientName,
      patientId,
      doctorName,
      caseNumber,
      workType,
      treatmentType,
      workDescription,
      sentDate,
      expectedDeliveryDate,
      receivedDate,
      quantity,
      cost,
      labCharges,
      gstAmount,
      paymentMethod,
      paymentStatus,
      paymentDate,
      notes,
      invoiceUrl,
      invoicePublicId
    } = req.body;

    const rawCharges = labCharges !== undefined ? labCharges : (cost !== undefined ? cost : undefined);
    const actualCharges = pickPositiveIntOrNum(rawCharges, null, 0);
    const actualQty = pickPositiveIntOrNum(quantity, 1, 0.0001);
    const gstNum = pickPositiveIntOrNum(gstAmount, 0, 0);

    if (!labName || actualCharges === null || actualQty === null || gstNum === null) {
      return res.status(400).json({ message: 'Valid labName, positive quantity, and non-negative charges/GST are required.' });
    }

    const calculatedTotal = (actualQty * actualCharges) + gstNum;

    const expense = new DentalLabExpense({
      organizationId: req.tenantId,
      labName,
      labTechnician,
      patientName,
      patientId,
      doctorName,
      caseNumber,
      workType: workType || treatmentType || '',
      treatmentType,
      workDescription,
      sentDate,
      expectedDeliveryDate,
      receivedDate,
      quantity: actualQty,
      cost: actualCharges,
      labCharges: actualCharges,
      gstAmount: gstNum,
      totalAmount: calculatedTotal,
      paymentMethod,
      paymentStatus,
      paymentDate,
      notes,
      invoiceUrl,
      invoicePublicId,
      createdBy: req.user.id
    });

    await expense.save();
    res.status(201).json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getLabExpenses = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year, page = 1, limit = 10 } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      const safeSearch = escapeRegex(String(search).trim());
      query.$or = [
        { labName: { $regex: safeSearch, $options: 'i' } },
        { patientName: { $regex: safeSearch, $options: 'i' } }
      ];
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'sentDate', month, year);
    Object.assign(query, dateFilter);

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 10));
    const expenses = await DentalLabExpense.find(query)
      .sort({ sentDate: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit);

    const total = await DentalLabExpense.countDocuments(query);

    res.json({
      expenses,
      totalPages: Math.ceil(total / safeLimit),
      currentPage: safePage,
      total
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateLabExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await DentalLabExpense.findOne({ _id: id, organizationId: req.tenantId });
    if (!existing) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const allowed = pickAllowedFields(req.body, [
      'labName', 'labTechnician', 'patientName', 'patientId', 'doctorName',
      'caseNumber', 'workType', 'treatmentType', 'workDescription', 'sentDate',
      'expectedDeliveryDate', 'receivedDate', 'quantity', 'cost', 'labCharges',
      'gstAmount', 'paymentMethod', 'paymentStatus', 'paymentDate', 'notes',
      'invoiceUrl', 'invoicePublicId'
    ]);

    const rawCharges = allowed.labCharges !== undefined ? allowed.labCharges : allowed.cost;
    const nextCharges = pickPositiveIntOrNum(rawCharges, existing.labCharges ?? existing.cost ?? 0, 0);
    const nextQty = pickPositiveIntOrNum(allowed.quantity, existing.quantity || 1, 0.0001);
    const nextGst = pickPositiveIntOrNum(allowed.gstAmount, existing.gstAmount || 0, 0);
    if (nextCharges === null || nextQty === null || nextGst === null) {
      return res.status(400).json({ message: 'Quantity must be positive and charges/GST must be non-negative.' });
    }

    allowed.cost = nextCharges;
    allowed.labCharges = nextCharges;
    allowed.quantity = nextQty;
    allowed.gstAmount = nextGst;
    allowed.totalAmount = (nextQty * nextCharges) + nextGst;
    if (allowed.treatmentType && !allowed.workType) {
      allowed.workType = allowed.treatmentType;
    }

    const expense = await DentalLabExpense.findOneAndUpdate(
      { _id: id, organizationId: req.tenantId },
      { $set: allowed },
      { new: true }
    );

    res.json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteLabExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await DentalLabExpense.findOneAndDelete({ _id: id, organizationId: req.tenantId });

    if (!expense) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    await moveToTrash({
      req,
      organizationId: expense.organizationId || req.tenantId,
      category: 'Expenses',
      itemType: 'Lab Expense',
      title: expense.labName || expense.workType || 'Lab Expense',
      subtitle: [expense.totalAmount ? `₹${expense.totalAmount}` : '', formatShortDate(expense.sentDate || expense.createdAt)].filter(Boolean).join(' • '),
      clientName: expense.patientName || '',
      location: 'Expenses',
      modelName: 'DentalLabExpense',
      doc: expense,
    });

    res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const exportLabExpensesPDF = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      query.$or = [
        { labName: { $regex: search, $options: 'i' } },
        { patientName: { $regex: search, $options: 'i' } }
      ];
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'sentDate', month, year);
    Object.assign(query, dateFilter);

    const expenses = await DentalLabExpense.find(query).sort({ sentDate: -1 }).lean();
    const org = await Organization.findById(req.tenantId).lean();

    await sendExpensePdfResponse(res, {
      expenses,
      title: 'Dental Lab Expenses',
      filenamePrefix: 'Dental_Lab_Expenses',
      org,
      filterOptions: { filterType, startDate, endDate, month, year, search }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ==========================================
// 3.1 OTHER CLINIC EXPENSES
// ==========================================

export const createOtherExpense = async (req, res) => {
  try {
    const {
      expenseName,
      category,
      vendor,
      purchaseDate,
      invoiceNumber,
      quantity,
      unitPrice,
      gstAmount,
      paymentMethod,
      paymentStatus,
      notes,
      invoiceUrl,
      invoicePublicId
    } = req.body;

    const qtyNum = pickPositiveIntOrNum(quantity, null, 0.0001);
    const priceNum = pickPositiveIntOrNum(unitPrice, null, 0);
    const gstNum = pickPositiveIntOrNum(gstAmount, 0, 0);

    if (!expenseName || !purchaseDate || qtyNum === null || priceNum === null || gstNum === null) {
      return res.status(400).json({ message: 'Valid expenseName, purchaseDate, positive quantity, and non-negative pricing are required.' });
    }

    const calculatedTotal = (qtyNum * priceNum) + gstNum;

    const expense = new OtherExpense({
      organizationId: req.tenantId,
      expenseName,
      category: category || 'Other',
      vendor,
      purchaseDate,
      invoiceNumber,
      quantity: qtyNum,
      unitPrice: priceNum,
      gstAmount: gstNum,
      totalAmount: calculatedTotal,
      paymentMethod,
      paymentStatus,
      notes,
      invoiceUrl,
      invoicePublicId,
      createdBy: req.user.id
    });

    await expense.save();
    res.status(201).json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getOtherExpenses = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year, page = 1, limit = 10 } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      const safeSearch = escapeRegex(String(search).trim());
      query.$or = [
        { expenseName: { $regex: safeSearch, $options: 'i' } },
        { category: { $regex: safeSearch, $options: 'i' } }
      ];
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    Object.assign(query, dateFilter);

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 10));
    const expenses = await OtherExpense.find(query)
      .sort({ purchaseDate: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit);

    const total = await OtherExpense.countDocuments(query);

    res.json({
      expenses,
      totalPages: Math.ceil(total / safeLimit),
      currentPage: safePage,
      total
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateOtherExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await OtherExpense.findOne({ _id: id, organizationId: req.tenantId });
    if (!existing) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const allowed = pickAllowedFields(req.body, [
      'expenseName', 'category', 'vendor', 'purchaseDate', 'invoiceNumber',
      'quantity', 'unitPrice', 'gstAmount', 'paymentMethod', 'paymentStatus',
      'notes', 'invoiceUrl', 'invoicePublicId'
    ]);

    const nextQty = pickPositiveIntOrNum(allowed.quantity, existing.quantity, 0.0001);
    const nextPrice = pickPositiveIntOrNum(allowed.unitPrice, existing.unitPrice, 0);
    const nextGst = pickPositiveIntOrNum(allowed.gstAmount, existing.gstAmount || 0, 0);
    if (nextQty === null || nextPrice === null || nextGst === null) {
      return res.status(400).json({ message: 'Quantity must be positive and unitPrice/gstAmount must be non-negative.' });
    }

    allowed.quantity = nextQty;
    allowed.unitPrice = nextPrice;
    allowed.gstAmount = nextGst;
    allowed.totalAmount = (nextQty * nextPrice) + nextGst;

    const expense = await OtherExpense.findOneAndUpdate(
      { _id: id, organizationId: req.tenantId },
      { $set: allowed },
      { new: true }
    );

    res.json(expense);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteOtherExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const expense = await OtherExpense.findOneAndDelete({ _id: id, organizationId: req.tenantId });

    if (!expense) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    await moveToTrash({
      req,
      organizationId: expense.organizationId || req.tenantId,
      category: 'Expenses',
      itemType: 'Other Expense',
      title: expense.expenseName || expense.category || 'Clinic Expense',
      subtitle: [expense.totalAmount ? `₹${expense.totalAmount}` : '', formatShortDate(expense.purchaseDate || expense.createdAt)].filter(Boolean).join(' • '),
      location: 'Expenses',
      modelName: 'OtherExpense',
      doc: expense,
    });

    res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const exportOtherExpensesPDF = async (req, res) => {
  try {
    const { search, filterType, startDate, endDate, month, year } = req.query;
    const query = { organizationId: req.tenantId };

    if (search) {
      query.$or = [
        { expenseName: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } }
      ];
    }

    const dateFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    Object.assign(query, dateFilter);

    const expenses = await OtherExpense.find(query).sort({ purchaseDate: -1 }).lean();
    const org = await Organization.findById(req.tenantId).lean();

    await sendExpensePdfResponse(res, {
      expenses,
      title: 'More Expenses',
      filenamePrefix: 'More_Expenses',
      org,
      filterOptions: { filterType, startDate, endDate, month, year, search }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ==========================================
// 4. GENERAL EXPENSE FILE / IMAGE RECORDS
// ==========================================

export const uploadExpenseRecord = async (req, res) => {
  try {
    const { recordName, expenseType, fileUrl, fileKey } = req.body;
    if (!recordName || !expenseType || !fileUrl || !fileKey) {
      return res.status(400).json({ message: 'Required fields are missing.' });
    }

    const record = new ExpenseRecord({
      organizationId: req.tenantId,
      expenseType,
      recordName,
      fileUrl,
      fileKey,
      uploadedBy: req.user.id
    });

    await record.save();

    // Resolve S3 signed URL right away
    const freshUrl = await resolveS3UrlIfNeeded(record.fileUrl);
    const responseRecord = record.toObject();
    responseRecord.fileUrl = freshUrl;

    res.status(201).json(responseRecord);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getExpenseRecords = async (req, res) => {
  try {
    const { expenseType, search } = req.query;
    if (!expenseType) {
      return res.status(400).json({ message: 'Expense type is required.' });
    }

    const query = {
      organizationId: req.tenantId,
      expenseType
    };

    if (search) {
      query.recordName = { $regex: search, $options: 'i' };
    }

    const records = await ExpenseRecord.find(query).sort({ createdAt: -1 });

    // Renew S3 signed URLs
    const resolvedRecords = await Promise.all(records.map(async (rec) => {
      const freshUrl = await resolveS3UrlIfNeeded(rec.fileUrl);
      const recObj = rec.toObject();
      recObj.fileUrl = freshUrl;
      return recObj;
    }));

    res.json(resolvedRecords);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteExpenseRecord = async (req, res) => {
  try {
    const { id } = req.params;
    const record = await ExpenseRecord.findOne({ _id: id, organizationId: req.tenantId });
    if (!record) {
      return res.status(404).json({ message: 'Record not found.' });
    }

    await moveToTrash({
      req,
      organizationId: record.organizationId || req.tenantId,
      category: 'Expenses',
      itemType: 'Expense Document',
      title: record.recordName || 'Expense Record',
      subtitle: [record.expenseType, formatShortDate(record.createdAt)].filter(Boolean).join(' • '),
      location: 'Expenses',
      modelName: 'ExpenseRecord',
      doc: record,
      s3KeysToDeleteOnPurge: record.fileKey ? [record.fileKey] : [],
    });

    await ExpenseRecord.deleteOne({ _id: id });
    res.json({ message: 'Record deleted successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getExpenseDashboardStats = async (req, res) => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.tenantId);
    const { filterType, startDate, endDate, month, year } = req.query;

    const dateBounds = getDateRangeBounds(filterType, startDate, endDate, month, year);
    const eqFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const consFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const labFilter = getDateFilter(filterType, startDate, endDate, 'sentDate', month, year);
    const otherFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);

    // 1. Total Revenue (only collected/paid amounts from installments or direct bills; pending portions excluded)
    const revenueRows = await aggregateCollectedRevenue({ orgId, dateBounds });
    const totalRevenue = Math.round((revenueRows.reduce((sum, r) => sum + (Number(r.total) || 0), 0) + Number.EPSILON) * 100) / 100;

    // 2. Dental Equipment Expenses
    const equipmentResult = await DentalEquipmentExpense.aggregate([
      { $match: { organizationId: orgId, ...eqFilter } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);
    const equipmentExpenses = equipmentResult[0]?.total || 0;

    // 3. Dental Consumer Product Expenses
    const consumerResult = await DentalConsumerProductExpense.aggregate([
      { $match: { organizationId: orgId, ...consFilter } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);
    const consumerExpenses = consumerResult[0]?.total || 0;

    // 4. Dental Lab Expenses
    const labResult = await DentalLabExpense.aggregate([
      { $match: { organizationId: orgId, ...labFilter } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);
    const labExpenses = labResult[0]?.total || 0;

    // 4.1 Other / More Expenses
    const otherResult = await OtherExpense.aggregate([
      { $match: { organizationId: orgId, ...otherFilter } },
      { $group: { _id: null, total: { $sum: '$totalAmount' } } }
    ]);
    const otherExpenses = otherResult[0]?.total || 0;

    // 5. Total Expenses & Net Profit
    const totalExpenses = equipmentExpenses + consumerExpenses + labExpenses + otherExpenses;
    const netProfit = totalRevenue - totalExpenses;

    res.json({
      totalRevenue,
      equipmentExpenses,
      consumerExpenses,
      labExpenses,
      otherExpenses,
      totalExpenses,
      netProfit
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getUnifiedExpenses = async (req, res) => {
  try {
    const { filterType, startDate, endDate, month, year } = req.query;
    const query = { organizationId: req.tenantId };

    const eqFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const consFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const labFilter = getDateFilter(filterType, startDate, endDate, 'sentDate', month, year);
    const otherFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);

    const [eqRes, consRes, labRes, otherRes] = await Promise.all([
      DentalEquipmentExpense.find({ ...query, ...eqFilter }).lean(),
      DentalConsumerProductExpense.find({ ...query, ...consFilter }).lean(),
      DentalLabExpense.find({ ...query, ...labFilter }).lean(),
      OtherExpense.find({ ...query, ...otherFilter }).lean()
    ]);

    const equipment = eqRes.map(e => ({ ...e, expenseType: 'Equipment' }));
    const consumer = consRes.map(e => ({ ...e, expenseType: 'Consumer Products' }));
    const lab = labRes.map(e => ({ ...e, expenseType: 'Lab Expenses' }));
    const other = otherRes.map(e => ({ ...e, expenseType: 'More Expenses' }));

    const allExpenses = [...equipment, ...consumer, ...lab, ...other];
    // Sort descending by date
    allExpenses.sort((a, b) => {
      const dateA = new Date(a.purchaseDate || a.sentDate || a.createdAt);
      const dateB = new Date(b.purchaseDate || b.sentDate || b.createdAt);
      return dateB - dateA;
    });

    const summary = {
      equipmentTotal: equipment.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0),
      consumerTotal: consumer.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0),
      labTotal: lab.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0),
      otherTotal: other.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0),
      grandTotal: allExpenses.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0)
    };

    res.json({
      expenses: allExpenses,
      summary
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const exportUnifiedExpensesPDF = async (req, res) => {
  try {
    const { filterType, startDate, endDate, month, year } = req.query;
    const query = { organizationId: req.tenantId };

    const eqFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const consFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const labFilter = getDateFilter(filterType, startDate, endDate, 'sentDate', month, year);
    const otherFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);

    const [eqRes, consRes, labRes, otherRes] = await Promise.all([
      DentalEquipmentExpense.find({ ...query, ...eqFilter }).lean(),
      DentalConsumerProductExpense.find({ ...query, ...consFilter }).lean(),
      DentalLabExpense.find({ ...query, ...labFilter }).lean(),
      OtherExpense.find({ ...query, ...otherFilter }).lean()
    ]);

    const equipment = eqRes.map(e => ({ ...e, expenseType: 'Equipment' }));
    const consumer = consRes.map(e => ({ ...e, expenseType: 'Consumer Products' }));
    const lab = labRes.map(e => ({ ...e, expenseType: 'Lab Expenses' }));
    const other = otherRes.map(e => ({ ...e, expenseType: 'More Expenses' }));

    const allExpenses = [...equipment, ...consumer, ...lab, ...other];
    // Sort descending by date
    allExpenses.sort((a, b) => {
      const dateA = new Date(a.purchaseDate || a.sentDate || a.createdAt);
      const dateB = new Date(b.purchaseDate || b.sentDate || b.createdAt);
      return dateB - dateA;
    });

    const org = await Organization.findById(req.tenantId).lean();

    await sendExpensePdfResponse(res, {
      expenses: allExpenses,
      title: 'Unified Expense Reports',
      filenamePrefix: 'Unified_Expense_Reports',
      org,
      filterOptions: { filterType, startDate, endDate, month, year }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getExpenseAnalytics = async (req, res) => {
  try {
    const { filterType, startDate, endDate, month, year } = req.query;
    const orgId = new mongoose.Types.ObjectId(req.tenantId);

    // Determine interval: 'day' or 'month'
    let interval = 'month';
    if (filterType === 'today' || filterType === 'yesterday' || filterType === 'week') {
      interval = 'day';
    } else if (filterType === 'custom' && startDate && endDate) {
      const diffTime = Math.abs(new Date(endDate) - new Date(startDate));
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays <= 31) {
        interval = 'day';
      }
    }

    // Get matching date filters
    const dateBounds = getDateRangeBounds(filterType, startDate, endDate, month, year);
    const eqFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const consFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);
    const labFilter = getDateFilter(filterType, startDate, endDate, 'sentDate', month, year);
    const otherFilter = getDateFilter(filterType, startDate, endDate, 'purchaseDate', month, year);

    const eqGroupOid = interval === 'day'
      ? {
          year: { $year: { $toDate: { $ifNull: ['$purchaseDate', '$createdAt'] } } },
          month: { $month: { $toDate: { $ifNull: ['$purchaseDate', '$createdAt'] } } },
          day: { $dayOfMonth: { $toDate: { $ifNull: ['$purchaseDate', '$createdAt'] } } }
        }
      : {
          year: { $year: { $toDate: { $ifNull: ['$purchaseDate', '$createdAt'] } } },
          month: { $month: { $toDate: { $ifNull: ['$purchaseDate', '$createdAt'] } } }
        };

    const labGroupOid = interval === 'day'
      ? {
          year: { $year: { $toDate: { $ifNull: ['$sentDate', '$createdAt'] } } },
          month: { $month: { $toDate: { $ifNull: ['$sentDate', '$createdAt'] } } },
          day: { $dayOfMonth: { $toDate: { $ifNull: ['$sentDate', '$createdAt'] } } }
        }
      : {
          year: { $year: { $toDate: { $ifNull: ['$sentDate', '$createdAt'] } } },
          month: { $month: { $toDate: { $ifNull: ['$sentDate', '$createdAt'] } } }
        };

    // Revenue (only collected/paid amounts from installments or direct bills; pending portions excluded)
    const revenueData = await aggregateCollectedRevenue({ orgId, dateBounds, interval });

    // Equipment
    const equipmentData = await DentalEquipmentExpense.aggregate([
      { $match: { organizationId: orgId, ...eqFilter } },
      { $group: { _id: eqGroupOid, total: { $sum: '$totalAmount' } } }
    ]);

    // Consumer Products
    const consumerData = await DentalConsumerProductExpense.aggregate([
      { $match: { organizationId: orgId, ...consFilter } },
      { $group: { _id: eqGroupOid, total: { $sum: '$totalAmount' } } }
    ]);

    // Lab Expenses
    const labData = await DentalLabExpense.aggregate([
      { $match: { organizationId: orgId, ...labFilter } },
      { $group: { _id: labGroupOid, total: { $sum: '$totalAmount' } } }
    ]);

    // Other Expenses
    const otherData = await OtherExpense.aggregate([
      { $match: { organizationId: orgId, ...otherFilter } },
      { $group: { _id: eqGroupOid, total: { $sum: '$totalAmount' } } }
    ]);

    const timelineMap = {};

    const addToMap = (year, month, day, field, amount) => {
      if (!year || !month) return;
      const key = interval === 'day'
        ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
        : `${year}-${String(month).padStart(2, '0')}`;

      if (!timelineMap[key]) {
        const dateObj = interval === 'day' ? new Date(year, month - 1, day) : new Date(year, month - 1);
        const name = interval === 'day'
          ? dateObj.toLocaleString('default', { day: '2-digit', month: 'short' })
          : dateObj.toLocaleString('default', { month: 'short' }) + ' ' + year;

        timelineMap[key] = {
          key,
          name,
          revenue: 0,
          equipment: 0,
          consumer: 0,
          lab: 0,
          other: 0,
          totalExpenses: 0,
          netProfit: 0
        };
      }
      timelineMap[key][field] = Math.round(((timelineMap[key][field] || 0) + (Number(amount) || 0) + Number.EPSILON) * 100) / 100;
    };

    revenueData.forEach(item => addToMap(item._id.year, item._id.month, item._id.day, 'revenue', item.total));
    equipmentData.forEach(item => addToMap(item._id.year, item._id.month, item._id.day, 'equipment', item.total));
    consumerData.forEach(item => addToMap(item._id.year, item._id.month, item._id.day, 'consumer', item.total));
    labData.forEach(item => addToMap(item._id.year, item._id.month, item._id.day, 'lab', item.total));
    otherData.forEach(item => addToMap(item._id.year, item._id.month, item._id.day, 'other', item.total));

    const result = Object.values(timelineMap).map(item => {
      item.totalExpenses = item.equipment + item.consumer + item.lab + item.other;
      item.netProfit = item.revenue - item.totalExpenses;
      return item;
    });

    result.sort((a, b) => a.key.localeCompare(b.key));

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
