import mongoose from 'mongoose';
import Billing from '../models/Billing.js';
import Counter from '../models/Counter.js';
import Product from '../models/Product.js';
import Medicine from '../models/Medicine.js';
import MedicineBatch from '../models/MedicineBatch.js';
import StockTransaction from '../models/StockTransaction.js';
import PendingAppointment from '../models/PendingAppointment.js';
import ConfirmedAppointment from '../models/ConfirmedAppointment.js';
import CancelledAppointment from '../models/CancelledAppointment.js';
import Appointment from '../models/Appointment.js';
import Organization from '../models/Organization.js';
import InvoiceTemplate from '../models/InvoiceTemplate.js';
import Patient from '../models/PaitentEditProfile.js';
import OtherExpense from '../models/OtherExpense.js';
import { sendWhatsAppMediaTemplate, uploadWhatsAppMediaFromFile } from '../services/whatsappService.js';
import { sendInvoiceEmail } from '../services/emailService.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { uploadToS3 } from '../utils/uploadToS3.js';
import { getSignedDownloadUrl } from '../services/s3Service.js';
import { generateInvoicePDF, generateDailyCaseRegisterPDF } from '../services/pdfService.js';

import { sanitizePhone } from '../utils/phoneUtils.js';
import { escapeRegex } from '../utils/securityHelpers.js';
import { getIstDateYMD, getIstDayBounds } from '../utils/dateUtils.js';
import { upsertServicesBulk } from '../utils/serviceCatalogHelper.js';
import { moveToTrash, formatShortDate } from '../utils/trashHelper.js';
import { saveMedicineNames } from './medicineController.js';
import { calculateInvoiceTotals } from '../utils/billingCalculations.js';
import {
  deductFefoMedicineBatches,
  rollbackMedicineBatchDeductions,
  rollbackProductStockDeductions,
} from '../utils/inventoryStockHelper.js';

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

// Helper to sync payment status with Appointment across all collections
const syncAppointmentStatus = async (appointmentId, billStatus, organizationId = null) => {
  if (!appointmentId) return;
  
  // Map billing status to appointment paymentStatus enum: ['pending', 'paid', 'refunded']
  let paymentStatus = 'pending';
  if (billStatus === 'Paid') paymentStatus = 'paid';
  else if (billStatus === 'Refunded') paymentStatus = 'refunded';
  // 'Due' or 'Pending' bills map to 'pending' appointment paymentStatus
  
  try {
    const filter = {
      _id: appointmentId,
      ...(organizationId ? { organizationId } : {})
    };
    const updateData = { paymentStatus };
    await Promise.all([
      PendingAppointment.findOneAndUpdate(filter, updateData),
      ConfirmedAppointment.findOneAndUpdate(filter, updateData),
      CancelledAppointment.findOneAndUpdate(filter, updateData),
      Appointment.findOneAndUpdate(filter, updateData)
    ]);
  } catch (error) {
    console.error(`Sync error for appointment ${appointmentId}:`, error);
  }
};

// Helper to sync Doctor Visit expense with OtherExpense model
const syncDoctorVisitExpense = async (bill, tenantId, userId) => {
  if (!bill || bill.billType !== 'DoctorVisit') return;
  const vDetails = bill.visitingDoctorDetails || {};
  const paidToDoctor = Number(vDetails.paidToDoctor || 0);
  const docName = vDetails.doctorName || bill.doctorName || 'Visiting Doctor';
  const procName = vDetails.procedureName || (bill.items && bill.items[0]?.procedureName) || '';
  const docPaymentMode = vDetails.doctorPaymentMode || 'Cash';
  const docPayoutStatus = vDetails.doctorPayoutStatus || (paidToDoctor >= (vDetails.doctorFee || 0) && (vDetails.doctorFee || 0) > 0 ? 'Paid' : (paidToDoctor > 0 ? 'Partially Paid' : 'Pending'));

  const validPaymentMethods = ['Cash', 'Card', 'UPI', 'Net Banking', 'Cheque', 'Other'];
  const safePaymentMethod = validPaymentMethods.includes(docPaymentMode) ? docPaymentMode : 'Other';

  try {
    if (paidToDoctor > 0) {
      if (vDetails.expenseId) {
        await OtherExpense.findOneAndUpdate(
          { _id: vDetails.expenseId, organizationId: tenantId },
          {
            expenseName: `Visiting Doctor Fee - Dr. ${docName}`,
            category: 'Doctor Visiting Fee',
            vendor: `Dr. ${docName}`,
            purchaseDate: bill.date || new Date(),
            invoiceNumber: bill.billId || bill.invoiceNumber,
            unitPrice: paidToDoctor,
            totalAmount: paidToDoctor,
            paymentMethod: safePaymentMethod,
            paymentStatus: docPayoutStatus === 'Paid' ? 'Paid' : 'Partially Paid',
            notes: `Patient: ${bill.patientName} (ID: ${bill.patientId}) | Procedure: ${procName || 'N/A'} | Bill ID: ${bill.billId}`
          }
        );
      } else {
        const newExpense = await OtherExpense.create({
          organizationId: tenantId,
          expenseName: `Visiting Doctor Fee - Dr. ${docName}`,
          category: 'Doctor Visiting Fee',
          vendor: `Dr. ${docName}`,
          purchaseDate: bill.date || new Date(),
          invoiceNumber: bill.billId || bill.invoiceNumber,
          quantity: 1,
          unitPrice: paidToDoctor,
          totalAmount: paidToDoctor,
          paymentMethod: safePaymentMethod,
          paymentStatus: docPayoutStatus === 'Paid' ? 'Paid' : 'Partially Paid',
          notes: `Patient: ${bill.patientName} (ID: ${bill.patientId}) | Procedure: ${procName || 'N/A'} | Bill ID: ${bill.billId}`,
          createdBy: userId
        });
        bill.visitingDoctorDetails.expenseId = newExpense._id;
        await Billing.findByIdAndUpdate(bill._id, {
          'visitingDoctorDetails.expenseId': newExpense._id
        });
      }
    } else if (vDetails.expenseId) {
      await OtherExpense.findOneAndDelete({ _id: vDetails.expenseId, organizationId: tenantId });
      bill.visitingDoctorDetails.expenseId = undefined;
      await Billing.findByIdAndUpdate(bill._id, {
        $unset: { 'visitingDoctorDetails.expenseId': 1 }
      });
    }
  } catch (err) {
    console.error('[DOCTOR VISIT EXPENSE SYNC ERROR]:', err);
  }
};

export const getAllBills = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const parsedLimit = parseInt(req.query.limit, 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 500) : 200;
    const skip = (page - 1) * limit;

    const query = { organizationId: req.tenantId };
    
    // Support filtering in the query
    if (req.query.billType) query.billType = req.query.billType;
    if (req.query.patientId) query.patientId = req.query.patientId;
    if (req.query.status) query.status = req.query.status;
    if (req.query.paymentMethod) query.paymentMethod = req.query.paymentMethod;
    
    // Support search
    if (req.query.search) {
      const searchRegex = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
      query.$or = [
        { patientName: searchRegex },
        { patientId: searchRegex },
        { billId: searchRegex },
        { patientPhone: searchRegex }
      ];
    }

    const [bills, total] = await Promise.all([
      Billing.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Billing.countDocuments(query)
    ]);

    // Attach signed URLs for S3 stored invoices
    for (let bill of bills) {
      if (bill.storageProvider === 'aws_s3' && bill.invoiceS3Key) {
        try {
          bill.invoiceSignedUrl = await getSignedDownloadUrl({ key: bill.invoiceS3Key, expiresInSeconds: 3600 });
        } catch (err) {
          console.warn(`Could not generate signed URL for bill ${bill._id}:`, err.message);
        }
      }
    }

    // Calculate summary metrics consistent with getBillingStats (exclude Cancelled/Dead/Refunded and track partial paid/due accurately)
    const aggregateQuery = { ...query };
    if (aggregateQuery.organizationId && typeof aggregateQuery.organizationId === 'string') {
      aggregateQuery.organizationId = new mongoose.Types.ObjectId(aggregateQuery.organizationId);
    }

    const summary = await Billing.aggregate([
      { $match: aggregateQuery },
      {
        $group: {
          _id: null,
          totalPaid: {
            $sum: {
              $cond: [
                { $in: ['$status', ['Cancelled', 'Dead', 'Refunded']] },
                0,
                {
                  $cond: [
                    { $eq: ['$status', 'Paid'] },
                    { $cond: [{ $gt: ['$paidAmount', 0] }, '$paidAmount', { $ifNull: ['$amount', 0] }] },
                    { $max: [0, { $ifNull: ['$paidAmount', 0] }] }
                  ]
                }
              ]
            }
          },
          totalPending: {
            $sum: {
              $cond: [
                { $in: ['$status', ['Pending', 'Due', 'Partial']] },
                {
                  $cond: [
                    { $gt: ['$dueAmount', 0] },
                    '$dueAmount',
                    { $max: [0, { $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$paidAmount', 0] }] }] }
                  ]
                },
                0
              ]
            }
          },
          totalAmount: {
            $sum: {
              $cond: [
                { $in: ['$status', ['Cancelled', 'Dead', 'Refunded']] },
                0,
                { $ifNull: ['$amount', 0] }
              ]
            }
          },
          count: { $sum: 1 }
        }
      }
    ]);

    const metrics = summary.length > 0 ? summary[0] : { totalPaid: 0, totalPending: 0, totalAmount: 0, count: 0 };
    
    if (req.query.page) {
      return res.json({
        bills,
        summary: {
          totalPaid: round2(metrics.totalPaid),
          totalPending: round2(metrics.totalPending),
          totalBilled: round2(metrics.totalAmount),
          averageInvoice: metrics.count > 0 ? round2(metrics.totalAmount / metrics.count) : 0,
          invoiceCount: metrics.count
        },
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        }
      });
    }

    // Legacy support: if no page is specified, return as array
    res.json(bills);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const normalizePaymentMethodValue = (mode) => {
  if (!mode) return '';
  const raw = String(mode).trim();
  const lower = raw.toLowerCase();
  if (lower === 'cash') return 'Cash';
  if (lower === 'upi') return 'UPI';
  if (lower === 'card') return 'Card';
  if (lower === 'netbanking' || lower === 'net banking' || lower === 'bank transfer' || lower === 'bank') return 'Bank Transfer';
  if (lower === 'insurance') return 'Insurance';
  if (lower === 'multiple') return 'Multiple';
  if (lower === 'split') return 'Split';
  if (lower === 'other') return 'Other';
  if (lower === 'n/a') return 'N/A';
  return raw;
};

const round2 = (num) => Math.round((Number(num || 0) + Number.EPSILON) * 100) / 100;

export const getBillingStats = async (req, res) => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.tenantId);
    const { ymd: todayStr, start: startOfToday, end: endOfToday } = getIstDayBounds();

    const paidAmountExpr = {
      $cond: [
        { $eq: ['$status', 'Paid'] },
        { $cond: [{ $gt: ['$paidAmount', 0] }, '$paidAmount', { $ifNull: ['$amount', 0] }] },
        { $max: [0, { $ifNull: ['$paidAmount', 0] }] }
      ]
    };

    const dueAmountExpr = {
      $cond: [
        { $eq: ['$status', 'Paid'] },
        0,
        {
          $cond: [
            { $gt: ['$dueAmount', 0] },
            '$dueAmount',
            { $max: [0, { $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$paidAmount', 0] }] }] }
          ]
        }
      ]
    };

    const [totalCollected, pendingDueAgg, dueOnlyAgg, todayInstRevenue, todayNonInstRevenue] = await Promise.all([
      Billing.aggregate([
        { $match: { organizationId: orgId, status: { $nin: ['Cancelled', 'Dead'] } } },
        { $group: { _id: null, total: { $sum: paidAmountExpr } } }
      ]),
      Billing.aggregate([
        { $match: { organizationId: orgId, status: { $nin: ['Paid', 'Cancelled', 'Dead'] } } },
        { $group: { _id: null, total: { $sum: dueAmountExpr } } }
      ]),
      Billing.aggregate([
        { $match: { organizationId: orgId, status: { $in: ['Due', 'Partial'] } } },
        { $group: { _id: null, total: { $sum: dueAmountExpr } } }
      ]),
      // Today's revenue from bills with installments (matched by installment date)
      Billing.aggregate([
        { $match: { organizationId: orgId, status: { $nin: ['Cancelled', 'Dead'] }, 'installments.0': { $exists: true } } },
        { $unwind: '$installments' },
        {
          $match: {
            'installments.amount': { $gt: 0 },
            'installments.date': { $gte: startOfToday, $lte: endOfToday }
          }
        },
        { $group: { _id: null, total: { $sum: '$installments.amount' } } }
      ]),
      // Today's revenue from bills without installments
      Billing.aggregate([
        {
          $match: {
            organizationId: orgId,
            status: { $nin: ['Cancelled', 'Dead'] },
            'installments.0': { $exists: false },
            $or: [
              { appointmentDate: todayStr },
              {
                $and: [
                  { $or: [{ appointmentDate: null }, { appointmentDate: '' }] },
                  {
                    $or: [
                      { createdAt: { $gte: startOfToday, $lte: endOfToday } },
                      { date: { $gte: startOfToday, $lte: endOfToday } }
                    ]
                  }
                ]
              }
            ]
          }
        },
        { $group: { _id: null, total: { $sum: paidAmountExpr } } }
      ])
    ]);

    const org = await Organization.findById(req.tenantId).select('features.allowCustomBillNumbers').lean();

    res.json({
      totalCollected: round2(totalCollected[0]?.total || 0),
      pendingPayments: round2(pendingDueAgg[0]?.total || 0),
      duePayments: round2(dueOnlyAgg[0]?.total || 0),
      todayRevenue: round2((todayInstRevenue[0]?.total || 0) + (todayNonInstRevenue[0]?.total || 0)),
      allowCustomBillNumbers: Boolean(org?.features?.allowCustomBillNumbers)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const normalizeBillCode = (val) => {
  if (val === undefined || val === null) return '';
  return String(val).trim();
};

const isCustomBillNumbersAllowed = async (tenantId) => {
  if (!tenantId) return false;
  const org = await Organization.findById(tenantId).select('features.allowCustomBillNumbers').lean();
  return Boolean(org?.features?.allowCustomBillNumbers);
};

const assertUniqueBillId = async (tenantId, billId, excludeId = null) => {
  if (!billId) return;
  const query = { organizationId: tenantId, billId };
  if (excludeId) query._id = { $ne: excludeId };
  const duplicate = await Billing.exists(query);
  if (duplicate) {
    const err = new Error(`Bill No. "${billId}" already exists in this clinic. Please use a unique Bill No.`);
    err.statusCode = 400;
    throw err;
  }
};

export const getBillingPermissions = async (req, res) => {
  try {
    const allowCustomBillNumbers = await isCustomBillNumbersAllowed(req.tenantId);
    res.json({ allowCustomBillNumbers });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createBill = async (req, res) => {
  try {
    const {
      patientId, patientName, patientPhone, doctorId, doctorName, amount, items, status, notes,
      paymentMethod, paymentMode, transactionId, appointmentId, appointmentDate, appointmentTime,
      paidAmount, dueAmount, billType, discount, installments, date, billDate, visitingDoctorDetails,
      billId: rawCustomBillId, invoiceNumber: rawCustomInvoiceNumber, receiptNumber: rawCustomReceiptNumber
    } = req.body;

    const customBillId = normalizeBillCode(rawCustomBillId);
    const customInvoiceNumber = normalizeBillCode(rawCustomInvoiceNumber);
    const customReceiptNumber = normalizeBillCode(rawCustomReceiptNumber);
    const hasCustomBillCodes = Boolean(customBillId || customInvoiceNumber || customReceiptNumber);
    const allowCustomBillNumbers = await isCustomBillNumbersAllowed(req.tenantId);

    if (hasCustomBillCodes && !allowCustomBillNumbers) {
      return res.status(403).json({
        message: 'Custom Bill No., Invoice No., and Receipt No. editing is locked. Ask Super Admin to grant permission for this clinic.'
      });
    }

    const normalizedIncomingMethod = normalizePaymentMethodValue(paymentMethod || paymentMode);

    console.log('[BILLING DEBUG] createBill received:', { patientId, patientName, doctorId, doctorName, amount, billType, paymentMethod: normalizedIncomingMethod, itemCount: items?.length });

    const effectiveDoctorName = doctorName || visitingDoctorDetails?.doctorName || 'Visiting Doctor';
    const effectiveDoctorId = doctorId || (visitingDoctorDetails?.doctorName ? `DOC_${visitingDoctorDetails.doctorName.replace(/\s+/g, '_')}` : 'VISITING');

    if (!patientId) return res.status(400).json({ message: 'Patient ID is required' });
    if (!patientName) return res.status(400).json({ message: 'Patient name is required' });
    if (!effectiveDoctorId) return res.status(400).json({ message: 'Doctor ID is required' });
    if (!effectiveDoctorName) return res.status(400).json({ message: 'Doctor name is required' });
    if (amount === undefined || amount === null || isNaN(amount) || amount < 0) return res.status(400).json({ message: 'Valid amount is required (cannot be negative)' });

    const totals = calculateInvoiceTotals({
      amount,
      discountValue: discount,
      discountType: 'flat',
      taxRate: req.body.taxRate || 0,
      items: items || [],
      status: status || 'Pending',
      paidAmount: paidAmount || 0,
      installments: installments || []
    });

    let bill;
    let isNew = false;

    // Check if there is an existing pending bill for this appointment
    if (appointmentId) {
      bill = await Billing.findOne({
        organizationId: req.tenantId,
        appointmentId,
        status: 'Pending'
      });
    }

    const billIsUnpaid = status === 'Pending' || (paidAmount !== undefined && Number(paidAmount) === 0 && status !== 'Paid');
    const processedIncomingItems = (items || []).map(it => {
      const mode = normalizePaymentMethodValue(it.paymentMode || it.paymentMethod)
        || (normalizedIncomingMethod && normalizedIncomingMethod !== 'N/A' ? normalizedIncomingMethod : 'Cash');
      const cost = parseFloat(it.subtotal !== undefined ? it.subtotal : (it.total !== undefined ? it.total : (parseFloat(it.qty || 1) * parseFloat(it.price || it.unitPrice || 0) - parseFloat(it.discount || 0)))) || 0;
      let itemPaid = it.paidAmount !== undefined
        ? parseFloat(it.paidAmount)
        : (it.status === 'Pending' || (!it.status && billIsUnpaid) ? 0 : cost);
      itemPaid = Math.min(cost, Math.max(0, isNaN(itemPaid) ? 0 : itemPaid));
      const itemDue = Math.max(0, cost - itemPaid);
      const itemStatus = it.status || (itemDue === 0 ? 'Paid' : (itemPaid > 0 ? 'Partial' : 'Pending'));
      return {
        ...it,
        subtotal: cost,
        total: cost,
        paymentMode: mode,
        paymentMethod: mode,
        paidAmount: itemPaid,
        dueAmount: itemDue,
        status: itemStatus
      };
    });
    const uniqueItemModes = [...new Set(processedIncomingItems.map(it => it.paymentMode).filter(m => m && m !== 'N/A'))];
    const resolvedPaymentMethod = uniqueItemModes.length > 1 
      ? 'Multiple' 
      : (normalizedIncomingMethod && normalizedIncomingMethod !== 'N/A' ? normalizedIncomingMethod : (uniqueItemModes[0] || 'N/A'));

    if (bill) {
      // Reuse and update the existing pending bill
      bill.patientId = patientId;
      bill.patientName = patientName;
      bill.patientPhone = patientPhone || '';
      bill.doctorId = effectiveDoctorId;
      bill.doctorName = effectiveDoctorName;
      if (visitingDoctorDetails) {
        bill.visitingDoctorDetails = visitingDoctorDetails;
      }
      bill.amount = totals.grandTotal;
      bill.grossAmount = totals.grossAmount;
      bill.discountAmount = totals.discountAmount;
      bill.taxAmount = totals.taxAmount;
      bill.taxableAmount = totals.taxableAmount;
      bill.paidAmount = totals.paidAmount;
      bill.dueAmount = totals.dueAmount;
      if (req.body.date || req.body.billDate) {
        bill.date = new Date(req.body.date || req.body.billDate);
      }
      bill.appointmentDate = appointmentDate || bill.appointmentDate;
      bill.appointmentTime = appointmentTime || bill.appointmentTime;
      bill.items = processedIncomingItems;
      bill.status = totals.dueAmount === 0 ? 'Paid' : (totals.paidAmount > 0 ? 'Due' : (status || 'Pending'));
      bill.notes = notes || bill.notes;
      bill.paymentMethod = resolvedPaymentMethod;
      bill.transactionId = transactionId || null;
      bill.billType = billType || 'General';
      if (allowCustomBillNumbers) {
        if (customBillId && customBillId !== normalizeBillCode(bill.billId)) {
          await assertUniqueBillId(req.tenantId, customBillId, bill._id);
          bill.billId = customBillId;
        }
        if (customInvoiceNumber) {
          bill.invoiceNumber = customInvoiceNumber;
        } else if (customBillId) {
          bill.invoiceNumber = customBillId;
        }
        if (customReceiptNumber) {
          bill.receiptNumber = customReceiptNumber;
        }
      }
      if (!bill.receiptNumber) {
        const rcptNum = (bill.billId || '').replace(/\D/g, '') || String(Date.now()).slice(-4);
        bill.receiptNumber = `RCPT-${rcptNum}`;
      }

      const baseRcpt = bill.receiptNumber;
      let finalInstallments = (installments && installments.length > 0) ? installments : [];
      if (finalInstallments.length === 0 && totals.paidAmount > 0) {
        let rem = totals.paidAmount;
        processedIncomingItems.forEach((it, idx) => {
          if (rem <= 0) return;
          const cost = parseFloat(it.subtotal || it.price || 0);
          const amtForIt = Math.min(cost, rem);
          if (amtForIt > 0) {
            finalInstallments.push({
              date: bill.date || new Date(),
              amount: amtForIt,
              paymentMethod: normalizePaymentMethodValue(it.paymentMode || it.paymentMethod) || (resolvedPaymentMethod !== 'N/A' && resolvedPaymentMethod !== 'Multiple' ? resolvedPaymentMethod : 'Cash'),
              transactionId: transactionId || '',
              receiptNumber: processedIncomingItems.length > 1 ? `${baseRcpt}-${idx + 1}` : baseRcpt,
              procedureName: it.description || it.procedureName || '',
              notes: amtForIt < cost ? `Part payment for ${it.description || 'Procedure'}` : `Payment for ${it.description || 'Procedure'}`
            });
            rem = round2(rem - amtForIt);
          }
        });
        if (rem > 0 && finalInstallments.length > 0) {
          finalInstallments[finalInstallments.length - 1].amount = round2(finalInstallments[finalInstallments.length - 1].amount + rem);
        } else if (finalInstallments.length === 0) {
          finalInstallments.push({
            date: bill.date || new Date(),
            amount: totals.paidAmount,
            paymentMethod: resolvedPaymentMethod !== 'N/A' && resolvedPaymentMethod !== 'Multiple' ? resolvedPaymentMethod : 'Cash',
            transactionId: transactionId || '',
            receiptNumber: baseRcpt,
            notes: 'Initial payment'
          });
        }
      } else {
        finalInstallments = finalInstallments.map((inst, idx) => ({
          ...inst,
          paymentMethod: normalizePaymentMethodValue(inst.paymentMethod) || 'Cash',
          receiptNumber: inst.receiptNumber || (finalInstallments.length > 1 ? `${baseRcpt}-${idx + 1}` : baseRcpt)
        }));
      }

      bill.discount = totals.discountAmount;
      bill.installments = finalInstallments;

      await bill.save();
    } else {
      isNew = true;
      let counterValue = null;
      if (!(allowCustomBillNumbers && customBillId && customReceiptNumber)) {
        const counter = await Counter.findOneAndUpdate(
          { name: `billId_${req.tenantId}` },
          { $inc: { value: 1 } },
          { new: true, upsert: true }
        );
        counterValue = counter.value;
      }
      const billId = (allowCustomBillNumbers && customBillId)
        ? customBillId
        : `BIL${String(counterValue).padStart(6, '0')}`;
      if (allowCustomBillNumbers && customBillId) {
        await assertUniqueBillId(req.tenantId, billId);
      }
      const rcptNum = counterValue !== null ? String(counterValue).padStart(6, '0') : '';
      const receiptNumber = (allowCustomBillNumbers && customReceiptNumber)
        ? customReceiptNumber
        : `RCPT-${rcptNum || String(Date.now()).slice(-6)}`;
      const invoiceNumber = (allowCustomBillNumbers && customInvoiceNumber)
        ? customInvoiceNumber
        : billId;
      const effectiveBillDate = (req.body.date || req.body.billDate) ? new Date(req.body.date || req.body.billDate) : new Date();

      let finalInstallments = (installments && installments.length > 0) ? installments : [];
      if (finalInstallments.length === 0 && totals.paidAmount > 0) {
        let rem = totals.paidAmount;
        processedIncomingItems.forEach((it, idx) => {
          if (rem <= 0) return;
          const cost = parseFloat(it.subtotal || it.price || 0);
          const amtForIt = Math.min(cost, rem);
          if (amtForIt > 0) {
            finalInstallments.push({
              date: effectiveBillDate,
              amount: amtForIt,
              paymentMethod: normalizePaymentMethodValue(it.paymentMode || it.paymentMethod) || (resolvedPaymentMethod !== 'N/A' && resolvedPaymentMethod !== 'Multiple' ? resolvedPaymentMethod : 'Cash'),
              transactionId: transactionId || '',
              receiptNumber: processedIncomingItems.length > 1 ? `${receiptNumber}-${idx + 1}` : receiptNumber,
              procedureName: it.description || it.procedureName || '',
              notes: amtForIt < cost ? `Part payment for ${it.description || 'Procedure'}` : `Payment for ${it.description || 'Procedure'}`
            });
            rem = round2(rem - amtForIt);
          }
        });
        if (rem > 0 && finalInstallments.length > 0) {
          finalInstallments[finalInstallments.length - 1].amount = round2(finalInstallments[finalInstallments.length - 1].amount + rem);
        } else if (finalInstallments.length === 0) {
          finalInstallments.push({
            date: effectiveBillDate,
            amount: totals.paidAmount,
            paymentMethod: resolvedPaymentMethod !== 'N/A' && resolvedPaymentMethod !== 'Multiple' ? resolvedPaymentMethod : 'Cash',
            transactionId: transactionId || '',
            receiptNumber,
            notes: 'Initial payment'
          });
        }
      } else {
        finalInstallments = finalInstallments.map((inst, idx) => ({
          ...inst,
          paymentMethod: normalizePaymentMethodValue(inst.paymentMethod) || 'Cash',
          receiptNumber: inst.receiptNumber || (finalInstallments.length > 1 ? `${receiptNumber}-${idx + 1}` : receiptNumber)
        }));
      }

      bill = new Billing({
        billId,
        invoiceNumber,
        receiptNumber,
        date: effectiveBillDate,
        organizationId: req.tenantId,
        patientId,
        patientName,
        patientPhone: patientPhone || '',
        doctorId: effectiveDoctorId,
        doctorName: effectiveDoctorName,
        amount: totals.grandTotal,
        grossAmount: totals.grossAmount,
        discountAmount: totals.discountAmount,
        taxAmount: totals.taxAmount,
        taxableAmount: totals.taxableAmount,
        paidAmount: totals.paidAmount,
        dueAmount: totals.dueAmount,
        appointmentId: appointmentId || null,
        appointmentDate: appointmentDate || null,
        appointmentTime: appointmentTime || null,
        items: processedIncomingItems,
        status: totals.dueAmount === 0 ? 'Paid' : (totals.paidAmount > 0 ? 'Due' : (status || 'Pending')),
        notes: notes || '',
        paymentMethod: resolvedPaymentMethod,
        transactionId: transactionId || null,
        billType: billType || 'General',
        visitingDoctorDetails: visitingDoctorDetails || {},
        discount: totals.discountAmount,
        installments: finalInstallments
      });

      await bill.save();
    }

    // Auto-save medicine names and atomically deduct unexpired FEFO stock for Pharmacy bills
    if ((billType || 'General') === 'Pharmacy' && Array.isArray(items) && items.length > 0) {
      const medicineNames = items
        .map(i => i.description || '')
        .filter(n => n.trim().length >= 2);
      saveMedicineNames(medicineNames);

      const deductions = [];
      const createdTxIds = [];
      try {
        for (const item of items) {
          const qtyNeeded = Number(item.qty || item.quantity || 1);
          if (!Number.isFinite(qtyNeeded) || qtyNeeded <= 0) continue;

          let medicine = null;
          if (item.medicineId && mongoose.Types.ObjectId.isValid(item.medicineId)) {
            medicine = await Medicine.findOne({
              _id: item.medicineId,
              $or: [{ organizationId: req.tenantId }, { isGlobal: true }],
            });
          }
          if (!medicine && item.description) {
            const trimmedName = item.description.trim();
            medicine = await Medicine.findOne({
              organizationId: req.tenantId,
              name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') }
            });
          }

          if (medicine) {
            const hasActiveBatches = await MedicineBatch.exists({
              organizationId: req.tenantId,
              medicineId: medicine._id,
            });
            if (hasActiveBatches) {
              const itemDeductions = await deductFefoMedicineBatches({
                organizationId: req.tenantId,
                medicineId: medicine._id,
                quantity: qtyNeeded,
                medicineName: medicine.name || item.description || 'Medicine',
              });
              for (const d of itemDeductions) {
                deductions.push({ batchId: d.batchId, quantity: d.quantity });
                const tx = await StockTransaction.create({
                  organizationId: req.tenantId,
                  medicineId: medicine._id,
                  batchId: d.batchId,
                  transactionType: 'Pharmacy Bill Dispense',
                  quantity: -d.quantity,
                  referenceId: bill._id ? bill._id.toString() : (bill.billId || 'Pharmacy Bill'),
                  date: new Date()
                });
                createdTxIds.push(tx._id);
              }
            }
          }
        }
      } catch (stockErr) {
        await rollbackMedicineBatchDeductions(deductions, req.tenantId);
        if (createdTxIds.length > 0) {
          await StockTransaction.deleteMany({ _id: { $in: createdTxIds }, organizationId: req.tenantId }).catch(() => {});
        }
        if (isNew && bill?._id) {
          await Billing.findOneAndDelete({ _id: bill._id, organizationId: req.tenantId }).catch(() => {});
        }
        return res.status(stockErr.statusCode || 400).json({ message: stockErr.message });
      }
    }

    // Auto-save custom procedure/service names globally & update this organization's unit pricing
    if ((billType === 'Dental' || billType === 'DoctorVisit') && Array.isArray(items) && items.length > 0) {
      try {
        await upsertServicesBulk(
          req.tenantId,
          items.map((item) => ({
            name: item.procedureName || item.description || '',
            defaultCost: Number(item.unitPrice ?? item.price ?? item.cost ?? 0),
          }))
        );
      } catch (masterErr) {
        console.warn('Could not auto-save service master from billing:', masterErr.message);
      }
    }

    // Sync with Appointment paymentStatus
    await syncAppointmentStatus(appointmentId, status, req.tenantId || bill.organizationId);

    // Auto sync Doctor Visit expense
    if (bill.billType === 'DoctorVisit') {
      await syncDoctorVisitExpense(bill, req.tenantId, req.user?.id || req.user?._id);
    }

    res.status(isNew ? 201 : 200).json(bill);
  } catch (error) {
    console.error('Billing error:', error);
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Bill No. already exists in this clinic. Please use a unique Bill No.' });
    }
    res.status(error.statusCode || 400).json({ message: error.message });
  }
};

const restoreBillInventoryIfNeeded = async (bill, organizationId, reason = 'Bill voided') => {
  if (!bill?._id || !organizationId) return;

  const alreadyReversed = await StockTransaction.exists({
    organizationId,
    $or: [{ referenceId: bill._id }, { referenceId: bill._id.toString() }],
    quantity: { $gt: 0 },
    transactionType: 'Stock Adjustment (Increase)',
  });
  if (alreadyReversed) return;

  if (Array.isArray(bill.items) && bill.items.length > 0) {
    const productDeductions = bill.items
      .filter((it) => it?.productId && Number(it.qty || it.quantity || 0) > 0)
      .map((it) => ({ productId: it.productId, qty: Number(it.qty || it.quantity) }));
    if (productDeductions.length > 0) {
      await rollbackProductStockDeductions(productDeductions, organizationId);
    }
  }

  const saleTxs = await StockTransaction.find({
    organizationId,
    $or: [{ referenceId: bill._id }, { referenceId: bill._id.toString() }],
    quantity: { $lt: 0 },
    transactionType: { $in: ['Sale Stock Reduced', 'Pharmacy Bill Dispense'] },
  }).lean();

  if (saleTxs.length > 0) {
    await rollbackMedicineBatchDeductions(
      saleTxs.map((tx) => ({ batchId: tx.batchId, quantity: Math.abs(tx.quantity) })),
      organizationId
    );
    await StockTransaction.insertMany(
      saleTxs.map((tx) => ({
        organizationId,
        medicineId: tx.medicineId,
        batchId: tx.batchId,
        transactionType: 'Stock Adjustment (Increase)',
        quantity: Math.abs(tx.quantity),
        referenceId: bill._id,
        referenceType: 'Bill',
        notes: `${reason} (${bill.billId || bill._id})`,
        date: new Date(),
      }))
    ).catch((err) => console.warn('[Billing] Stock reversal tx insert warning:', err.message));
  }
};

export const updateBillStatus = async (req, res) => {
  try {
    const { status, paymentMethod, paymentMode, transactionId, notes } = req.body;
    const allowedStatuses = ['Paid', 'Pending', 'Due', 'Partial', 'Refunded', 'Cancelled', 'Dead'];
    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({ message: `Invalid bill status: ${status}` });
    }

    const bill = await Billing.findOne({ _id: req.params.id, organizationId: req.tenantId });
    if (!bill) return res.status(404).json({ message: 'Bill not found' });

    const prevStatus = bill.status;
    const normalizedMethod = normalizePaymentMethodValue(paymentMethod || paymentMode);

    if (status) bill.status = status;
    if (normalizedMethod) bill.paymentMethod = normalizedMethod;
    if (transactionId) bill.transactionId = transactionId;
    if (notes) bill.notes = notes;

    if (status === 'Paid') {
      const totalBillAmount = round2(bill.amount || bill.grandTotal || 0);
      const existingInstSum = round2((bill.installments || []).reduce((s, inst) => s + (Number(inst.amount) || 0), 0));
      const remaining = round2(Math.max(0, totalBillAmount - existingInstSum));
      const modeToUse = (normalizedMethod && normalizedMethod !== 'N/A' && normalizedMethod !== 'Multiple')
        ? normalizedMethod
        : (bill.paymentMethod && bill.paymentMethod !== 'N/A' && bill.paymentMethod !== 'Multiple' ? bill.paymentMethod : 'Cash');

      if (remaining > 0) {
        const baseRcpt = bill.receiptNumber || `RCPT-${(String(bill.invoiceNumber || bill.billId || '').replace(/\D/g, '') || '1001')}`;
        if (!Array.isArray(bill.installments)) bill.installments = [];
        bill.installments.push({
          date: new Date(),
          amount: remaining,
          paymentMethod: modeToUse,
          transactionId: transactionId || bill.transactionId || '',
          receiptNumber: bill.installments.length > 0 ? `${baseRcpt}-${bill.installments.length + 1}` : baseRcpt,
          notes: notes || (existingInstSum > 0 ? 'Remaining balance collected' : 'Marked as Paid')
        });
      }

      if (Array.isArray(bill.items) && bill.items.length > 0) {
        bill.items = bill.items.map(it => {
          const itemObj = typeof it.toObject === 'function' ? it.toObject() : { ...it };
          const cost = round2(itemObj.subtotal !== undefined ? itemObj.subtotal : (itemObj.total !== undefined ? itemObj.total : ((Number(itemObj.qty || 1) * Number(itemObj.price || itemObj.unitPrice || 0)) - Number(itemObj.discount || 0))));
          const wasPaid = itemObj.status === 'Paid' && round2(itemObj.dueAmount || 0) === 0 && round2(itemObj.paidAmount || 0) >= cost;
          const itemMode = wasPaid ? (itemObj.paymentMode || itemObj.paymentMethod || modeToUse) : modeToUse;
          return {
            ...itemObj,
            subtotal: cost,
            total: cost,
            paymentMode: itemMode,
            paymentMethod: itemMode,
            paidAmount: cost,
            dueAmount: 0,
            status: 'Paid'
          };
        });
      }

      bill.paidAmount = totalBillAmount;
      bill.dueAmount = 0;

      const instModes = [...new Set((bill.installments || []).filter(i => (Number(i.amount) || 0) > 0).map(i => i.paymentMethod).filter(m => m && m !== 'N/A'))];
      if (instModes.length > 1) bill.paymentMethod = 'Multiple';
      else if (instModes.length === 1) bill.paymentMethod = instModes[0];
    } else if (status === 'Pending') {
      bill.paidAmount = 0;
      bill.dueAmount = round2(bill.amount || bill.grandTotal || 0);
      bill.installments = [];
    }

    await bill.save();

    if (['Cancelled', 'Refunded'].includes(status) && !['Cancelled', 'Refunded'].includes(prevStatus)) {
      await restoreBillInventoryIfNeeded(bill, req.tenantId, `Stock restored on bill ${status.toLowerCase()}`);
    }

    // Sync with Appointment paymentStatus if appointmentId exists
    if (bill.appointmentId) {
      // Use bill.status as it was just updated above
      await syncAppointmentStatus(bill.appointmentId, bill.status, req.tenantId || bill.organizationId);
    }

    res.json(bill);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateBill = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    
    // Safety check: ensure organizationId matches
    const bill = await Billing.findOne({ _id: id, organizationId: req.tenantId });
    if (!bill) return res.status(404).json({ message: 'Bill not found' });

    const incomingPayMethod = normalizePaymentMethodValue(updateData.paymentMethod || updateData.paymentMode);
    const hasIncomingItems = Array.isArray(updateData.items);
    const hasIncomingInstallments = Array.isArray(updateData.installments);
    const markingPaid = updateData.status === 'Paid';
    const markingPending = updateData.status === 'Pending';
    const isInactive = ['Cancelled', 'Dead'].includes(updateData.status || bill.status);

    // Gate custom Bill No. / Invoice No. / Receipt No. edits behind Super Admin clinic permission
    const hasCustomBillId = Object.prototype.hasOwnProperty.call(updateData, 'billId');
    const hasCustomInvoiceNo = Object.prototype.hasOwnProperty.call(updateData, 'invoiceNumber');
    const hasCustomReceiptNo = Object.prototype.hasOwnProperty.call(updateData, 'receiptNumber');
    const nextBillId = hasCustomBillId ? normalizeBillCode(updateData.billId) : '';
    const nextInvoiceNo = hasCustomInvoiceNo ? normalizeBillCode(updateData.invoiceNumber) : '';
    const nextReceiptNo = hasCustomReceiptNo ? normalizeBillCode(updateData.receiptNumber) : '';

    const billIdChanged = hasCustomBillId && nextBillId !== normalizeBillCode(bill.billId);
    const invoiceNoChanged = hasCustomInvoiceNo && nextInvoiceNo !== normalizeBillCode(bill.invoiceNumber);
    const receiptNoChanged = hasCustomReceiptNo && nextReceiptNo !== normalizeBillCode(bill.receiptNumber);

    const existingInsts = Array.isArray(bill.installments) ? bill.installments : [];
    const installmentReceiptChanged = hasIncomingInstallments && updateData.installments.some((inst, idx) => {
      if (!Object.prototype.hasOwnProperty.call(inst || {}, 'receiptNumber')) return false;
      const incomingInstRcpt = normalizeBillCode(inst.receiptNumber);
      const existingInstRcpt = normalizeBillCode(existingInsts[idx]?.receiptNumber);
      if (!incomingInstRcpt) return false;
      return existingInstRcpt ? incomingInstRcpt !== existingInstRcpt : false;
    });

    const allowCustomBillNumbers = await isCustomBillNumbersAllowed(req.tenantId);

    if ((billIdChanged || invoiceNoChanged || receiptNoChanged || installmentReceiptChanged) && !allowCustomBillNumbers) {
      return res.status(403).json({
        message: 'Permission denied: Custom Bill No., Invoice No., and Receipt No. editing is locked by Super Admin.'
      });
    }

    if (allowCustomBillNumbers) {
      if (hasCustomBillId && !nextBillId) {
        return res.status(400).json({ message: 'Bill No. cannot be empty.' });
      }
      if (billIdChanged) {
        await assertUniqueBillId(req.tenantId, nextBillId, bill._id);
        bill.billId = nextBillId;
      }
      if (invoiceNoChanged) {
        bill.invoiceNumber = nextInvoiceNo || bill.billId;
      }
      if (receiptNoChanged) {
        if (!nextReceiptNo) {
          return res.status(400).json({ message: 'Receipt No. cannot be empty.' });
        }
        bill.receiptNumber = nextReceiptNo;
      }
    }

    const PROTECTED_BILL_KEYS = new Set([
      '_id', 'organizationId', 'invoiceUrl', 'invoiceS3Key', 'invoiceFileName',
      'storageProvider', 'paymentMode', 'billId', 'invoiceNumber', 'receiptNumber'
    ]);

    // Update scalar fields
    Object.keys(updateData).forEach(key => {
      if (!PROTECTED_BILL_KEYS.has(key)) {
        bill[key] = updateData[key];
      }
    });

    if (incomingPayMethod) {
      bill.paymentMethod = incomingPayMethod;
    }

    if (updateData.date || updateData.billDate) {
      bill.date = new Date(updateData.date || updateData.billDate);
    }

    if (hasIncomingInstallments) {
      const baseRcpt = bill.receiptNumber || `RCPT-${(String(bill.invoiceNumber || bill.billId || '').replace(/\D/g, '') || '1001')}`;
      bill.installments = updateData.installments.map((inst, idx) => {
        const fallbackRcpt = existingInsts[idx]?.receiptNumber || (updateData.installments.length > 1 ? `${baseRcpt}-${idx + 1}` : baseRcpt);
        const instRcpt = (allowCustomBillNumbers && normalizeBillCode(inst.receiptNumber))
          ? normalizeBillCode(inst.receiptNumber)
          : fallbackRcpt;
        return {
          ...inst,
          paymentMethod: normalizePaymentMethodValue(inst.paymentMethod) || incomingPayMethod || 'Cash',
          receiptNumber: instRcpt
        };
      });
    }

    if (hasIncomingItems) {
      bill.items = updateData.items.map(it => {
        const mode = normalizePaymentMethodValue(it.paymentMode || it.paymentMethod) || incomingPayMethod || (bill.paymentMethod !== 'N/A' && bill.paymentMethod !== 'Multiple' ? bill.paymentMethod : 'Cash');
        const cost = parseFloat(it.subtotal !== undefined ? it.subtotal : (it.total !== undefined ? it.total : (parseFloat(it.qty || 1) * parseFloat(it.price || it.unitPrice || 0) - parseFloat(it.discount || 0)))) || 0;
        let itemPaid = it.paidAmount !== undefined ? parseFloat(it.paidAmount) : (it.status === 'Pending' ? 0 : cost);
        itemPaid = Math.min(cost, Math.max(0, isNaN(itemPaid) ? 0 : itemPaid));
        const itemDue = Math.max(0, round2(cost - itemPaid));
        const itemStatus = it.status || (itemDue === 0 ? 'Paid' : (itemPaid > 0 ? 'Partial' : 'Pending'));
        return {
          ...it,
          subtotal: cost,
          total: cost,
          paymentMode: mode,
          paymentMethod: mode,
          paidAmount: itemPaid,
          dueAmount: itemDue,
          status: itemStatus
        };
      });
      const uniqueModes = [...new Set(bill.items.map(it => it.paymentMode).filter(m => m && m !== 'N/A'))];
      if (uniqueModes.length > 1) {
        bill.paymentMethod = 'Multiple';
      } else if (uniqueModes.length === 1 && (!incomingPayMethod || incomingPayMethod === 'N/A')) {
        bill.paymentMethod = uniqueModes[0];
      }

      // When installments aren't explicitly provided, derive bill totals from itemized payments
      if (!hasIncomingInstallments && !markingPaid && !isInactive) {
        const itemsPaidSum = round2(bill.items.reduce((s, it) => s + (parseFloat(it.paidAmount) || 0), 0));
        const itemsDueSum = round2(bill.items.reduce((s, it) => s + (parseFloat(it.dueAmount) || 0), 0));
        if (itemsPaidSum > 0 || itemsDueSum > 0 || bill.items.length > 0) {
          bill.paidAmount = itemsPaidSum;
          bill.dueAmount = itemsDueSum;
          bill.status = itemsDueSum === 0 ? 'Paid' : (itemsPaidSum > 0 ? 'Due' : 'Pending');
        }
      }
    }

    const totalBillAmount = round2(bill.amount || bill.grandTotal || 0);

    if (!isInactive) {
      if (markingPaid) {
        const modeToUse = (incomingPayMethod && incomingPayMethod !== 'N/A' && incomingPayMethod !== 'Multiple')
          ? incomingPayMethod
          : (bill.paymentMethod && bill.paymentMethod !== 'N/A' && bill.paymentMethod !== 'Multiple' ? bill.paymentMethod : 'Cash');

        if (!hasIncomingInstallments) {
          const existingInstSum = round2((bill.installments || []).reduce((s, inst) => s + (Number(inst.amount) || 0), 0));
          const remaining = round2(Math.max(0, totalBillAmount - existingInstSum));
          if (remaining > 0) {
            const baseRcpt = bill.receiptNumber || `RCPT-${(String(bill.invoiceNumber || bill.billId || '').replace(/\D/g, '') || '1001')}`;
            if (!Array.isArray(bill.installments)) bill.installments = [];
            bill.installments.push({
              date: new Date(),
              amount: remaining,
              paymentMethod: modeToUse,
              transactionId: updateData.transactionId || bill.transactionId || '',
              receiptNumber: bill.installments.length > 0 ? `${baseRcpt}-${bill.installments.length + 1}` : baseRcpt,
              notes: updateData.notes || (existingInstSum > 0 ? 'Remaining balance collected' : 'Marked as Paid')
            });
          }

          if (!hasIncomingItems && Array.isArray(bill.items) && bill.items.length > 0) {
            bill.items = bill.items.map(it => {
              const itemObj = typeof it.toObject === 'function' ? it.toObject() : { ...it };
              const cost = round2(itemObj.subtotal !== undefined ? itemObj.subtotal : (itemObj.total !== undefined ? itemObj.total : ((Number(itemObj.qty || 1) * Number(itemObj.price || itemObj.unitPrice || 0)) - Number(itemObj.discount || 0))));
              const wasPaid = itemObj.status === 'Paid' && round2(itemObj.dueAmount || 0) === 0 && round2(itemObj.paidAmount || 0) >= cost;
              const itemMode = wasPaid ? (itemObj.paymentMode || itemObj.paymentMethod || modeToUse) : modeToUse;
              return {
                ...itemObj,
                subtotal: cost,
                total: cost,
                paymentMode: itemMode,
                paymentMethod: itemMode,
                paidAmount: cost,
                dueAmount: 0,
                status: 'Paid'
              };
            });
          }
        }

        bill.status = 'Paid';
        bill.paidAmount = totalBillAmount;
        bill.dueAmount = 0;
      } else if (markingPending && !hasIncomingInstallments) {
        bill.status = 'Pending';
        bill.paidAmount = 0;
        bill.dueAmount = totalBillAmount;
        bill.installments = [];
      } else if (hasIncomingInstallments) {
        const instPaidSum = round2(bill.installments.reduce((s, inst) => s + (Number(inst.amount) || 0), 0));
        bill.paidAmount = instPaidSum;
        bill.dueAmount = round2(Math.max(0, totalBillAmount - instPaidSum));
        bill.status = (bill.dueAmount === 0 && (totalBillAmount > 0 || instPaidSum > 0))
          ? 'Paid'
          : (instPaidSum > 0 ? 'Due' : 'Pending');
      } else if (bill.status === 'Paid' || (bill.paidAmount >= totalBillAmount && totalBillAmount > 0)) {
        bill.status = 'Paid';
        bill.paidAmount = totalBillAmount;
        bill.dueAmount = 0;
      }

      if (Array.isArray(bill.installments) && bill.installments.length > 0) {
        const instModes = [...new Set(bill.installments.filter(i => (Number(i.amount) || 0) > 0).map(i => i.paymentMethod).filter(m => m && m !== 'N/A'))];
        if (instModes.length > 1) {
          bill.paymentMethod = 'Multiple';
        } else if (instModes.length === 1) {
          bill.paymentMethod = instModes[0];
        }
      }
    }

    // Clear PDF cache to force regeneration on next download
    bill.invoiceUrl = undefined;
    bill.invoiceS3Key = undefined;
    bill.invoiceFileName = undefined;
    bill.storageProvider = undefined;

    await bill.save();

    // Auto sync Doctor Visit expense
    if (bill.billType === 'DoctorVisit') {
      await syncDoctorVisitExpense(bill, req.tenantId, req.user?.id || req.user?._id);
    }

    // Auto-save updated procedure/service names globally & update this organization's unit pricing
    if ((bill.billType === 'Dental' || bill.billType === 'DoctorVisit') && Array.isArray(bill.items) && bill.items.length > 0) {
      try {
        await upsertServicesBulk(
          req.tenantId,
          bill.items.map((item) => ({
            name: item.procedureName || item.description || '',
            defaultCost: Number(item.unitPrice ?? item.price ?? item.cost ?? 0),
          }))
        );
      } catch (masterErr) {
        console.warn('Could not auto-save service master on bill update:', masterErr.message);
      }
    }

    // Sync with Appointment status
    if (bill.appointmentId) {
      await syncAppointmentStatus(bill.appointmentId, bill.status, req.tenantId || bill.organizationId);
    }

    res.json(bill);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Bill No. already exists in this clinic. Please use a unique Bill No.' });
    }
    res.status(error.statusCode || 400).json({ message: error.message });
  }
};

export const deleteBill = async (req, res) => {
  try {
    // Atomically delete first so concurrent deletes cannot double-restore inventory
    const bill = await Billing.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });
    if (!bill) return res.status(404).json({ message: 'Bill not found' });

    const companions = [];
    if (bill.visitingDoctorDetails?.expenseId) {
      const linkedExpense = await OtherExpense.findOneAndDelete({
        _id: bill.visitingDoctorDetails.expenseId,
        organizationId: req.tenantId
      });
      if (linkedExpense) {
        companions.push({ modelName: 'OtherExpense', doc: linkedExpense });
      }
    }

    await restoreBillInventoryIfNeeded(bill, req.tenantId, 'Stock restored on deletion of bill');

    const billAmount = Number(bill.totalAmount ?? bill.finalAmount ?? bill.amount ?? 0);
    const billLabel = bill.invoiceNumber || bill.billId || bill.receiptNumber;
    await moveToTrash({
      req,
      organizationId: req.tenantId || bill.organizationId,
      category: 'Billing & Payments',
      itemType: 'Invoice / Bill',
      title: billLabel ? `Bill ${billLabel}` : (bill.treatmentName || 'Clinic Invoice'),
      subtitle: [
        `₹${billAmount.toLocaleString('en-IN')}`,
        bill.billDate ? formatShortDate(bill.billDate) : formatShortDate(bill.createdAt),
      ].filter(Boolean).join(' • '),
      clientName: bill.patientName || '',
      location: 'Billing & Payments',
      modelName: 'Billing',
      doc: bill,
      companions,
    });

    res.json({ message: 'Bill deleted successfully and linked inventory restored' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getBillById = async (req, res) => {
  try {
    const bill = await Billing.findOne({ _id: req.params.id, organizationId: req.tenantId }).lean();
    if (!bill) return res.status(404).json({ message: 'Bill not found' });
    
    if (bill.storageProvider === 'aws_s3' && bill.invoiceS3Key) {
      try {
        bill.invoiceSignedUrl = await getSignedDownloadUrl({ key: bill.invoiceS3Key, expiresInSeconds: 3600 });
      } catch (err) {
        console.warn(`Could not generate signed URL for bill ${bill._id}:`, err.message);
      }
    }
    
    res.json(bill);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
export const createPOSBill = async (req, res) => {
  const deductedProducts = [];
  try {
    const {
      patientId, patientName, patientPhone, items, discount = 0, paymentMethod, templateId, notes,
      billId: rawCustomBillId, invoiceNumber: rawCustomInvoiceNumber, receiptNumber: rawCustomReceiptNumber, date, billDate
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required' });
    }

    const numericDiscount = Number(discount || 0);
    if (!Number.isFinite(numericDiscount) || numericDiscount < 0) {
      return res.status(400).json({ message: 'Discount must be a non-negative number' });
    }

    const customBillId = normalizeBillCode(rawCustomBillId);
    const customInvoiceNumber = normalizeBillCode(rawCustomInvoiceNumber);
    const customReceiptNumber = normalizeBillCode(rawCustomReceiptNumber);
    const hasCustomBillCodes = Boolean(customBillId || customInvoiceNumber || customReceiptNumber);
    const allowCustomBillNumbers = await isCustomBillNumbersAllowed(req.tenantId);

    if (hasCustomBillCodes && !allowCustomBillNumbers) {
      return res.status(403).json({
        message: 'Custom Bill No., Invoice No., and Receipt No. editing is locked. Ask Super Admin to grant permission for this clinic.'
      });
    }

    // 1. Validate & atomically deduct stock before creating Counter/Bill records
    const processedItems = [];
    for (const item of items) {
      if (!item?.productId || !mongoose.Types.ObjectId.isValid(item.productId)) {
        await rollbackProductStockDeductions(deductedProducts, req.tenantId);
        return res.status(400).json({ message: 'Each POS item requires a valid productId' });
      }
      const qty = Number(item.qty ?? item.quantity ?? 1);
      if (!Number.isFinite(qty) || qty <= 0) {
        await rollbackProductStockDeductions(deductedProducts, req.tenantId);
        return res.status(400).json({ message: 'Item quantity must be greater than zero' });
      }

      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: item.productId,
          organizationId: req.tenantId,
          stock: { $gte: qty },
        },
        { $inc: { stock: -qty } },
        { new: true }
      );

      if (!updatedProduct) {
        await rollbackProductStockDeductions(deductedProducts, req.tenantId);
        const existingProduct = await Product.findOne({ _id: item.productId, organizationId: req.tenantId }).lean();
        if (!existingProduct) {
          return res.status(404).json({ message: `Product not found (${item.productId})` });
        }
        return res.status(400).json({
          message: `Insufficient stock for ${existingProduct.name}. Available: ${existingProduct.stock || 0}, Requested: ${qty}`
        });
      }

      deductedProducts.push({ productId: updatedProduct._id, qty });

      const itemSubtotal = Number(updatedProduct.price || 0) * qty;
      processedItems.push({
        productId: updatedProduct._id,
        description: updatedProduct.name,
        qty,
        unitPrice: Number(updatedProduct.price || 0),
        tax: Number(updatedProduct.tax || 0),
        subtotal: itemSubtotal
      });
    }

    // 2. Generate Invoice Number (CLINIC-YYYY-XXXX) unless custom provided
    const year = new Date().getFullYear();
    const counterName = `invoice_${req.tenantId}_${year}`;
    const counter = await Counter.findOneAndUpdate(
      { name: counterName },
      { $inc: { value: 1 } },
      { new: true, upsert: true }
    );
    const autoInvoiceNumber = `CLINIC-${year}-${String(counter.value).padStart(4, '0')}`;
    const invoiceNumber = (allowCustomBillNumbers && customInvoiceNumber) ? customInvoiceNumber : (customBillId && allowCustomBillNumbers ? customBillId : autoInvoiceNumber);
    const billId = (allowCustomBillNumbers && customBillId) ? customBillId : `POS-${Date.now()}`;
    if (allowCustomBillNumbers && customBillId) {
      await assertUniqueBillId(req.tenantId, billId);
    }

    const totals = calculateInvoiceTotals({
      items: processedItems,
      discountValue: numericDiscount,
      discountType: 'flat'
    });

    const receiptNumber = (allowCustomBillNumbers && customReceiptNumber)
      ? customReceiptNumber
      : `RCPT-${year}-${String(counter.value).padStart(4, '0')}`;

    const newBill = new Billing({
      organizationId: req.tenantId,
      invoiceNumber,
      receiptNumber,
      billId,
      date: (date || billDate) ? new Date(date || billDate) : new Date(),
      patientId: patientId || 'WALKIN',
      patientName: patientName || 'Walk-in Patient',
      patientPhone: patientPhone || '',
      amount: totals.grandTotal,
      subtotal: totals.grossAmount,
      grossAmount: totals.grossAmount,
      taxAmount: totals.taxAmount,
      discountAmount: totals.discountAmount,
      discount: totals.discountAmount,
      taxableAmount: totals.taxableAmount,
      paidAmount: totals.grandTotal, // POS usually assumes full payment
      status: 'Paid',
      paymentMethod: normalizePaymentMethodValue(paymentMethod) || 'Cash',
      templateId,
      items: processedItems,
      notes
    });

    await newBill.save();
    res.status(201).json(newBill);
  } catch (error) {
    await rollbackProductStockDeductions(deductedProducts, req.tenantId);
    console.error('POS Billing error:', error);
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Bill No. already exists in this clinic. Please use a unique Bill No.' });
    }
    res.status(error.statusCode || 400).json({ message: error.message });
  }
};

export const sendWhatsAppInvoice = async (req, res) => {
  try {
    const { id } = req.params; // MongoDB _id of the bill
    const bill = await Billing.findOne({ _id: id, organizationId: req.tenantId });

    if (!bill) {
      return res.status(404).json({ success: false, message: 'Bill not found' });
    }

    if (!bill.patientPhone) {
      return res.status(400).json({ success: false, message: 'Patient phone number is missing in this bill.' });
    }

    // Get Organization Details for branding
    const org = await Organization.findById(req.tenantId);
    const clinicName = org?.clinicName || org?.name || 'Our Clinic';
    const clinicLogo = org.branding?.logo ? `<img src="${org.branding.logo}" style="max-height: 80px;" />` : '';

    // Get Default Invoice Template for this organization
    const template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) || 
                     await InvoiceTemplate.findOne({ organizationId: req.tenantId });


    // Sanitize phone
    const sanitizedPhone = sanitizePhone(bill.patientPhone);
    const invoiceTemplateName = process.env.WHATSAPP_INVOICE_TEMPLATE || 'billing_invoice_pdf';

    // Meta Template Parameters
    // Variables: {{1}} = Patient Name, {{2}} = Clinic Name
    const bodyParameters = [
      bill.patientName || 'Valued Patient',
      clinicName
    ];

    // Generate REAL PDF Invoice Buffer
    console.log(`[WhatsApp Billing] Generating PDF for invoice ${bill.billId}...`);
    const pdfBuffer = await generateInvoicePDF(bill, org, template);
    
    // Upload to AWS S3
    console.log(`[WhatsApp Billing] Uploading PDF to AWS S3 for ${bill.billId}...`);
    let invoicePdfUrl = '';
    try {
      const s3Result = await uploadToS3({
        buffer: pdfBuffer,
        originalName: `Invoice-${bill.billId}.pdf`,
        mimeType: 'application/pdf',
        folderType: 'invoices',
        organizationId: req.tenantId || bill.organizationId,
      });
      
      invoicePdfUrl = s3Result.signedUrl || s3Result.fileUrl;
      
      // Save fields to bill model
      bill.storageProvider = s3Result.storageProvider;
      bill.invoiceS3Bucket = s3Result.s3Bucket;
      bill.invoiceS3Key = s3Result.s3Key;
      bill.invoiceUrl = s3Result.fileUrl;
      bill.invoiceFileName = s3Result.fileName;
      bill.invoiceMimeType = s3Result.mimeType;
      await bill.save();
      console.log(`[WhatsApp Billing] S3 Upload Success: ${bill.invoiceUrl}`);
    } catch (uploadError) {
      console.error('[WhatsApp Billing] S3 Upload Failed:', uploadError);
      return res.status(500).json({ success: false, message: 'Failed to upload invoice to S3.', error: uploadError.message });
    }

    // NEW: Upload PDF directly to WhatsApp Media API using a temp file
    const tempPdfPath = path.join(os.tmpdir(), `temp-invoice-${bill.billId}-${Date.now()}.pdf`);
    
    let mediaId = null;
    try {
      fs.writeFileSync(tempPdfPath, pdfBuffer);
      console.log(`[WhatsApp Billing] Uploading local temp PDF to WhatsApp Media API...`);
      mediaId = await uploadWhatsAppMediaFromFile(tempPdfPath, "application/pdf");
      console.log(`[WhatsApp Invoice] Uploaded Media ID: ${mediaId}`);
    } catch (mediaError) {
      console.warn('[WhatsApp Invoice] Media upload failed, falling back to S3 URL link:', mediaError.message || mediaError);
    } finally {
      if (fs.existsSync(tempPdfPath)) {
        fs.unlinkSync(tempPdfPath);
      }
    }

    console.log(`[WhatsApp Invoice] Sending invoice template using media_id`);
    const result = await sendWhatsAppMediaTemplate(
      sanitizedPhone,
      invoiceTemplateName,
      invoicePdfUrl, // Fallback link
      'document',
      'en',
      bodyParameters,
      `Invoice-${bill.billId}.pdf`,
      {
        mediaId, // Use uploaded media ID
        organizationId: bill.organizationId || req.tenantId || req.user?.organizationId,
        chargeCredit: true,
        messageType: 'INVOICE_SENT',
        relatedEntityType: 'Billing',
        relatedEntityId: bill._id,
        createdBy: req.user?._id,
        metadata: {
          source: 'billingController',
          templateName: invoiceTemplateName,
          billId: bill.billId,
          publicUrl: invoicePdfUrl,
          mediaUploadMode: "media_id",
          mediaId
        },
        io: req.app.get('io')
      }
    );

    res.json({
      success: true,
      message: `Invoice sent successfully to ${sanitizedPhone}`,
      data: result
    });
  } catch (error) {
    console.error('[WhatsApp Billing Error]:', error.response?.data || error.message);
    
    // Return 402 if credits are insufficient
    if (error.code === "INSUFFICIENT_WHATSAPP_CREDITS") {
      return res.status(402).json({
        success: false,
        code: "INSUFFICIENT_WHATSAPP_CREDITS",
        message: "Your WhatsApp communication credits are finished. Please recharge to continue sending patient messages."
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to send WhatsApp invoice.',
      error: error.response?.data || error.message
    });
  }
};

export const sendEmailInvoice = async (req, res) => {
  try {
    const { id } = req.params;
    const bill = await Billing.findOne({ _id: id, organizationId: req.tenantId });

    if (!bill) {
      return res.status(404).json({ success: false, message: 'Bill not found' });
    }

    // Get Patient Details for Email
    const patient = await Patient.findOne({ patientId: bill.patientId, organizationId: req.tenantId });
    const patientEmail = patient?.email || req.body.email; // Fallback to email in body if provided

    if (!patientEmail) {
      return res.status(400).json({ success: false, message: 'Patient email address is missing. Please update patient profile or provide an email.' });
    }

    // Get Organization Details for branding
    const org = await Organization.findById(req.tenantId);
    const clinicName = org?.clinicName || org?.name || 'Our Clinic';

    // Get Default Invoice Template
    const template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) || 
                     await InvoiceTemplate.findOne({ organizationId: req.tenantId });

    // Generate REAL PDF Invoice Buffer
    console.log(`[Email Billing] Generating PDF for invoice ${bill.billId}...`);
    const pdfBuffer = await generateInvoicePDF(bill, org, template);

    // Send Email
    console.log(`[Email Billing] Sending invoice to ${patientEmail}...`);
    await sendInvoiceEmail(
      patientEmail,
      bill.patientName || 'Valued Patient',
      bill.billId,
      bill.amount,
      clinicName,
      pdfBuffer
    );

    res.json({
      success: true,
      message: `Invoice email sent successfully to ${patientEmail}`
    });
  } catch (error) {
    console.error('[Email Billing Error]:', error.message);
    res.status(500).json({
      success: false,
      message: 'Failed to send email invoice.',
      error: error.message
    });
  }
};

export const getBillsByPatient = async (req, res) => {
  try {
    const { patientId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10; // Default limit for pagination
    const skip = (page - 1) * limit;
    
    // Resolve both custom patientId and MongoDB _id
    let patientIds = [patientId];
    try {
      let patientDoc = null;
      if (mongoose.Types.ObjectId.isValid(patientId)) {
        patientDoc = await Patient.findOne({ organizationId: req.tenantId, _id: patientId }).lean();
        if (!patientDoc) {
          patientDoc = await Patient.findById(patientId).lean();
        }
      }
      if (!patientDoc) {
        patientDoc = await Patient.findOne({ organizationId: req.tenantId, patientId }).lean();
      }
      if (!patientDoc) {
        patientDoc = await Patient.findOne({ patientId }).lean();
      }
      if (patientDoc) {
        if (patientDoc.patientId && !patientIds.includes(patientDoc.patientId)) {
          patientIds.push(patientDoc.patientId);
        }
        if (patientDoc._id && !patientIds.includes(patientDoc._id.toString())) {
          patientIds.push(patientDoc._id.toString());
        }
      }
    } catch (err) {
      console.warn('[BILLING CONTROLLER] Patient lookup error:', err.message);
    }

    let query = { organizationId: req.tenantId, patientId: { $in: patientIds } };

    // Support filtering in the query
    if (req.query.billType) query.billType = req.query.billType;
    if (req.query.status) query.status = req.query.status;
    
    // Support search
    if (req.query.search) {
      const searchRegex = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
      query.$or = [
        { patientName: searchRegex },
        { patientId: searchRegex },
        { billId: searchRegex },
        { invoiceNumber: searchRegex },
        { patientPhone: searchRegex }
      ];
    }

    const [bills, total] = await Promise.all([
      Billing.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Billing.countDocuments(query)
    ]);
    
    // Attach signed URLs for S3 stored invoices
    for (let bill of bills) {
      if (bill.storageProvider === 'aws_s3' && bill.invoiceS3Key) {
        try {
          bill.invoiceSignedUrl = await getSignedDownloadUrl({ key: bill.invoiceS3Key, expiresInSeconds: 3600 });
        } catch (err) {
          console.warn(`Could not generate signed URL for bill ${bill._id}:`, err.message);
        }
      }
    }
    
    // Calculate totals for summary (always based on ALL bills for this patient for accurate metrics)
    const summaryQuery = { organizationId: req.tenantId, patientId: { $in: patientIds } };
    const allBillsForSummary = await Billing.find(summaryQuery).lean();
    let totalBilled = 0;
    let totalPaid = 0;
    let totalDue = 0;
    
    allBillsForSummary.forEach(b => {
      const totals = calculateInvoiceTotals(b);
      totalBilled += totals.grandTotal;
      totalPaid += totals.paidAmount;
      totalDue += totals.dueAmount;
    });

    if (req.query.page) {
      return res.json({
        bills,
        summary: {
          totalBilled,
          totalPaid,
          totalDue,
          invoiceCount: total
        },
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit)
        }
      });
    }

    res.json({
      bills,
      summary: {
        totalBilled,
        totalPaid,
        totalDue,
        invoiceCount: total
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const downloadInvoicePDF = async (req, res) => {
  try {
    const { id } = req.params;
    const isDownload = req.query.download === 'true';
    
    const bill = await Billing.findOne({ _id: id, organizationId: req.tenantId });
    if (!bill) return res.status(404).json({ success: false, message: 'Bill not found' });

    const fileName = `Invoice-${bill.billId || 'bill'}.pdf`;
    const contentDisposition = isDownload 
      ? `attachment; filename="${fileName}"`
      : `inline; filename="${fileName}"`;

    // Generate on the fly
    const org = await Organization.findById(req.tenantId);
    
    // Determine template: Priority: Query Param > Saved on Bill > Default
    let template = null;
    const targetTemplateId = req.query.templateId || bill.templateId;
    
    if (targetTemplateId && mongoose.Types.ObjectId.isValid(targetTemplateId)) {
      template = await InvoiceTemplate.findOne({ _id: targetTemplateId, organizationId: req.tenantId });
    }
    
    if (!template) {
      if (bill.billType === 'Pharmacy') {
        template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: 'pharmacy', isDefault: true }) || 
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: 'pharmacy' }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId });
      } else {
        template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: { $ne: 'pharmacy' }, isDefault: true }) || 
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: { $ne: 'pharmacy' } }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId });
      }
    }
                     
    const pdfBuffer = await generateInvoicePDF(bill, org, template);
    
    // Upload to S3
    const s3Result = await uploadToS3({
      buffer: pdfBuffer,
      originalName: fileName,
      mimeType: 'application/pdf',
      folderType: 'invoices',
      organizationId: req.tenantId || bill.organizationId,
    });
    
    // Save to bill
    bill.storageProvider = s3Result.storageProvider;
    bill.invoiceS3Bucket = s3Result.s3Bucket;
    bill.invoiceS3Key = s3Result.s3Key;
    bill.invoiceUrl = s3Result.fileUrl;
    bill.invoiceFileName = s3Result.fileName;
    bill.invoiceMimeType = s3Result.mimeType;
    await bill.save();
    
    // Return signed url with correct disposition
    const signedUrl = await getSignedDownloadUrl({ 
      key: bill.invoiceS3Key, 
      expiresInSeconds: 3600,
      responseContentDisposition: contentDisposition
    });
    return res.json({ success: true, url: signedUrl });
  } catch (error) {
    console.error('Download Invoice PDF Error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate PDF' });
  }
};

export const generatePatientStatement = async (req, res) => {
  try {
    const { patientId } = req.params;
    const { billIds } = req.body;
    
    const query = { organizationId: req.tenantId, patientId: patientId };
    if (billIds && Array.isArray(billIds) && billIds.length > 0) {
      query._id = { $in: billIds };
    }

    const [bills, patient, org] = await Promise.all([
      Billing.find(query).sort({ date: 1, createdAt: 1 }).lean(),
      Patient.findOne({ patientId, organizationId: req.tenantId }).lean(),
      Organization.findById(req.tenantId).lean()
    ]);

    if (!bills.length) return res.status(404).json({ message: 'No bills found for this patient.' });
    if (!patient) return res.status(404).json({ message: 'Patient not found.' });

    // Determine template for the bills
    const billType = bills[0]?.billType || 'General';
    let template = null;
    const targetTemplateId = req.body.templateId;
    if (targetTemplateId && mongoose.Types.ObjectId.isValid(targetTemplateId)) {
      template = await InvoiceTemplate.findOne({ _id: targetTemplateId, organizationId: req.tenantId });
    }
    if (!template) {
      if (billType === 'Pharmacy') {
        template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: 'pharmacy', isDefault: true }) || 
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: 'pharmacy' }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId });
      } else {
        template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: { $ne: 'pharmacy' }, isDefault: true }) || 
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: { $ne: 'pharmacy' } }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId });
      }
    }

    const { generateBillingStatementPDF } = await import('../services/pdfService.js');
    const pdfBuffer = await generateBillingStatementPDF(bills, patient, org, template);

    const cleanPatientName = (patient.fullName || patient.patientId).replace(/\b(MR|MS|MRS|DR|SHRI|SMT)\.?\s+\1\.?\b/gi, '$1.').replace(/[^a-zA-Z0-9]/g, '_');
    const fileName = `Invoices-${cleanPatientName}-${Date.now()}.pdf`;
    const s3Key = `organizations/${req.tenantId}/patients/${patientId}/billing-statements/${fileName}`;

    const s3Result = await uploadToS3({
      buffer: pdfBuffer,
      originalName: fileName,
      mimeType: 'application/pdf',
      organizationId: req.tenantId,
      customKey: s3Key
    });

    const isInline = req.body.disposition === 'inline' || req.body.action === 'print';
    const contentDisposition = isInline ? `inline; filename="${fileName}"` : `attachment; filename="${fileName}"`;
    const signedUrl = await getSignedDownloadUrl({
      key: s3Key,
      expiresInSeconds: 3600,
      responseContentDisposition: contentDisposition
    });

    res.json({
      success: true,
      statement: {
        storageProvider: 'aws_s3',
        s3Key,
        signedUrl,
        fileName,
        invoiceCount: bills.length,
        totalBilled: bills.reduce((sum, b) => sum + calculateInvoiceTotals(b).grandTotal, 0),
        totalPaid: bills.reduce((sum, b) => sum + calculateInvoiceTotals(b).paidAmount, 0),
        totalDue: bills.reduce((sum, b) => sum + calculateInvoiceTotals(b).dueAmount, 0)
      }
    });
  } catch (error) {
    console.error('Statement Generation Error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const sendWhatsAppStatement = async (req, res) => {
  try {
    const { patientId } = req.params;
    const { billIds, phone } = req.body;

    // 1. Generate Statement first
    const query = { organizationId: req.tenantId, patientId: patientId };
    if (billIds && Array.isArray(billIds) && billIds.length > 0) {
      query._id = { $in: billIds };
    }

    const [bills, patient, org] = await Promise.all([
      Billing.find(query).sort({ date: 1, createdAt: 1 }).lean(),
      Patient.findOne({ patientId, organizationId: req.tenantId }).lean(),
      Organization.findById(req.tenantId).lean()
    ]);

    if (!bills.length || !patient) return res.status(404).json({ message: 'Missing data for statement.' });

    // Determine template for the bills
    const billType = bills[0]?.billType || 'General';
    let template = null;
    const targetTemplateId = req.body.templateId;
    if (targetTemplateId && mongoose.Types.ObjectId.isValid(targetTemplateId)) {
      template = await InvoiceTemplate.findOne({ _id: targetTemplateId, organizationId: req.tenantId });
    }
    if (!template) {
      if (billType === 'Pharmacy') {
        template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: 'pharmacy', isDefault: true }) || 
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: 'pharmacy' }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId });
      } else {
        template = await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: { $ne: 'pharmacy' }, isDefault: true }) || 
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, layoutType: { $ne: 'pharmacy' } }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId, isDefault: true }) ||
                   await InvoiceTemplate.findOne({ organizationId: req.tenantId });
      }
    }

    const { generateBillingStatementPDF } = await import('../services/pdfService.js');
    const pdfBuffer = await generateBillingStatementPDF(bills, patient, org, template);

    const fileName = `Statement-${patient.fullName || patient.patientId}.pdf`;
    const s3Key = `organizations/${req.tenantId}/patients/${patientId}/billing-statements/${fileName}-${Date.now()}.pdf`;

    const s3Result = await uploadToS3({
      buffer: pdfBuffer,
      originalName: fileName,
      mimeType: 'application/pdf',
      organizationId: req.tenantId,
      customKey: s3Key
    });

    const publicUrl = s3Result.signedUrl || s3Result.fileUrl;
    const sanitizedPhone = sanitizePhone(phone || patient.mobile);

    // Upload to WhatsApp Media (with fallback to S3 URL link)
    const tempPdfPath = path.join(os.tmpdir(), `temp-stmt-${patientId}-${Date.now()}.pdf`);
    let mediaId = null;
    try {
      fs.writeFileSync(tempPdfPath, pdfBuffer);
      mediaId = await uploadWhatsAppMediaFromFile(tempPdfPath, "application/pdf");
    } catch (mediaErr) {
      console.warn('[WhatsApp Statement] Media upload failed, falling back to S3 URL link:', mediaErr.message || mediaErr);
    } finally {
      if (fs.existsSync(tempPdfPath)) fs.unlinkSync(tempPdfPath);
    }

    const result = await sendWhatsAppMediaTemplate(
      sanitizedPhone,
      'patient_statement_notification', // You might need to create this template in WhatsApp
      publicUrl,
      'document',
      'en',
      [
        { type: 'text', text: patient.fullName || 'Patient' },
        { type: 'text', text: bills.length.toString() }
      ],
      fileName,
      {
        mediaId,
        organizationId: req.tenantId,
        chargeCredit: true,
        messageType: 'STATEMENT_SENT',
        relatedEntityType: 'Patient',
        relatedEntityId: patient._id,
        createdBy: req.user?._id,
        io: req.app.get('io')
      }
    );

    res.json({ success: true, message: `Statement sent to ${sanitizedPhone}`, data: result });
  } catch (error) {
    console.error('WhatsApp Statement Error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const transformBillsToPaymentEntries = (bills, startDate, endDate) => {
  const start = startDate ? new Date(startDate) : null;
  if (start) start.setHours(0, 0, 0, 0);
  const end = endDate ? new Date(endDate) : null;
  if (end) end.setHours(23, 59, 59, 999);

  const entries = [];

  for (const bill of bills) {
    if (bill.installments && bill.installments.length > 0) {
      bill.installments.forEach((inst, idx) => {
        const instDate = new Date(inst.date);
        let inRange = true;
        if (start && instDate < start) inRange = false;
        if (end && instDate > end) inRange = false;

        if (inRange && inst.amount > 0) {
          entries.push({
            _id: `${bill._id}-inst-${idx}`,
            date: inst.date,
            patientName: bill.patientName,
            items: bill.items,
            billType: bill.billType,
            amount: inst.amount,
            paidAmount: inst.amount,
            paymentMethod: inst.paymentMethod || 'N/A'
          });
        }
      });
    } else {
      // Fallback: If no installments, use the bill.paidAmount if it was paid
      if (bill.paidAmount > 0) {
        const billDate = new Date(bill.date);
        let inRange = true;
        if (start && billDate < start) inRange = false;
        if (end && billDate > end) inRange = false;

        if (inRange) {
          entries.push({
            _id: `${bill._id}-initial`,
            date: bill.date,
            patientName: bill.patientName,
            items: bill.items,
            billType: bill.billType,
            amount: bill.paidAmount,
            paidAmount: bill.paidAmount,
            paymentMethod: bill.paymentMethod || 'N/A'
          });
        }
      }
    }
  }

  // Sort by date ascending
  return entries.sort((a, b) => new Date(a.date) - new Date(b.date));
};

export const getDailyCaseRegisterData = async (req, res) => {
  try {
    const query = { organizationId: req.tenantId };
    
    let startDateVal = req.query.startDate;
    let endDateVal = req.query.endDate;
    let start, end;
    
    if (startDateVal && endDateVal) {
      start = new Date(startDateVal);
      start.setHours(0, 0, 0, 0);
      end = new Date(endDateVal);
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $gte: start, $lte: end } },
        { 'installments.date': { $gte: start, $lte: end } }
      ];
    } else if (startDateVal) {
      start = new Date(startDateVal);
      start.setHours(0, 0, 0, 0);
      query.$or = [
        { date: { $gte: start } },
        { 'installments.date': { $gte: start } }
      ];
    } else if (endDateVal) {
      end = new Date(endDateVal);
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $lte: end } },
        { 'installments.date': { $lte: end } }
      ];
    } else if (req.query.date) {
      start = new Date(req.query.date);
      start.setHours(0, 0, 0, 0);
      end = new Date(req.query.date);
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $gte: start, $lte: end } },
        { 'installments.date': { $gte: start, $lte: end } }
      ];
    } else {
      // Default to today
      start = new Date();
      start.setHours(0, 0, 0, 0);
      end = new Date();
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $gte: start, $lte: end } },
        { 'installments.date': { $gte: start, $lte: end } }
      ];
    }

    if (req.query.doctorId) {
      query.doctorId = req.query.doctorId;
    }

    const bills = await Billing.find(query).sort({ date: 1 }).lean();
    const data = transformBillsToPaymentEntries(bills, start, end);
    res.json({ success: true, data });
  } catch (error) {
    console.error('getDailyCaseRegisterData error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const downloadDailyCaseRegisterPDF = async (req, res) => {
  try {
    const query = { organizationId: req.tenantId };
    
    let startDateVal = req.query.startDate;
    let endDateVal = req.query.endDate;
    let start, end;
    
    if (startDateVal && endDateVal) {
      start = new Date(startDateVal);
      start.setHours(0, 0, 0, 0);
      end = new Date(endDateVal);
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $gte: start, $lte: end } },
        { 'installments.date': { $gte: start, $lte: end } }
      ];
    } else if (startDateVal) {
      start = new Date(startDateVal);
      start.setHours(0, 0, 0, 0);
      query.$or = [
        { date: { $gte: start } },
        { 'installments.date': { $gte: start } }
      ];
    } else if (endDateVal) {
      end = new Date(endDateVal);
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $lte: end } },
        { 'installments.date': { $lte: end } }
      ];
    } else if (req.query.date) {
      start = new Date(req.query.date);
      start.setHours(0, 0, 0, 0);
      end = new Date(req.query.date);
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $gte: start, $lte: end } },
        { 'installments.date': { $gte: start, $lte: end } }
      ];
    } else {
      // Default to today
      start = new Date();
      start.setHours(0, 0, 0, 0);
      end = new Date();
      end.setHours(23, 59, 59, 999);
      query.$or = [
        { date: { $gte: start, $lte: end } },
        { 'installments.date': { $gte: start, $lte: end } }
      ];
    }

    if (req.query.doctorId) {
      query.doctorId = req.query.doctorId;
    }

    const bills = await Billing.find(query).sort({ date: 1 }).lean();
    const data = transformBillsToPaymentEntries(bills, start, end);
    const org = await Organization.findById(req.tenantId);

    // Resolve doctor name if filtered by doctor
    let doctorName = '';
    if (req.query.doctorId) {
      const Doctor = (await import('../models/Doctor.js')).default;
      const doctor = await Doctor.findById(req.query.doctorId).lean();
      doctorName = doctor ? (doctor.name || `${doctor.firstName || ''} ${doctor.lastName || ''}`.trim()) : '';
    }

    // Determine values for report
    const startReportDate = startDateVal || req.query.date || getIstDateYMD();
    const endReportDate = endDateVal || req.query.date || getIstDateYMD();

    const pdfBuffer = await generateDailyCaseRegisterPDF(data, {
      startDate: startReportDate,
      endDate: endReportDate,
      doctorName
    }, org);

    const fileName = `DailyCaseRegister-${startReportDate}-to-${endReportDate}.pdf`;
    
    // Upload to S3
    const s3Result = await uploadToS3({
      buffer: pdfBuffer,
      originalName: fileName,
      mimeType: 'application/pdf',
      folderType: 'reports',
      organizationId: req.tenantId
    });

    const signedUrl = await getSignedDownloadUrl({
      key: s3Result.s3Key,
      expiresInSeconds: 3600,
      responseContentDisposition: `attachment; filename="${fileName}"`
    });

    res.json({ success: true, url: signedUrl });
  } catch (error) {
    console.error('downloadDailyCaseRegisterPDF error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};



